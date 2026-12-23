import { requireRole } from "@/lib/auth/session";
import Link from "next/link";
import { Plus, Trophy } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageHeader, EmptyState } from "@/components/common/page";
import { PhaseBadge, StatusBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";

export const metadata = { title: "Hackathons" };

export default async function AdminHackathonsPage() {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const hackathons = await prisma.hackathon.findMany({
    orderBy: [{ status: "asc" }, { startsAt: "desc" }],
    include: { _count: { select: { registrations: { where: { status: { not: "CANCELLED" } } }, teams: true, submissions: { where: { status: "SUBMITTED" } } } } },
  });
  return (
    <>
      <PageHeader title="Hackathons" description="Create, publish and run events." actions={<Button asChild variant="brand"><Link href="/admin/hackathons/new"><Plus /> New hackathon</Link></Button>} />
      {hackathons.length === 0 ? (
        <EmptyState icon={Trophy} title="No hackathons yet" action={<Button asChild variant="brand"><Link href="/admin/hackathons/new">Create your first hackathon</Link></Button>} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <Table>
            <THead><tr><TH>Event</TH><TH>Status</TH><TH>Phase</TH><TH>Starts</TH><TH className="text-right">Registrations</TH><TH className="text-right">Teams</TH><TH className="text-right">Projects</TH></tr></THead>
            <TBody>
              {hackathons.map((h) => (
                <TR key={h.id}>
                  <TD><Link href={`/admin/hackathons/${h.id}`} className="font-medium hover:underline">{h.title}</Link><p className="font-mono text-[11px] text-faint">/{h.slug}</p></TD>
                  <TD><StatusBadge status={h.status} /></TD>
                  <TD><PhaseBadge hackathon={h} /></TD>
                  <TD className="text-muted"><DateTime value={h.startsAt} format="date" /></TD>
                  <TD className="text-right tabular">{h._count.registrations}</TD>
                  <TD className="text-right tabular">{h._count.teams}</TD>
                  <TD className="text-right tabular">{h._count.submissions}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </>
  );
}
