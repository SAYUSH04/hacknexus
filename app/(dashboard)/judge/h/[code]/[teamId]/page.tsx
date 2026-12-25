import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { getTeamForJudge } from "@/services/judge-portal";
import { getDeck } from "@/services/decks";
import { orNotFound } from "@/lib/page";
import { PageHeader } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScoringForm } from "@/components/judge/ScoringForm";
import { ProjectDossier, TeamMembersCard } from "@/components/judge/ProjectDossier";
import { StartScoring } from "@/components/judge/StartScoring";
import { DeclareConflict, WithdrawConflict } from "@/components/judge/ConflictControls";
import { hackathonOrBack } from "../../_lookup";

export const metadata = { title: "Evaluate team" };

export default async function JudgeTeamPage({ params }: { params: Promise<{ code: string; teamId: string }> }) {
  const user = await requireRole("JUDGE", "ADMIN");
  const { code, teamId } = await params;
  const h = await hackathonOrBack(user, code);
  if (teamId.length > 40) notFound();
  const team = await orNotFound(getTeamForJudge(h.id, teamId, user.id));
  const s = team.submission;
  const deck = s?.status === "SUBMITTED" ? await getDeck(teamId) : null;
  const mine = s?.assignments[0];
  const conflict = s?.judgeConflicts[0];
  const back = `/judge/h/${encodeURIComponent(h.slug)}`;
  const status = mine?.evaluation?.status;

  let panel: React.ReactNode;
  if (s && conflict) {
    panel = (
      <Card>
        <CardHeader><div><CardTitle>You stepped aside</CardTitle><CardDescription>You declared a conflict of interest with this team{conflict.reason ? `: “${conflict.reason}”` : "."} Organisers can see this and won&apos;t assign it to you.</CardDescription></div></CardHeader>
        {!h.resultsPublishedAt && <CardContent><WithdrawConflict hackathonId={h.id} submissionId={s.id} /></CardContent>}
      </Card>
    );
  } else if (!s || s.status !== "SUBMITTED") {
    panel = <Card><CardHeader><div><CardTitle>Not ready to score</CardTitle><CardDescription>{s ? "This team's project is still a draft. It can be scored once they submit it." : "This team hasn't started a submission yet."}</CardDescription></div></CardHeader></Card>;
  } else if (!mine) {
    panel = h.resultsPublishedAt ? (
      <Card><CardHeader><div><CardTitle className="flex items-center gap-2"><Lock className="size-4" /> Judging closed</CardTitle><CardDescription>Results are published.</CardDescription></div></CardHeader></Card>
    ) : (
      <Card>
        <CardHeader><div><CardTitle>Your scorecard</CardTitle><CardDescription>Read the problem statement, solution and team first. Scoring uses {h.criteria.length} criteria; you can save a draft and submit when you&apos;re sure.</CardDescription></div></CardHeader>
        <CardContent><StartScoring hackathonId={h.id} submissionId={s.id} /></CardContent>
      </Card>
    );
  } else {
    panel = (
      <ScoringForm
        assignmentId={mine.id}
        criteria={h.criteria}
        initialScores={Object.fromEntries((mine.evaluation?.scores ?? []).map((x) => [x.criterionId, x.value]))}
        initialComments={mine.evaluation?.comments ?? ""}
        locked={status === "SUBMITTED" || !!h.resultsPublishedAt}
        shareFeedback={h.shareFeedback}
        doneHref={back}
      />
    );
  }

  return (
    <>
      <PageHeader
        back={{ href: back, label: `All teams in ${h.title}` }}
        title={team.name}
        eyebrow={s ? <StatusBadge status={status ?? "TODO"} label={status === "SUBMITTED" ? "You submitted scores" : status ? "Your draft" : s.status === "SUBMITTED" ? "Not scored yet" : "Draft project"} /> : undefined}
        description={[s?.status === "SUBMITTED" ? s.title : null, team.track?.name].filter(Boolean).join(" · ") || undefined}
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_440px]">
        <div className="space-y-6">
          {s?.status === "SUBMITTED" ? <ProjectDossier s={s} deck={deck} /> : team.description ? <Card><CardHeader><CardTitle>About the team</CardTitle></CardHeader><CardContent><p className="prose-plain text-sm text-ink-2">{team.description}</p></CardContent></Card> : null}
          <TeamMembersCard teamName={team.name} members={team.members} />
        </div>
        <div className="space-y-3 xl:sticky xl:top-4 xl:self-start">
          {panel}
          {s && !conflict && status !== "SUBMITTED" && !h.resultsPublishedAt && <DeclareConflict hackathonId={h.id} submissionId={s.id} teamName={team.name} />}
        </div>
      </div>
    </>
  );
}
