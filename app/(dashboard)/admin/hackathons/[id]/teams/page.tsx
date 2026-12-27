import Link from "next/link";
import { FileSpreadsheet, UsersRound } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { EmptyState } from "@/components/common/page";
import { AdminTeams } from "@/components/admin/AdminTeams";
import { TeamLogins } from "@/components/admin/TeamLogins";
import { Button } from "@/components/ui/button";
import { emailSender } from "@/lib/email";
import { listTeamsForAdmin } from "@/services/team-import";
import { leadsEmailed } from "@/services/team-emails";

export default async function AdminTeamsPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [h, teams, fromForm, emailed] = await Promise.all([
    prisma.hackathon.findUniqueOrThrow({
      where: { id },
      select: { minTeamSize: true, maxTeamSize: true, status: true, submissionDeadline: true, resultsPublishedAt: true, tracks: { orderBy: { order: "asc" }, select: { id: true, name: true } } },
    }),
    listTeamsForAdmin(id),
    prisma.team.count({ where: { hackathonId: id, importKey: { not: null } } }),
    leadsEmailed(id),
  ]);
  // Keeps its place in the tree when the first teams appear, so the slips stay open.
  const logins = <TeamLogins key="logins" hackathonId={id} have={teams.length} fromForm={fromForm} />;
  const importButton = <Button asChild variant="outline"><Link href={`/admin/hackathons/${id}/teams/import`}><FileSpreadsheet /> Import from Google Form</Link></Button>;
  const open = h.status === "PUBLISHED" && new Date() <= h.submissionDeadline;
  return (
    <>
      <div className="mb-4 flex flex-wrap justify-end gap-2">{logins}{importButton}</div>
      {teams.length === 0
        ? <EmptyState icon={UsersRound} title="No teams yet" description="Create one login per team to hand out, import sign-ups from a Google Form, or let participants register and make their own teams." />
        : <AdminTeams hackathonId={id} teams={teams} emailed={emailed} sender={emailSender()} tracks={h.tracks} minSize={h.minTeamSize} maxSize={h.maxTeamSize} membersOpen={open} deadline={h.submissionDeadline} closed={h.status !== "PUBLISHED" || !!h.resultsPublishedAt} />}
    </>
  );
}
