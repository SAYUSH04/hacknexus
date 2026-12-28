import { orNotFound } from "@/lib/page";
import Link from "next/link";
import QRCode from "qrcode";
import { FileCode2 } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getJoinCode, getTeam } from "@/services/teams";
import { submissionEligibility } from "@/services/submissions";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { DateTime, RelativeTime } from "@/components/common/date-time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CancelInviteButton, InviteForm, MemberList, TeamSettingsForm } from "@/components/teams/TeamManager";
import { TeammateSuggestions } from "@/components/matching/Suggestions";
import { aiEnabled } from "@/lib/ai";
import { extras } from "@/lib/features";
import { teamDeadline } from "@/lib/phase";
import { appUrl } from "@/lib/email";
import { getTeamFeedback } from "@/services/judging";
import { teamPasses } from "@/services/team-logins";
import { AddTeammate } from "@/components/teams/Teammates";
import { HelpRequestDialog } from "@/components/participant/HelpRequestForm";
import { JoinLink } from "@/components/teams/JoinLink";

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const { team, isLeader } = await orNotFound(getTeam(id, user));
  const h = team.hackathon;
  const [tracks, eligibility, joinCode, feedback, passes] = await Promise.all([
    prisma.track.findMany({ where: { hackathonId: h.id }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
    submissionEligibility(team.id),
    getJoinCode(user, team.id),
    getTeamFeedback(team.id),
    teamPasses(user, team.id).then((list) => Promise.all(list.map(async (p) => ({ ...p, svg: await QRCode.toString(`hnx:${p.code}`, { type: "svg", margin: 1, width: 200 }) })))),
  ]);
  /** Signed in with the login that runs the whole team. */
  const runsTeam = team.oneLogin && team.leaderId === user.id;
  const deadline = teamDeadline(h, team);
  const locked = new Date() > h.submissionDeadline || h.status !== "PUBLISHED";
  // The same rule as asking: an approved registration, while the event is on.
  const helpOpen = h.status === "PUBLISHED" && new Date() <= h.endsAt && !!(await prisma.registration.findFirst({ where: { hackathonId: h.id, userId: user.id, status: "APPROVED" }, select: { id: true } }));
  const seatsLeft = h.maxTeamSize - team.members.length - team.invitations.length;

  return (
    <>
      <PageHeader
        back={{ href: "/teams", label: "Teams" }}
        title={team.name}
        description={<>{h.title} · {team.members.length}/{h.maxTeamSize} members{team.track ? ` · ${team.track.name}` : ""}</>}
        actions={<>{helpOpen && <HelpRequestDialog hackathonId={h.id} />}<Button asChild variant="brand"><Link href={`/teams/${team.id}/submission`} data-tour="submit" data-tour-due={deadline.toISOString()}><FileCode2 /> {team.submission ? "Edit submission" : "Start submission"}</Link></Button></>}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card data-tour="details">
            <CardHeader><div><CardTitle>Members</CardTitle><CardDescription>Team size {h.minTeamSize === h.maxTeamSize ? h.maxTeamSize : `${h.minTeamSize}–${h.maxTeamSize}`}. {locked && "Teams are locked after the submission deadline."}</CardDescription></div></CardHeader>
            <CardContent className="pt-2">
              <MemberList teamId={team.id} members={team.members} isLeader={isLeader} meId={user.id} locked={locked} oneLogin={team.oneLogin} />
            </CardContent>
          </Card>
          {runsTeam && !locked && (
            <Card>
              <CardHeader><div><CardTitle>Add teammates</CardTitle><CardDescription>{seatsLeft > 0 ? `${seatsLeft} seat(s) left. ` : "Your team is full. "}They don&apos;t need accounts: this login runs the whole team. Check that your own name is right in your <Link href="/profile" className="underline">profile</Link>.</CardDescription></div></CardHeader>
              <CardContent><AddTeammate teamId={team.id} disabled={seatsLeft <= 0} /></CardContent>
            </Card>
          )}
          {passes.length > 0 && (
            <Card data-tour="passes">
              <CardHeader><div><CardTitle>Team passes</CardTitle><CardDescription>Show these at the entrance and at meals. Each person has their own.</CardDescription></div></CardHeader>
              <CardContent>
                <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {passes.map((p) => (
                    <li key={p.id} className="text-center">
                      <div className="mx-auto w-[200px] rounded-lg border border-line bg-white p-2 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: p.svg }} />
                      <p className="mt-2 text-sm font-semibold">{p.name}</p>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          {isLeader && !locked && !team.oneLogin && (
            <Card>
              <CardHeader><div><CardTitle>Invite teammates</CardTitle><CardDescription>{seatsLeft > 0 ? `${seatsLeft} seat(s) left.` : "Your team is full."}</CardDescription></div></CardHeader>
              <CardContent className="space-y-4">
                <JoinLink teamId={team.id} url={joinCode ? `${appUrl()}/join/${joinCode}` : null} />
                <div className="border-t border-line pt-4">
                  <p className="mb-2 text-[13px] text-muted">Or invite by email someone who already registered for {h.title}.</p>
                  <InviteForm teamId={team.id} disabled={seatsLeft <= 0} />
                </div>
                {team.invitations.length > 0 && (
                  <ul className="divide-y divide-line rounded-md border border-line">
                    {team.invitations.map((inv) => (
                      <li key={inv.id} className="flex items-center justify-between px-3 py-2 text-sm">
                        <span>{inv.invitedUser.name} <span className="text-muted">· sent <RelativeTime value={inv.createdAt} /></span></span>
                        <CancelInviteButton id={inv.id} />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}
          {extras.matching && !locked && seatsLeft > 0 && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Suggested teammates</CardTitle>
                  <CardDescription>Registered participants who are looking for a team, ranked by the skills and role your team is missing.{!isLeader && " Only the team lead can send invites."}</CardDescription>
                </div>
              </CardHeader>
              <CardContent><TeammateSuggestions teamId={team.id} isLeader={isLeader} aiEnabled={aiEnabled()} /></CardContent>
            </Card>
          )}
          {isLeader && !locked && (
            <Card>
              <CardHeader><div><CardTitle>Team settings</CardTitle>{team.needsName && <CardDescription>You don&apos;t have a team name yet, so you&apos;re {team.name} for now. Choose your own below.</CardDescription>}</div></CardHeader>
              <CardContent>
                <TeamSettingsForm teamId={team.id} tracks={tracks} initial={{ name: team.name, description: team.description, trackId: team.trackId, lookingForMembers: team.lookingForMembers }} />
              </CardContent>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Submission</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {team.submission ? (
                <>
                  <div className="flex items-center justify-between"><span className="font-medium">{team.submission.title}</span><StatusBadge status={team.submission.status} /></div>
                  {team.submission.submittedAt && <p className="text-xs text-muted">Submitted <DateTime value={team.submission.submittedAt} /></p>}
                </>
              ) : (
                <p className="text-muted">No submission yet.</p>
              )}
              <p className="text-xs text-muted">Deadline <DateTime value={deadline} />{deadline > h.submissionDeadline && " (extra time for your team)"}</p>
              {!eligibility.ok && (
                <ul className="space-y-1 rounded-md bg-warning-soft p-3 text-xs text-warning">
                  {eligibility.reasons.map((r) => <li key={r}>• {r}</li>)}
                </ul>
              )}
            </CardContent>
          </Card>
          {feedback && (
            <Card>
              <CardHeader><div><CardTitle>Feedback from the judges</CardTitle><CardDescription>Only your team can see this. Judges&apos; names are left out.</CardDescription></div></CardHeader>
              <CardContent className="space-y-3 text-sm">
                {feedback.length === 0 ? <p className="text-muted">The judges didn&apos;t leave written comments.</p> : feedback.map((f, i) => (
                  <blockquote key={i} className="prose-plain rounded-md border border-line bg-sunken/50 p-3 text-ink-2">{f}</blockquote>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
