import Link from "next/link";
import { Building2 } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { sponsorPortal } from "@/services/sponsors";
import { EmptyState, PageHeader, Section } from "@/components/common/page";
import { PhaseBadge } from "@/components/common/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DateTime } from "@/components/common/date-time";
import { humanize } from "@/lib/utils";
import { SponsorProfileForm } from "@/components/sponsors/SponsorForms";

export const metadata = { title: "Sponsor portal" };

export default async function SponsorHome() {
  const user = await requireRole("SPONSOR");
  const portal = await sponsorPortal(user);
  if (!portal) {
    return (
      <>
        <PageHeader title="Sponsor portal" />
        <EmptyState icon={Building2} title="Not linked to a sponsor yet" description="Ask the organisers to link your account to your company. You'll get a notification when it's done." />
      </>
    );
  }
  const { sponsor, events } = portal;
  return (
    <>
      <PageHeader title={sponsor.name} description="How your sponsorship is doing, and the participants who chose to connect with you." />
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[1fr_400px]">
        <Section title="Your events">
          {events.length === 0 ? (
            <EmptyState title="No events yet" description="Your profile appears on an event page once organisers add you to it." />
          ) : (
            <div className="space-y-3">
              {events.map((e) => (
                <div key={e.id} className="rounded-lg border border-line bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2"><PhaseBadge hackathon={e.hackathon} /><span className="text-xs text-muted">{humanize(e.tier)} sponsor</span></div>
                      <p className="mt-1.5 font-medium">{e.hackathon.title}</p>
                      <p className="text-xs text-muted"><DateTime value={e.hackathon.startsAt} format="date" /> → <DateTime value={e.hackathon.endsAt} format="date" /></p>
                    </div>
                    <div className="flex gap-6 text-right">
                      <div><p className="text-xl font-semibold tabular">{e.views}</p><p className="text-xs text-muted">page views</p></div>
                      <div><p className="text-xl font-semibold tabular">{e.clicks}</p><p className="text-xs text-muted">site visits</p></div>
                      <div><p className="text-xl font-semibold tabular">{e.optedIn}</p><p className="text-xs text-muted">opted in</p></div>
                    </div>
                  </div>
                  {e.prize && <p className="mt-2 text-[13px]"><span className="text-muted">Prize:</span> {e.prize}</p>}
                  <div className="mt-3 flex gap-4 text-[13px]">
                    <Link href={`/sponsor/${e.hackathon.id}`} className="font-medium text-brand hover:underline">See participants</Link>
                    <Link href={`/hackathons/${e.hackathon.slug}`} className="text-muted hover:text-ink">Event page</Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
        <Card className="h-fit">
          <CardHeader><div><CardTitle>Company profile</CardTitle><CardDescription>Shown on every event you sponsor.</CardDescription></div></CardHeader>
          <CardContent><SponsorProfileForm id={sponsor.id} initial={sponsor} /></CardContent>
        </Card>
      </div>
    </>
  );
}
