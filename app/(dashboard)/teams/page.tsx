import Link from "next/link";
import { Users } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { listMyInvitations, listMyTeams } from "@/services/teams";
import { PageHeader, Section, EmptyState } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { Avatar } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InvitationActions } from "@/components/teams/InvitationActions";

export const metadata = { title: "Teams" };

export default async function TeamsPage() {
  const user = await requireUser();
  const [teams, invites] = await Promise.all([listMyTeams(user.id), listMyInvitations(user.id)]);
  return (
    <>
      <PageHeader title="Teams" description="Your teams and the invitations waiting for you. Create a team from the event's page in My events." />
      {invites.length > 0 && (
        <Section title="Invitations">
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {invites.map((inv) => (
              <li key={inv.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  <span className="font-medium">{inv.team.name}</span>
                  <span className="text-muted"> · {inv.team.hackathon.title} · invited by {inv.invitedBy.name}</span>
                  {inv.message && <p className="mt-1 text-[13px] text-muted">&ldquo;{inv.message}&rdquo;</p>}
                </div>
                <InvitationActions id={inv.id} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="My teams">
        {teams.length === 0 ? (
          <EmptyState icon={Users} title="You're not on a team yet" description="Register for a hackathon, then create a team or accept an invite." action={<Button asChild><Link href="/my/events">Go to my events</Link></Button>} />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {teams.map((t) => (
              <Card key={t.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link href={`/teams/${t.id}`} className="font-semibold hover:underline">{t.name}</Link>
                    <p className="text-xs text-muted">{t.hackathon.title}</p>
                  </div>
                  <StatusBadge status={t.submission?.status ?? "DRAFT"} label={t.submission ? (t.submission.status === "SUBMITTED" ? "Submitted" : "Draft") : "No submission"} />
                </div>
                <div className="mt-3 flex -space-x-1.5">
                  {t.members.map((m) => <Avatar key={m.id} name={m.user.name} size="sm" className="ring-2 ring-surface" />)}
                </div>
                <p className="mt-2 text-xs text-muted">{t.members.length}/{t.hackathon.maxTeamSize} members</p>
              </Card>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
