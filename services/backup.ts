import { readAnswers } from "@/lib/registration-questions";
import { prisma } from "@/lib/prisma";
import type { Sheet } from "@/lib/xlsx";
import { computeLeaderboard, getPublishedResults } from "./judging";

/**
 * Everything an organiser needs to keep the event running from a laptop if
 * the internet goes down: who's registered (with check-in codes), teams,
 * submissions and links, every judge's scores, the ranking, check-ins, perks,
 * staff and the schedule. No passwords or tokens are included.
 */
export async function buildEventBackup(hackathonId: string): Promise<{ slug: string; sheets: Sheet[] }> {
  const h = await prisma.hackathon.findUniqueOrThrow({
    where: { id: hackathonId },
    include: { criteria: { orderBy: { order: "asc" } }, tracks: { orderBy: { order: "asc" } } },
  });
  const [regs, teams, submissions, evaluations, attendance, redemptions, staff, schedule, help, board, published] = await Promise.all([
    prisma.registration.findMany({ where: { hackathonId }, orderBy: { createdAt: "asc" }, omit: { phone: false, formAnswers: false }, include: { user: { select: { name: true, email: true, organization: true, experienceLevel: true } } } }),
    prisma.team.findMany({ where: { hackathonId }, orderBy: { name: "asc" }, include: { track: true, members: { include: { user: { select: { name: true, email: true } } } }, submission: { select: { title: true, status: true } } } }),
    prisma.submission.findMany({ where: { hackathonId }, orderBy: { submittedAt: "asc" }, include: { team: { select: { name: true } }, track: true, problemStatement: { select: { title: true } } } }),
    prisma.evaluation.findMany({ where: { submission: { hackathonId } }, orderBy: { updatedAt: "asc" }, include: { judge: { select: { name: true, email: true } }, submission: { select: { title: true, team: { select: { name: true } } } }, scores: true } }),
    prisma.attendance.findMany({ where: { hackathonId }, orderBy: { createdAt: "asc" }, include: { user: { select: { name: true, email: true } }, recordedBy: { select: { name: true } } } }),
    prisma.perkRedemption.findMany({ where: { hackathonId }, orderBy: { createdAt: "asc" }, include: { perk: { select: { name: true, kind: true } }, user: { select: { name: true, email: true } } } }),
    prisma.eventStaff.findMany({ where: { hackathonId }, orderBy: [{ role: "asc" }, { createdAt: "asc" }], include: { user: { select: { name: true, email: true } } } }),
    prisma.scheduleItem.findMany({ where: { hackathonId }, orderBy: { startsAt: "asc" } }),
    prisma.helpRequest.findMany({ where: { hackathonId }, orderBy: { createdAt: "asc" }, include: { requester: { select: { name: true } }, assignee: { select: { name: true } } } }),
    computeLeaderboard(hackathonId),
    h.resultsPublishedAt ? getPublishedResults(hackathonId) : Promise.resolve(null),
  ]);

  const teamOf = new Map<string, string>();
  for (const t of teams) for (const m of t.members) teamOf.set(m.userId, t.name);
  const checkedIn = new Set(attendance.filter((a) => a.type === "CHECK_IN").map((a) => a.userId));

  const sheets: Sheet[] = [
    {
      name: "Summary",
      rows: [
        { item: "Event", value: h.title },
        { item: "Hackathon ID", value: h.slug },
        { item: "Backup taken", value: new Date() },
        { item: "Starts", value: h.startsAt },
        { item: "Submission deadline", value: h.submissionDeadline },
        { item: "Ends", value: h.endsAt },
        { item: "Registrations", value: regs.length },
        { item: "Approved", value: regs.filter((r) => r.status === "APPROVED").length },
        { item: "Checked in", value: checkedIn.size },
        { item: "Teams", value: teams.length },
        { item: "Submitted projects", value: submissions.filter((s) => s.status === "SUBMITTED").length },
        { item: "Evaluations submitted", value: evaluations.filter((e) => e.status === "SUBMITTED").length },
        { item: "Results", value: h.resultsPublishedAt ? `Published ${h.resultsPublishedAt.toISOString().slice(0, 16).replace("T", " ")} UTC` : "Not published (ranking is provisional)" },
        { item: "Tie-breaks", value: h.autoTieBreak ? "Automatic: heaviest criterion first, then earlier submission" : "Off: equal scores share a rank" },
        { item: "Fairer scoring", value: h.fairScoring ? "On: scores are corrected for strict and generous judges" : "Off: plain average of the judges" },
      ],
    },
    {
      name: "Registrations",
      rows: regs.map((r) => ({
        name: r.user.name, email: r.user.email, phone: r.phone ?? "", organization: r.user.organization ?? "", status: r.status,
        "check-in code": r.checkInCode, "checked in": checkedIn.has(r.userId), team: teamOf.get(r.userId) ?? "",
        experience: r.user.experienceLevel ?? "", registered: r.createdAt,
        answers: readAnswers(r.formAnswers).map((x) => `${x.q}: ${x.a}`).join("\n"),
      })),
    },
    {
      name: "Teams",
      rows: teams.map((t) => ({
        team: t.name, track: t.track?.name ?? "", size: t.members.length,
        leader: t.members.find((m) => m.role === "LEADER")?.user.name ?? "",
        members: t.members.map((m) => `${m.user.name} <${m.user.email}>`).join("; "),
        project: t.submission?.title ?? "", "submission status": t.submission?.status ?? "NONE",
      })),
    },
    {
      name: "Submissions",
      rows: submissions.map((s) => ({
        project: s.title, team: s.team.name, track: s.track?.name ?? "", problem: s.problemStatement?.title ?? "",
        status: s.status, version: s.version, submitted: s.submittedAt, tagline: s.tagline ?? "",
        github: s.githubUrl ?? "", demo: s.liveUrl ?? "", video: s.videoUrl ?? "", slides: s.presentationUrl ?? "",
        technologies: s.technologies, description: s.description,
      })),
    },
    {
      name: "Judge scores",
      rows: evaluations.map((e) => ({
        judge: e.judge.name, "judge email": e.judge.email, project: e.submission.title, team: e.submission.team.name, status: e.status,
        ...Object.fromEntries(h.criteria.map((c) => [`${c.name} (/${c.maxScore})`, e.scores.find((s) => s.criterionId === c.id)?.value ?? ""])),
        comments: e.comments ?? "", "submitted at": e.submittedAt,
      })),
    },
    {
      name: published ? "Results" : "Leaderboard (provisional)",
      rows: published
        ? published.map((r) => ({ rank: r.rank, project: r.submission.title, team: r.submission.team.name, track: r.submission.track?.name ?? "", score: r.score, award: r.award ?? "", finalist: r.isFinalist }))
        : board.map((r) => ({
            rank: r.rank, project: r.title, team: r.teamName, track: r.track ?? "", score: r.score, "plain average": r.average, "adjusted for judges": r.fair,
            evaluations: `${r.evaluations}/${r.assigned}`, "tie-break": r.tieBreak ?? (r.tied ? "shared rank" : ""),
            ...Object.fromEntries(Object.entries(r.criteria).map(([k, v]) => [`avg ${k}`, Math.round(v * 100) / 100])),
          })),
    },
    {
      name: "Criteria",
      rows: h.criteria.map((c) => ({ criterion: c.name, description: c.description ?? "", weight: c.weight, "max score": c.maxScore })),
    },
    {
      name: "Check-ins",
      rows: attendance.map((a) => ({ name: a.user.name, email: a.user.email, type: a.type, at: a.createdAt, "recorded by": a.recordedBy.name, note: a.note ?? "" })),
    },
    {
      name: "Meals & swag",
      rows: redemptions.map((p) => ({ perk: p.perk.name, kind: p.perk.kind, name: p.user.name, email: p.user.email, at: p.createdAt })),
    },
    {
      name: "Staff",
      rows: staff.map((s) => ({ role: s.role, name: s.user.name, login: s.user.email, duty: s.duty ?? "", responsibilities: s.responsibilities ?? "" })),
    },
    {
      name: "Schedule",
      rows: schedule.map((s) => ({ starts: s.startsAt, ends: s.endsAt, title: s.title, kind: s.kind, location: s.location ?? "", description: s.description ?? "" })),
    },
    {
      name: "Help requests",
      rows: help.map((r) => ({ title: r.title, kind: r.kind, from: r.requester.name, location: r.location ?? "", status: r.status, "handled by": r.assignee?.name ?? "", opened: r.createdAt, resolved: r.resolvedAt })),
    },
  ];
  return { slug: h.slug, sheets };
}
