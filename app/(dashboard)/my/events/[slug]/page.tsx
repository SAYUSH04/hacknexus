import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, FileCode2, GraduationCap, LifeBuoy, Lightbulb, Users } from "lucide-react";
import { aiEnabled } from "@/lib/ai";
import { extras } from "@/lib/features";
import { teamDeadline } from "@/lib/phase";
import { listSchedule } from "@/services/schedule";
import { listMentors, listRequestsForTeam, listSlotsForTeam } from "@/services/mentors";
import { ScheduleTimeline } from "@/components/schedule/ScheduleTimeline";
import { AskAssistant } from "@/components/assistant/AskAssistant";
import { TeamSuggestions } from "@/components/matching/Suggestions";
import { MentorRequestForm, SlotBooking, TeamRequestList } from "@/components/mentors/MentorTools";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/session";
import { announcementsFor } from "@/services/operations";
import { listOpenTeams } from "@/services/teams";
import { PageHeader, Section, EmptyState } from "@/components/common/page";
import { PhaseBadge, StatusBadge } from "@/components/common/status";
import { DateTime, RelativeTime } from "@/components/common/date-time";
import { Button } from "@/components/ui/button";
import { EntryTicket } from "@/components/common/ticket";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { AnnouncementList } from "@/components/dashboard/Announcements";
import { CancelRegistrationButton } from "@/components/public/RegisterPanel";
import { HelpRequestDialog, ResolveHelpButton } from "@/components/participant/HelpRequestForm";
import { CreateTeamDialog, RequestToJoinButton } from "@/components/teams/CreateTeamForm";

