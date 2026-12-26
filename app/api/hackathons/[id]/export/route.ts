import type { RegistrationStatus } from "@prisma/client";
import { route } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest } from "@/lib/errors";
import { toCsv } from "@/lib/utils";
import { readAnswers } from "@/lib/registration-questions";
import { listRegistrations } from "@/services/registrations";
import { getPublishedResults, computeLeaderboard } from "@/services/judging";

const TYPES = ["registrations", "teams", "submissions", "attendance", "results"] as const;

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const url = new URL(req.url);
  const type = url.searchParams.get("type") as (typeof TYPES)[number];
  if (!TYPES.includes(type)) throw badRequest("Unknown export type.");
  const h = await prisma.hackathon.findUniqueOrThrow({ where: { id }, select: { slug: true, resultsPublishedAt: true } });

  let rows: Record<string, unknown>[] = [];
  if (type === "registrations") {
    const status = url.searchParams.get("status") as RegistrationStatus | null;
    const regs = await listRegistrations(id, { status: status ?? undefined });
    // One column per question anyone answered.
    const questions = [...new Set(regs.flatMap((r) => readAnswers(r.formAnswers).map((x) => x.q)))];
    rows = regs.map((r) => ({
      name: r.user.name, email: r.user.email, phone: r.phone ?? "", organization: r.user.organization ?? "", status: r.status,
      team: r.user.teamMemberships[0]?.team.name ?? "", experience: r.experience ?? "", skills: r.user.skills.join("; "),
      motivation: r.motivation ?? "", registeredAt: r.createdAt, decidedAt: r.decidedAt ?? "",
      ...Object.fromEntries(questions.map((q) => [`Q: ${q}`, readAnswers(r.formAnswers).find((x) => x.q === q)?.a ?? ""])),
    }));
  } else if (type === "teams") {
    const teams = await prisma.team.findMany({ where: { hackathonId: id }, include: { members: { include: { user: { select: { name: true, email: true } } } }, track: true, submission: { select: { status: true, title: true } } } });
    rows = teams.map((t) => ({ team: t.name, track: t.track?.name ?? "", size: t.members.length, leader: t.members.find((m) => m.role === "LEADER")?.user.email ?? "", members: t.members.map((m) => `${m.user.name} <${m.user.email}>`).join("; "), submission: t.submission?.title ?? "", submissionStatus: t.submission?.status ?? "NONE" }));
  } else if (type === "submissions") {
    const subs = await prisma.submission.findMany({ where: { hackathonId: id }, include: { team: true, track: true } });
    rows = subs.map((s) => ({ title: s.title, team: s.team.name, track: s.track?.name ?? "", status: s.status, version: s.version, submittedAt: s.submittedAt ?? "", github: s.githubUrl ?? "", live: s.liveUrl ?? "", video: s.videoUrl ?? "", slides: s.presentationUrl ?? "", technologies: s.technologies.join("; ") }));
  } else if (type === "attendance") {
    const recs = await prisma.attendance.findMany({ where: { hackathonId: id }, orderBy: { createdAt: "asc" }, include: { user: { select: { name: true, email: true } }, recordedBy: { select: { name: true } } } });
    rows = recs.map((a) => ({ name: a.user.name, email: a.user.email, type: a.type, at: a.createdAt, recordedBy: a.recordedBy.name, note: a.note ?? "" }));
  } else {
    if (h.resultsPublishedAt) {
      const res = await getPublishedResults(id);
      rows = res.map((r) => ({ rank: r.rank, project: r.submission.title, team: r.submission.team.name, track: r.submission.track?.name ?? "", score: r.score, award: r.award ?? "", finalist: r.isFinalist }));
    } else {
      const board = await computeLeaderboard(id);
      rows = board.map((r) => ({ rank: r.rank, project: r.title, team: r.teamName, track: r.track ?? "", score: r.score, average: r.average, adjusted: r.fair, evaluations: `${r.evaluations}/${r.assigned}`, provisional: true }));
    }
  }

  await audit(admin.id, "export", "Hackathon", id, { type, rows: rows.length });
  return new Response(toCsv(rows) || "no data\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${h.slug}-${type}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
