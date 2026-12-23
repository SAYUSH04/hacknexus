import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, forbidden, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { locked } from "@/lib/tx";
import { canActAs } from "./hackathons";

/**
 * Judges open an event by typing its hackathon ID (the short slug shown to
 * organisers, or the internal id). Unknown IDs and events the judge isn't on
 * get the same answer, so the box can't be used to discover private events.
 */
export async function findHackathonForJudge(user: CurrentUser, rawCode: string) {
  const code = rawCode.trim().toLowerCase().slice(0, 80);
  const denied = notFound("No hackathon with that ID is assigned to you. Check the ID with the organiser.");
  if (!code) throw denied;
  const h = await prisma.hackathon.findFirst({
    where: { OR: [{ slug: code }, { id: rawCode.trim() }] },
    include: { criteria: { orderBy: { order: "asc" } }, tracks: { orderBy: { order: "asc" } } },
  });
  if (!h || (user.role !== "ADMIN" && h.status === "DRAFT")) throw denied;
  if (!(await canActAs(user, h.id, "JUDGE"))) throw denied;
  return h;
}

/** Every team in the event with what a judge needs to choose who to evaluate. */
export async function listTeamsForJudge(hackathonId: string, judgeId: string) {
  return prisma.team.findMany({
    where: { hackathonId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      track: { select: { id: true, name: true } },
      members: { orderBy: [{ role: "asc" }, { joinedAt: "asc" }], select: { role: true, user: { select: { name: true } } } },
      submission: {
        select: {
          id: true,
          title: true,
          tagline: true,
          status: true,
          problemStatement: { select: { title: true } },
          assignments: { where: { judgeId }, select: { id: true, evaluation: { select: { status: true } } } },
          judgeConflicts: { where: { judgeId }, select: { id: true } },
        },
      },
    },
  });
}

/** Full team dossier: members, chosen problem statement, proposed solution, links. */
export async function getTeamForJudge(hackathonId: string, teamId: string, judgeId: string) {
  const team = await prisma.team.findFirst({
    where: { id: teamId, hackathonId },
    select: {
      id: true,
      name: true,
      description: true,
      track: { select: { name: true } },
      members: {
        orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
        select: { role: true, user: { select: { id: true, name: true, organization: true, skills: true, experienceLevel: true, preferredRole: true, githubUrl: true, linkedinUrl: true } } },
      },
      submission: {
        include: {
          track: true,
          problemStatement: true,
          assignments: { where: { judgeId }, include: { evaluation: { include: { scores: true } } } },
          judgeConflicts: { where: { judgeId }, select: { id: true, reason: true } },
        },
      },
    },
  });
  if (!team) throw notFound("Team not found in this hackathon.");
  return team;
}

/**
 * Lets a judge of the event pick a submitted project to evaluate. Creates the
 * judge's own assignment if the organiser hasn't already made one.
 */
export async function claimSubmission(user: CurrentUser, hackathonId: string, submissionId: string) {
  if (!(await canActAs(user, hackathonId, "JUDGE"))) throw forbidden("You're not a judge for this hackathon.");
  const [h, s] = await Promise.all([
    prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { resultsPublishedAt: true } }),
    prisma.submission.findFirst({ where: { id: submissionId, hackathonId }, select: { id: true, status: true } }),
  ]);
  if (!h || !s) throw notFound("Project not found.");
  if (h.resultsPublishedAt) throw badRequest("Results are published; judging is closed.");
  if (s.status !== "SUBMITTED") throw badRequest("This team hasn't submitted its project yet.");

  const conflict = await prisma.judgeConflict.findUnique({ where: { submissionId_judgeId: { submissionId, judgeId: user.id } } });
  if (conflict) throw badRequest("You declared a conflict of interest with this team, so you can't score it.");
  const existing = await prisma.judgeAssignment.findUnique({ where: { submissionId_judgeId: { submissionId, judgeId: user.id } } });
  if (existing) return existing;
  const a = await prisma.judgeAssignment.create({ data: { hackathonId, submissionId, judgeId: user.id } });
  await audit(user.id, "judging.self_assign", "Submission", submissionId);
  return a;
}

/**
 * A judge says they can't score a team fairly (friend, classmate, colleague,
 * mentor). Their unsubmitted scorecard for it is dropped and nobody, including
 * auto-assignment, can give them that project again until they withdraw it.
 */
export async function declareConflict(user: CurrentUser, hackathonId: string, submissionId: string, reason?: string | null) {
  if (!(await canActAs(user, hackathonId, "JUDGE"))) throw forbidden("You're not a judge for this hackathon.");
  const s = await prisma.submission.findFirst({ where: { id: submissionId, hackathonId }, select: { id: true, title: true } });
  if (!s) throw notFound("Project not found.");
  const mine = await prisma.judgeAssignment.findUnique({ where: { submissionId_judgeId: { submissionId, judgeId: user.id } }, include: { evaluation: true } });
  if (mine?.evaluation?.status === "SUBMITTED") throw badRequest("You've already submitted scores for this team. Ask an organiser to review them.");
  await locked(mine ? `scorecard:${mine.id}` : `conflict:${submissionId}:${user.id}`, async (tx) => {
    if (mine) {
      const dropped = await tx.judgeAssignment.deleteMany({ where: { id: mine.id, OR: [{ evaluation: null }, { evaluation: { status: "DRAFT" } }] } });
      if (!dropped.count) throw badRequest("You've already submitted scores for this team. Ask an organiser to review them.");
    }
    await tx.judgeConflict.upsert({
      where: { submissionId_judgeId: { submissionId, judgeId: user.id } },
      create: { hackathonId, submissionId, judgeId: user.id, reason: reason ?? null },
      update: { reason: reason ?? null },
    });
  });
  await audit(user.id, "judging.conflict_declared", "Submission", submissionId, { reason: reason ?? null });
}

export async function withdrawConflict(user: CurrentUser, hackathonId: string, submissionId: string) {
  if (!(await canActAs(user, hackathonId, "JUDGE"))) throw forbidden("You're not a judge for this hackathon.");
  await prisma.judgeConflict.deleteMany({ where: { hackathonId, submissionId, judgeId: user.id } });
  await audit(user.id, "judging.conflict_withdrawn", "Submission", submissionId);
}
