import { Mascot } from "@/components/common/mascot";
import Link from "next/link";
import { ArrowRight, Award, CalendarDays, Compass, Mail, Ticket, Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { CurrentUser } from "@/lib/auth/session";
import { announcementsFor } from "@/services/operations";
import { listMyInvitations } from "@/services/teams";
import { PageHeader, Section, StatCard, EmptyState } from "@/components/common/page";
import { StatusBadge, PhaseBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AnnouncementList } from "./Announcements";
import { EventProgress } from "./EventProgress";
import { NextStepCard } from "./NextStepCard";
import { TourStart } from "@/components/nexi/TourStart";
import { nextStep } from "@/lib/next-step";
import { InvitationActions } from "@/components/teams/InvitationActions";

export async function ParticipantDashboard({ user }: { user: CurrentUser }) {
  const now = new Date();
  const [registrations, invitations, announcements, certificates, upcoming] = await Promise.all([
    prisma.registration.findMany({
      where: { userId: user.id, status: { not: "CANCELLED" } },
      orderBy: { hackathon: { startsAt: "asc" } },
      include: {
        hackathon: {
          include: {
            teamMembers: { where: { userId: user.id }, include: { team: { include: { submission: { select: { status: true } }, _count: { select: { members: true } } } } } },
            attendance: { where: { userId: user.id, type: "CHECK_IN" }, take: 1 },
            certificates: { where: { userId: user.id, revokedAt: null }, take: 1 },
          },
        },
      },
    }),
    listMyInvitations(user.id),
    announcementsFor(user, { take: 5 }),
    prisma.certificate.count({ where: { userId: user.id, revokedAt: null } }),
    prisma.hackathon.findMany({
      where: { status: "PUBLISHED", registrationClosesAt: { gte: now }, registrations: { none: { userId: user.id } } },
      orderBy: { startsAt: "asc" },
      take: 3,
    }),
  ]);

  const active = registrations.filter((r) => r.hackathon.status !== "ARCHIVED");
  // One card per event that is on or coming up, the nearest first; past ones only until their results were seen to.
  const next = active
    .filter((r) => (r.hackathon.status === "PUBLISHED" || r.hackathon.status === "COMPLETED") && now.getTime() - r.hackathon.endsAt.getTime() < 7 * 86_400_000)
    .flatMap((r) => {
      const h = r.hackathon;
      const m = h.teamMembers[0];
      const step = nextStep({
        event: h,
        registration: r.status,
        checkedIn: h.attendance.length > 0,
        certificate: h.certificates.length > 0,
        team: m ? { ...m.team, members: m.team._count.members, submission: m.team.submission?.status ?? null } : null,
        isLeader: m?.team.leaderId === user.id,
        runsTeam: !!m?.team.oneLogin && m.team.leaderId === user.id,
      }, now);
      return step ? [{ step, h, team: m?.team.name ?? null, canAskHelp: r.status === "APPROVED" && now <= h.endsAt }] : [];
    })
    .slice(0, 2);
  // Whoever holds a team's one login has everyone's passes on the team page; everyone else has their own on the event page.
  const toured = active.find((r) => r.status === "APPROVED" && r.hackathon.status === "PUBLISHED" && r.hackathon.endsAt > now && r.hackathon.teamMembers.length > 0)?.hackathon;
  const tourTeam = toured?.teamMembers[0]?.team;
  const teamsCount = active.filter((r) => r.hackathon.teamMembers.length > 0).length;

  return (
    <>
      {toured && tourTeam && (tourTeam.oneLogin && tourTeam.leaderId === user.id
        ? <TourStart kind="lead" href={`/teams/${tourTeam.id}`} />
        : <TourStart kind="member" href={`/my/events/${toured.slug}`} />)}
      <PageHeader
        title={<span className="inline-flex items-center gap-3"><Mascot mood="wave" className="size-14 shrink-0" />Hi, {user.name.split(" ")[0]}</span>}
        description="Here's where you stand across your hackathons."
        actions={
          <Button asChild variant="outline">
            <Link href="/hackathons"><Compass /> Explore hackathons</Link>
          </Button>
        }
      />

      {next.map((x) => <NextStepCard key={x.h.id} step={x.step} event={{ id: x.h.id, title: x.h.title }} team={x.team} canAskHelp={x.canAskHelp} />)}

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Registered events" value={active.length} icon={Ticket} href="/my/events" />
        <StatCard label="Teams" value={teamsCount} icon={Users} href="/teams" />
        <StatCard label="Pending invites" value={invitations.length} icon={Mail} href="/teams" />
        <StatCard label="Certificates" value={certificates} icon={Award} href="/my/certificates" />
      </div>

      {invitations.length > 0 && (
        <Section title="Team invitations" description="Accepting one closes your other invites for the same event.">
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  <span className="font-medium">{inv.invitedBy.name}</span> invited you to{" "}
                  <span className="font-medium">{inv.team.name}</span>
                  <span className="text-muted"> · {inv.team.hackathon.title} · {inv.team._count.members} member(s)</span>
                  {inv.message && <p className="mt-1 text-[13px] text-muted">&ldquo;{inv.message}&rdquo;</p>}
                </div>
                <InvitationActions id={inv.id} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_340px]">
        <div>
          <Section title="Your events">
            {active.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="You haven't registered for a hackathon yet"
                description="Find an event that fits you and sign up in under a minute."
                action={<Button asChild><Link href="/hackathons">Browse hackathons</Link></Button>}
              />
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {active.map((r) => {
                  const h = r.hackathon;
                  const membership = h.teamMembers[0];
                  const team = membership?.team;
                  const steps = [
                    { label: "Registered", done: true },
                    { label: "Approved", done: r.status === "APPROVED" },
                    { label: "Team", done: !!team },
                    { label: "Checked in", done: h.attendance.length > 0 || h.mode === "ONLINE" },
                    { label: "Submitted", done: team?.submission?.status === "SUBMITTED" },
                    { label: "Results", done: !!h.resultsPublishedAt },
                  ];
                  return (
                    <Card key={r.id} className="p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link href={`/my/events/${h.slug}`} className="font-semibold hover:underline">{h.title}</Link>
                            <PhaseBadge hackathon={h} />
                          </div>
                          <p className="mt-1 text-[13px] text-muted">
                            <DateTime value={h.startsAt} format="date" /> – <DateTime value={h.endsAt} format="date" />
                            {team ? <> · Team <span className="text-ink-2">{team.name}</span></> : null}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={r.status} />
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/my/events/${h.slug}`}>Open <ArrowRight /></Link>
                          </Button>
                        </div>
                      </div>
                      {r.status !== "REJECTED" && r.status !== "WAITLISTED" && (
                        <div className="mt-4"><EventProgress steps={steps} /></div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </Section>

          {upcoming.length > 0 && (
            <Section title="Open for registration" actions={<Link href="/hackathons" className="text-[13px] text-muted hover:text-ink">See all</Link>}>
              <div className="grid gap-3 sm:grid-cols-3">
                {upcoming.map((h) => (
                  <Link key={h.id} href={`/hackathons/${h.slug}`} className="rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong">
                    <PhaseBadge hackathon={h} />
                    <p className="mt-2 font-medium leading-snug">{h.title}</p>
                    <p className="mt-1 text-xs text-muted">Starts <DateTime value={h.startsAt} format="date" /></p>
                  </Link>
                ))}
              </div>
            </Section>
          )}
        </div>

        <Section title="Announcements">
          <AnnouncementList items={announcements} />
        </Section>
      </div>
    </>
  );
}
