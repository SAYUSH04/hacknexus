import Link from "next/link";
import { FileSpreadsheet, UsersRound } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { EmptyState } from "@/components/common/page";
import { AdminTeams } from "@/components/admin/AdminTeams";
import { Button } from "@/components/ui/button";
import { listTeamsForAdmin } from "@/services/team-import";

export default async function AdminTeamsPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [h, teams] = await Promise.all([
    prisma.hackathon.findUniqueOrThrow({
      where: { id },
      select: { minTeamSize: true, maxTeamSize: true, status: true, submissionDeadline: true, resultsPublishedAt: true, tracks: { orderBy: { order: "asc" }, select: { id: true, name: true } } },
    }),
    listTeamsForAdmin(id),
  ]);
  const importButton = <Button asChild variant={teams.length ? "outline" : "brand"}><Link href={`/admin/hackathons/${id}/teams/import`}><FileSpreadsheet /> Import from Google Form</Link></Button>;
  if (teams.length === 0) {
    return <EmptyState icon={UsersRound} title="No teams yet" description="Participants create teams after registering. If you took sign-ups with a Google Form, import its answers here." action={importButton} />;
  }
  const open = h.status === "PUBLISHED" && new Date() <= h.submissionDeadline;
  return <AdminTeams hackathonId={id} teams={teams} tracks={h.tracks} minSize={h.minTeamSize} maxSize={h.maxTeamSize} membersOpen={open} deadline={h.submissionDeadline} closed={h.status !== "PUBLISHED" || !!h.resultsPublishedAt} importButton={importButton} />;
}
