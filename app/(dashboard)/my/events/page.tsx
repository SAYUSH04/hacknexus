import Link from "next/link";
import { Ticket } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/session";
import { PageHeader, EmptyState } from "@/components/common/page";
import { PhaseBadge, StatusBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";

export const metadata = { title: "My events" };

export default async function MyEventsPage() {
  const user = await requireRole("PARTICIPANT");
  const regs = await prisma.registration.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { hackathon: true },
  });
  return (
    <>
      <PageHeader title="My events" description="Every hackathon you've registered for." />
      {regs.length === 0 ? (
        <EmptyState icon={Ticket} title="No registrations yet" action={<Button asChild><Link href="/hackathons">Explore hackathons</Link></Button>} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <Table>
            <THead><tr><TH>Event</TH><TH>Phase</TH><TH>Dates</TH><TH>Registration</TH><TH /></tr></THead>
            <TBody>
              {regs.map((r) => (
                <TR key={r.id}>
                  <TD className="font-medium">{r.hackathon.title}</TD>
                  <TD><PhaseBadge hackathon={r.hackathon} /></TD>
                  <TD className="text-muted"><DateTime value={r.hackathon.startsAt} format="date" /></TD>
                  <TD><StatusBadge status={r.status} /></TD>
                  <TD className="text-right">
                    <Button asChild size="sm" variant="outline"><Link href={`/my/events/${r.hackathon.slug}`}>Open</Link></Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </>
  );
}
