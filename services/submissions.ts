import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import type { SubmissionInput } from "@/lib/validations/submission";
import { locked } from "@/lib/tx";
import { teamDeadline } from "@/lib/phase";
import { notify } from "./notifications";

export async function getTeamForSubmission(teamId: string, user: CurrentUser) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: {
      hackathon: { include: { tracks: true, problemStatements: true } },
      members: { include: { user: { select: { id: true, name: true } } } },
      submission: { include: { versions: { orderBy: { version: "desc" }, take: 10, include: { createdBy: { select: { name: true } } } } } },
    },
  });
  if (!team) throw notFound("Team not found.");
  if (!team.members.some((m) => m.userId === user.id) && user.role !== "ADMIN") {
    throw forbidden("Only team members can see this submission.");
  }
  return team;
}

/**
 * Checks whether a team may submit right now and explains why not.
 * Used both to render the form and to enforce on save. `graceMs` lets something
 * that started in time finish shortly after the deadline.
 */
export async function submissionEligibility(teamId: string, graceMs = 0) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: { hackathon: true, members: true },
  });
  if (!team) return { ok: false, reasons: ["Team not found."] };
  const h = team.hackathon;
  const reasons: string[] = [];
  const now = new Date();
  if (h.status !== "PUBLISHED") reasons.push("The hackathon isn't active.");
  if (now < h.startsAt) reasons.push("Submissions open when the hackathon starts.");
  if (now.getTime() > teamDeadline(h, team).getTime() + graceMs) reasons.push("The submission deadline has passed.");
  if (team.members.length < h.minTeamSize) reasons.push(`Teams need at least ${h.minTeamSize} members to submit.`);
  const approved = await prisma.registration.count({
    where: { hackathonId: h.id, status: "APPROVED", userId: { in: team.members.map((m) => m.userId) } },
  });
  if (approved < team.members.length) reasons.push("Every team member's registration must be approved.");
  return { ok: reasons.length === 0, reasons };
}

function snapshot(s: Prisma.SubmissionGetPayload<object>) {
  const { title, tagline, description, problem, solution, technologies, githubUrl, liveUrl, presentationUrl, videoUrl, screenshots, documents, trackId, problemStatementId, status } = s;
  return { title, tagline, description, problem, solution, technologies, githubUrl, liveUrl, presentationUrl, videoUrl, screenshots, documents, trackId, problemStatementId, status };
}

/** The id in one of our own /api/files links, or null for any other link. */
function ownFileId(url: string) {
  return /\/api\/files\/([a-z0-9]{10,40})\/?(?:[?#].*)?$/i.exec(url)?.[1] ?? null;
}

/**
 * Listing a file in a submission lets the team and its judges open it, so a
 * team may only list files its own members uploaded.
 */
async function assertOwnFiles(urls: string[], memberIds: string[], alreadyListed: string[]) {
  const listed = new Set(alreadyListed.map(ownFileId));
  const ids = [...new Set(urls.map(ownFileId))].filter((id): id is string => !!id && !listed.has(id));
  if (!ids.length) return;
  const own = await prisma.storedFile.count({ where: { id: { in: ids }, ownerId: { in: memberIds } } });
  if (own !== ids.length) throw badRequest("One of the uploaded files doesn't belong to your team. Upload it again from this page.");
}

export async function saveSubmission(user: CurrentUser, teamId: string, input: SubmissionInput) {
  const team = await getTeamForSubmission(teamId, user);
  if (!team.members.some((m) => m.userId === user.id)) throw forbidden("Only team members can edit the submission.");

  const eligibility = await submissionEligibility(teamId);
  if (!eligibility.ok) throw badRequest(eligibility.reasons[0]!, eligibility.reasons);

  const h = team.hackathon;
  if (input.trackId && !h.tracks.some((t) => t.id === input.trackId)) throw badRequest("Pick a track from this hackathon.");
  if (input.problemStatementId && !h.problemStatements.some((p) => p.id === input.problemStatementId)) {
    throw badRequest("Pick a problem statement from this hackathon.");
  }

  await assertOwnFiles(
    [...input.screenshots, ...input.documents],
    team.members.map((m) => m.userId),
    [...(team.submission?.screenshots ?? []), ...(team.submission?.documents ?? [])],
  );

  const { submit, baseVersion, ...fields } = input;
  const technologies = [...new Set(fields.technologies.map((t) => t.trim()).filter(Boolean))];

  const saved = await locked(`submission:${teamId}`, async (tx) => {
    // Read again here: a teammate may have submitted while this save was on its way.
    const existing = await tx.submission.findUnique({ where: { teamId } });
    if (existing && baseVersion != null && baseVersion !== existing.version) {
      throw conflict("Someone on your team saved a newer version while this page was open.");
    }
    // Once submitted it stays submitted; later edits (before the deadline) update the final version.
    const status = submit || existing?.status === "SUBMITTED" ? "SUBMITTED" : "DRAFT";
    const data = {
      ...fields,
      technologies,
      trackId: fields.trackId ?? team.trackId ?? null,
      status,
      submittedAt: submit ? new Date() : existing?.submittedAt ?? null,
    } as const;
    const s = existing
      ? await tx.submission.update({ where: { id: existing.id }, data: { ...data, version: { increment: 1 } } })
      : await tx.submission.create({ data: { ...data, teamId, hackathonId: h.id } });
    await tx.submissionVersion.create({
      data: { submissionId: s.id, version: s.version, snapshot: snapshot(s), createdById: user.id },
    });
    return s;
  });

  if (submit) {
    await notify(
      team.members.map((m) => m.userId),
      {
        type: "SUBMISSION",
        title: `${team.name} submitted "${saved.title}"`,
        body: "You can keep editing until the deadline.",
        link: `/teams/${teamId}/submission`,
      },
    );
  }
  return saved;
}
