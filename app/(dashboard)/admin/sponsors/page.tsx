import { requireRole } from "@/lib/auth/session";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { extras } from "@/lib/features";
import { listSponsors } from "@/services/sponsors";
import { EmptyState, PageHeader } from "@/components/common/page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DeleteSponsorButton, SponsorMembers, SponsorProfileForm } from "@/components/sponsors/SponsorForms";

export const metadata = { title: "Sponsors" };

export default async function AdminSponsorsPage() {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const sponsors = await listSponsors();
  return (
    <>
      <PageHeader title="Sponsors" description={`Organisations that support your events.${extras.sponsorLogins ? " Link a representative's account (with the sponsor role) so they can manage their profile and see engagement." : " Their logos appear on the event page."}`} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_1fr]">
        <Card className="h-fit"><CardHeader><CardTitle>New sponsor</CardTitle></CardHeader><CardContent><SponsorProfileForm submitLabel="Add sponsor" /></CardContent></Card>
        <div className="space-y-4">
          {sponsors.length === 0 && <EmptyState icon={Building2} title="No sponsors yet" description="Add one, then attach it to an event from the event's Sponsors tab." />}
          {sponsors.map((s) => (
            <Card key={s.id}>
              <CardHeader>
                <div>
                  <CardTitle>{s.name}</CardTitle>
                  <p className="mt-1 text-[13px] text-muted">
                    {s.hackathons.length ? <>On {s.hackathons.map((h, i) => <span key={h.id}>{i > 0 && ", "}<Link className="underline" href={`/admin/hackathons/${h.hackathon.id}/sponsors`}>{h.hackathon.title}</Link></span>)}</> : "Not on any event yet"}
                  </p>
                </div>
                <DeleteSponsorButton id={s.id} name={s.name} />
              </CardHeader>
              <CardContent className="grid gap-6 xl:grid-cols-[1fr_320px]">
                <SponsorProfileForm id={s.id} initial={s} />
                {extras.sponsorLogins && (
                  <div>
                    <p className="mb-2 text-sm font-medium">Representatives</p>
                    <SponsorMembers sponsorId={s.id} members={s.members} />
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