export default async function EventSpacePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireRole("PARTICIPANT");
  const h = await prisma.hackathon.findUnique({ where: { slug }, include: { tracks: { orderBy: { order: "asc" } }, problemStatements: { orderBy: { order: "asc" } } } });
  if (!h) notFound();
  const reg = await prisma.registration.findUnique({
    where: { hackathonId_userId: { hackathonId: h.id, userId: user.id } },
    include: { attendance: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!reg) notFound();

  const [membership, announcements, help, openTeams] = await Promise.all([
    prisma.teamMember.findFirst({
      where: { userId: user.id, hackathonId: h.id },
      include: { team: { include: { members: { include: { user: { select: { name: true } } } }, submission: true, track: true } } },
    }),
    announcementsFor(user, { hackathonId: h.id, take: 10 }),
    prisma.helpRequest.findMany({ where: { hackathonId: h.id, requesterId: user.id }, orderBy: { createdAt: "desc" }, take: 5, include: { assignee: { select: { name: true } } } }),
    listOpenTeams(h.id),
  ]);
  const team = membership?.team;
  const [schedule, mentors, slots, mentorRequests] = await Promise.all([
    listSchedule(h.id),
    listMentors(h.id),
    listSlotsForTeam(h.id, team?.id ?? null),
    team ? listRequestsForTeam(team.id) : Promise.resolve([]),
  ]);
  const ai = aiEnabled();
  const active = reg.status === "APPROVED" || reg.status === "PENDING";
  const lastAttendance = reg.attendance[0];

  return (
    <>
      <PageHeader
        back={{ href: "/my/events", label: "My events" }}
        title={h.title}
        eyebrow={<div className="flex gap-2"><PhaseBadge hackathon={h} /><StatusBadge status={reg.status} /></div>}
        description={<><DateTime value={h.startsAt} /> → <DateTime value={h.endsAt} /> · submissions due <DateTime value={team ? teamDeadline(h, team) : h.submissionDeadline} /></>}
        actions={
          <>
            <Button asChild variant="ghost"><Link href={`/hackathons/${h.slug}`}>Event page <ArrowUpRight /></Link></Button>
            {reg.status === "APPROVED" && <HelpRequestDialog hackathonId={h.id} />}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          {h.problemStatements.length > 0 && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2"><Lightbulb className="size-4 text-muted" /> {h.problemStatements.length === 1 ? "Problem statement" : "Problem statements"}</CardTitle>
                  <CardDescription>{h.problemStatements.length === 1 ? "Build your project around this." : "Pick one, and choose the same one in your submission."}</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <ol className="space-y-5">
                  {h.problemStatements.map((p, i) => (
                    <li key={p.id}>
                      <p className="font-semibold">{h.problemStatements.length > 1 && <span className="mr-1.5 font-mono text-xs text-muted">PS-{String(i + 1).padStart(2, "0")}</span>}{p.title}</p>
                      <p className="prose-plain mt-1 text-sm text-ink-2">{p.description}</p>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}

          <Card data-tour="details">
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><Users className="size-4 text-muted" /> Team</CardTitle>
                <CardDescription>Teams of {h.minTeamSize === h.maxTeamSize ? h.maxTeamSize : `${h.minTeamSize}–${h.maxTeamSize}`}. Every member needs an approved registration before you can submit.</CardDescription>
              </div>
              {team && <Button asChild size="sm" variant="outline"><Link href={`/teams/${team.id}`}>Manage team</Link></Button>}
            </CardHeader>
            <CardContent>
              {team ? (
                <div>
                  <p className="font-semibold">{team.name} {team.track && <Badge className="ml-1">{team.track.name}</Badge>}</p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    {team.members.map((m) => (
                      <span key={m.id} className="flex items-center gap-2 text-sm"><Avatar name={m.user.name} size="sm" />{m.user.name}{m.role === "LEADER" && <span className="text-xs text-muted">(lead)</span>}</span>
                    ))}
                  </div>
                </div>
              ) : active ? (
                <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted">You&apos;re not on a team yet. Create one, accept an invite, or open a join link from a teammate.</p>
                  <CreateTeamDialog hackathonId={h.id} tracks={h.tracks} />
                </div>
              ) : (
                <p className="text-sm text-muted">Team formation is available once your registration is pending or approved.</p>
              )}
            </CardContent>
          </Card>

          {team && (
            <Card data-tour="submit" data-tour-due={teamDeadline(h, team).toISOString()}>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2"><FileCode2 className="size-4 text-muted" /> Project submission</CardTitle>
                  <CardDescription>Due <DateTime value={teamDeadline(h, team)} />{teamDeadline(h, team) > h.submissionDeadline && " (extra time for your team)"}. You can edit until the deadline.</CardDescription>
                </div>
                <Button asChild size="sm" variant={team.submission ? "outline" : "brand"}>
                  <Link href={`/teams/${team.id}/submission`}>{team.submission ? "Edit submission" : "Start submission"}</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {team.submission ? (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{team.submission.title}</p>
                      <p className="text-xs text-muted">Version {team.submission.version} · updated <RelativeTime value={team.submission.updatedAt} /></p>
                    </div>
                    <StatusBadge status={team.submission.status} />
                  </div>
                ) : (
                  <p className="text-sm text-muted">Nothing saved yet. Start a draft any time once hacking begins.</p>
                )}
              </CardContent>
            </Card>
          )}

          {extras.matching && !team && active && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Find a team that fits</CardTitle>
                  <CardDescription>Matches your skills, interests and preferred role against teams with open spots. Fill in your <Link href="/profile" className="underline">profile</Link> for better matches.</CardDescription>
                </div>
              </CardHeader>
              <CardContent><TeamSuggestions hackathonId={h.id} aiEnabled={ai} /></CardContent>
            </Card>
          )}

          {mentors.length > 0 && reg.status === "APPROVED" && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2"><GraduationCap className="size-4 text-muted" /> Mentors</CardTitle>
                  <CardDescription>{mentors.map((m) => m.name + (m.expertise ? ` (${m.expertise})` : "")).join(", ")}</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <SlotBooking slots={slots} teamId={team?.id ?? null} mentors={mentors} />
                {team && (
                  <div className="space-y-3 border-t border-line pt-4">
                    <p className="text-sm font-medium">Stuck on something?</p>
                    <MentorRequestForm hackathonId={h.id} teamId={team.id} mentors={mentors} />
                    <TeamRequestList requests={mentorRequests} />
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {schedule.length > 0 && (
            <Section title="Schedule" description="In your time zone.">
              <Card className="p-5"><ScheduleTimeline items={schedule} /></Card>
            </Section>
          )}

          {!team && active && openTeams.length > 0 && (
            <Section title="Teams looking for members" description="Ask to join and the leader gets your details to send an invite.">
              <div className="grid gap-3 sm:grid-cols-2">
                {openTeams.filter((t) => t.members.length < h.maxTeamSize).map((t) => (
                  <Card key={t.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{t.name}</p>
                        <p className="text-xs text-muted">{t.members.length}/{h.maxTeamSize} members{t.track ? ` · ${t.track.name}` : ""}</p>
                      </div>
                      <RequestToJoinButton teamId={t.id} />
                    </div>
                    {t.description && <p className="mt-2 text-[13px] text-muted">{t.description}</p>}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {[...new Set(t.members.flatMap((m) => m.user.skills))].slice(0, 6).map((s) => <Badge key={s}>{s}</Badge>)}
                    </div>
                  </Card>
                ))}
              </div>
            </Section>
          )}

          <Section title="Announcements"><AnnouncementList items={announcements} empty="No announcements for this event yet." /></Section>
        </div>

        <div className="space-y-6">
          {extras.assistant && <AskAssistant hackathonId={h.id} signedIn loginHref="/login" aiEnabled={ai} />}
          <Card data-tour="passes">
            <CardHeader><CardTitle>Check-in pass</CardTitle></CardHeader>
            <CardContent className="px-3 sm:px-4">
              {reg.status === "APPROVED" ? (
                <div className="text-center">
                  <EntryTicket event={h} name={user.name} team={team?.name} code={reg.checkInCode} />
                  {team?.oneLogin && team.leaderId === user.id
                    ? <p className="mt-3 text-[13px] text-muted">This one is yours. Your teammates&apos; passes are on the <Link href={`/teams/${team.id}`} className="underline">team page</Link>.</p>
                    : <p className="mt-3 text-[13px] text-muted">Show this at the entrance. It&apos;s personal, so don&apos;t share it.</p>}
                  {lastAttendance && (
                    <p className="mt-2 text-xs">
                      <Badge tone={lastAttendance.type === "CHECK_IN" ? "success" : "neutral"} dot>{lastAttendance.type === "CHECK_IN" ? "Checked in" : "Checked out"}</Badge>{" "}
                      <span className="text-muted"><RelativeTime value={lastAttendance.createdAt} /></span>
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted">Your QR pass appears here once your registration is approved.</p>
              )}
            </CardContent>
          </Card>

          {help.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><LifeBuoy className="size-4 text-muted" /> Your help requests</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {help.map((r) => (
                  <div key={r.id} className="flex items-start justify-between gap-2 text-sm">
                    <div>
                      <p className="font-medium">{r.title}</p>
                      <p className="text-xs text-muted">{r.assignee ? `${r.assignee.name} is helping` : "Waiting for a volunteer"}</p>
                    </div>
                    {r.status === "RESOLVED" ? <StatusBadge status="RESOLVED" /> : <ResolveHelpButton id={r.id} />}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {active && new Date() < h.endsAt && !(team?.oneLogin && team.leaderId === user.id) && (
            <Card className="p-5">
              <p className="text-sm font-medium">Can&apos;t make it?</p>
              <p className="mb-3 mt-1 text-[13px] text-muted">Cancelling frees your seat for someone on the waitlist.</p>
              <CancelRegistrationButton hackathonId={h.id} />
            </Card>
          )}
          {!active && reg.status !== "CANCELLED" && <EmptyState title={reg.status === "WAITLISTED" ? "You're on the waitlist" : "Registration not accepted"} />}
        </div>
      </div>
    </>
  );
}
