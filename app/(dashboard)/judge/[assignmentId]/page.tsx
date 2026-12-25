import { redirect } from "next/navigation";
import { extras } from "@/lib/features";
import { orNotFound } from "@/lib/page";
import { requireRole } from "@/lib/auth/session";
import { getDeck } from "@/services/decks";
import { getAssignmentForJudge } from "@/services/judging";
import { PageHeader } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { ScoringForm } from "@/components/judge/ScoringForm";
import { ProjectDossier, TeamMembersCard } from "@/components/judge/ProjectDossier";

export const metadata = { title: "Score project" };

export default async function ScorePage({ params }: { params: Promise<{ assignmentId: string }> }) {
  const { assignmentId } = await params;
  const user = await requireRole("JUDGE", "ADMIN");
  const a = await orNotFound(getAssignmentForJudge(assignmentId, user));
  const s = a.submission;
  // One way to score on screen: the team's page under the hackathon ID.
  if (!extras.judgeQueue) redirect(`/judge/h/${encodeURIComponent(a.hackathon.slug)}/${s.teamId}`);
  const locked = a.evaluation?.status === "SUBMITTED" || !!a.hackathon.resultsPublishedAt;
  const initialScores = Object.fromEntries((a.evaluation?.scores ?? []).map((x) => [x.criterionId, x.value]));

  return (
    <>
      <PageHeader back={{ href: "/judge", label: "Judging queue" }} title={s.title} eyebrow={<StatusBadge status={a.evaluation?.status ?? "TODO"} label={a.evaluation?.status === "SUBMITTED" ? "Submitted" : a.evaluation ? "Draft" : "Not started"} />} description={`${s.team.name} · ${a.hackathon.title}`} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_440px]">
        <div className="space-y-6">
          <ProjectDossier s={s} deck={await getDeck(s.teamId)} />
          <TeamMembersCard teamName={s.team.name} members={s.team.members} />
        </div>
        <div><ScoringForm assignmentId={a.id} criteria={a.hackathon.criteria} initialScores={initialScores} initialComments={a.evaluation?.comments ?? ""} locked={locked} shareFeedback={a.hackathon.shareFeedback} /></div>
      </div>
    </>
  );
}
