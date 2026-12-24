import { requireRole } from "@/lib/auth/session";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { extras } from "@/lib/features";
import { eventSponsors } from "@/services/sponsors";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EventSponsorsEditor } from "@/components/sponsors/SponsorForms";

export default async function EventSponsorsPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [sponsorships, all, counts] = await Promise.all([
    eventSponsors(id),
    prisma.sponsor.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.sponsorEvent.groupBy({ by: ["hackathonSponsorId", "kind"], where: { hackathonId: id }, _count: true }),
  ]);
  const optedIn = await prisma.registration.count({ where: { hackathonId: id, status: "APPROVED", user: { shareWithSponsors: true } } });
  const stat = (hs: string, kind: string) => counts.find((c) => c.hackathonSponsorId === hs && c.kind === kind)?._count ?? 0;

  return (
    <div className="grid grid-cols-1 gap-6 2xl:grid-cols-[1fr_420px]">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Event sponsors</CardTitle>
            <CardDescription>Title and platinum sponsors get a full card on the event page; other tiers get a compact tile. Manage organisations under <Link href="/admin/sponsors" className="underline">Sponsors</Link>.</CardDescription>
          </div>
        </CardHeader>
        <CardContent><EventSponsorsEditor hackathonId={id} sponsorships={sponsorships} allSponsors={all} /></CardContent>
      </Card>
      <Card className="h-fit">
        <CardHeader><div><CardTitle>Engagement</CardTitle><CardDescription>Anonymous counts from the event page.{extras.sponsorLogins && <> {optedIn} approved participant{optedIn === 1 ? " has" : "s have"} chosen to share their profile with sponsors.</>}</CardDescription></div></CardHeader>
        <CardContent>
          {sponsorships.length === 0 ? <p className="text-sm text-muted">Add a sponsor to start counting.</p> : (
            <Table>
              <THead><TR><TH>Sponsor</TH><TH className="text-right">Views</TH><TH className="text-right">Clicks</TH></TR></THead>
              <TBody>
                {sponsorships.map((s) => (
                  <TR key={s.id}><TD>{s.sponsor.name}</TD><TD className="text-right tabular">{stat(s.id, "view")}</TD><TD className="text-right tabular">{stat(s.id, "click")}</TD></TR>
                ))}
              </TBody>
            </Table>
          )}
          {extras.sponsorLogins && <a href={`/api/hackathons/${id}/talent`} className="mt-4 inline-block text-[13px] font-medium text-brand hover:underline">Download opted-in profiles (CSV)</a>}
        </CardContent>
      </Card>
    </div>
  );
}
