import { orNotFound } from "@/lib/page";
import Link from "next/link";
import { FileCode2 } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getTeam } from "@/services/teams";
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

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const { team, isLeader } = await orNotFound(getTeam(id, user));
  const h = team.hackathon;
  const [tracks, eligibility] = await Promise.all([
    prisma.track.findMany({ where: { hackathonId: h.id }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
    submissionEligibility(team.id),
  ]);
  const locked = new Date() > h.submissionDeadline || h.status !== "PUBLISHED";
  const seatsLeft = h.maxTeamSize - team.members.length - team.invitations.length;

  return (
    <>
      <PageHeader
        back={{ href: "/teams", label: "Teams" }}
        title={team.name}
        description={<>{h.title} · {team.members.length}/{h.maxTeamSize} members{team.track ? ` · ${team.track.name}` : ""}</>}
        actions={<Button asChild variant="brand"><Link href={`/teams/${team.id}/submission`}><FileCode2 /> {team.submission ? "Edit submission" : "Start submission"}</Link></Button>}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><div><CardTitle>Members</CardTitle><CardDescription>Team size {h.minTeamSize}–{h.maxTeamSize}. {locked && "Teams are locked after the submission deadline."}</CardDescription></div></CardHeader>
            <CardContent className="pt-2">
              <MemberList teamId={team.id} members={team.members} isLeader={isLeader} meId={user.id} locked={locked} />
            </CardContent>
          </Card>
          {isLeader && !locked && (
            <Card>
              <CardHeader><div><CardTitle>Invite teammates</CardTitle><CardDescription>They need a HackNexus account and a registration for {h.title}. {seatsLeft > 0 ? `${seatsLeft} seat(s) left.` : "Your team is full."}</CardDescription></div></CardHeader>
              <CardContent className="space-y-4">
                <InviteForm teamId={team.id} disabled={seatsLeft <= 0} />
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
          {!locked && seatsLeft > 0 && (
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
              <CardHeader><div><CardTitle>Team settings</CardTitle>{team.needsName && <CardDescription>You were registered without a team name, so you&apos;re {team.name} for now. Choose your own below.</CardDescription>}</div></CardHeader>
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
              <p className="text-xs text-muted">Deadline <DateTime value={h.submissionDeadline} /></p>
              {!eligibility.ok && (
                <ul className="space-y-1 rounded-md bg-warning-soft p-3 text-xs text-warning">
                  {eligibility.reasons.map((r) => <li key={r}>• {r}</li>)}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
