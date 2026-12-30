import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";
import { ensureDisplayKey, readState } from "@/services/screen";
import { computeLeaderboard, getPublishedResults } from "@/services/judging";
import { teamsMissingScores } from "@/lib/fair-scoring";
import { ScreenControls } from "@/components/admin/ScreenControls";

export default async function ScreenAdminPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const key = await ensureDisplayKey(id);
  // The link should open the site the admin is on right now (preview or production).
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "localhost:3000";
  const origin = `${hdrs.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  const h = await prisma.hackathon.findUniqueOrThrow({ where: { id }, select: { slug: true, screenState: true, resultsPublishedAt: true, problemStatements: { orderBy: { order: "asc" }, select: { id: true, title: true } } } });
  const board = h.resultsPublishedAt ? [] : await computeLeaderboard(id);
  const ranking = h.resultsPublishedAt
    ? (await getPublishedResults(id)).map((r) => ({ place: r.rank, title: r.submission.title, team: r.submission.team.name }))
    : board.filter((r) => r.evaluations > 0).map((r) => ({ place: r.rank, title: r.title, team: r.teamName }));
  return (
    <ScreenControls
      hackathonId={id}
      link={`${origin}/screen/${h.slug}?k=${key}`}
      state={readState(h.screenState)}
      problems={h.problemStatements}
      ranking={ranking}
      missing={teamsMissingScores(board)}
      published={!!h.resultsPublishedAt}
    />
  );
}
