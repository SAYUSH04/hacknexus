import { requireRole } from "@/lib/auth/session";
import { UsersRound } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { EmptyState } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ExtraTime } from "@/components/admin/ExtraTime";

export default async function AdminTeamsPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [h, teams] = await Promise.all([
    prisma.hackathon.findUniqueOrThrow({ where: { id }, select: { minTeamSize: true, maxTeamSize: true, submissionDeadline: true, resultsPublishedAt: true, status: true } }),
    prisma.team.findMany({
      where: { hackathonId: id },
      orderBy: { createdAt: "asc" },
      include: {
        track: { select: { name: true } },
        submission: { select: { status: true, title: true } },
        members: { include: { user: { select: { name: true, email: true, registrations: { where: { hackathonId: id }, select: { status: true } } } } } },
      },
    }),
  ]);
  if (teams.length === 0) return <EmptyState icon={UsersRound} title="No teams yet" description="Participants create teams after registering." />;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <Table>
        <THead><tr><TH>Team</TH><TH>Members</TH><TH>Track</TH><TH>Size</TH><TH>Submission</TH><TH>Extra time</TH></tr></THead>
        <TBody>
          {teams.map((t) => {
            const sizeOk = t.members.length >= h.minTeamSize && t.members.length <= h.maxTeamSize;
            return (
              <TR key={t.id}>
                <TD><p className="font-medium">{t.name}</p>{t.lookingForMembers && <Badge tone="info">Looking for members</Badge>}</TD>
                <TD>
                  <ul className="space-y-0.5 text-[13px]">
                    {t.members.map((m) => (
                      <li key={m.id} className="flex items-center gap-1.5">
                        {m.user.name}{m.role === "LEADER" && <span className="text-xs text-muted">(lead)</span>}
                        {m.user.registrations[0]?.status !== "APPROVED" && <StatusBadge status={m.user.registrations[0]?.status ?? "PENDING"} />}
                      </li>
                    ))}
                  </ul>
                </TD>
                <TD className="text-[13px] text-muted">{t.track?.name ?? "—"}</TD>
                <TD><Badge tone={sizeOk ? "neutral" : "warning"}>{t.members.length}/{h.maxTeamSize}</Badge></TD>
                <TD>{t.submission ? <><StatusBadge status={t.submission.status} /><p className="mt-0.5 text-xs text-muted">{t.submission.title}</p></> : <span className="text-[13px] text-faint">None</span>}</TD>
                <TD><ExtraTime teamId={t.id} teamName={t.name} deadline={h.submissionDeadline} until={t.extendedUntil} closed={h.status !== "PUBLISHED" || !!h.resultsPublishedAt} /></TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </div>
  );
}
