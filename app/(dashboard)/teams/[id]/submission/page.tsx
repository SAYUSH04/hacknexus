import { orNotFound } from "@/lib/page";
import { requireUser } from "@/lib/auth/session";
import { teamDeadline } from "@/lib/phase";
import { getTeamForSubmission, submissionEligibility } from "@/services/submissions";
import { PageHeader, Section } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { DateTime, RelativeTime } from "@/components/common/date-time";
import { getDeck } from "@/services/decks";
import { DeckUpload } from "@/components/submissions/DeckUpload";
import { SubmissionForm } from "@/components/submissions/SubmissionForm";

export const metadata = { title: "Submission" };

export default async function SubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const team = await orNotFound(getTeamForSubmission(id, user));
  const [eligibility, deck] = await Promise.all([submissionEligibility(id), getDeck(id)]);
  const s = team.submission;
  const deadline = teamDeadline(team.hackathon, team);
  const isMember = team.members.some((m) => m.userId === user.id);

  return (
    <>
      <PageHeader
        back={{ href: `/teams/${team.id}`, label: team.name }}
        title={s ? s.title : "New submission"}
        eyebrow={s ? <StatusBadge status={s.status} /> : undefined}
        description={<>For {team.hackathon.title}. Deadline <DateTime value={deadline} />{deadline > team.hackathon.submissionDeadline && " (extra time for your team)"}.{s?.submittedAt && <> Submitted <DateTime value={s.submittedAt} />.</>}</>}
      />
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[1fr_260px]">
        <div className="min-w-0 space-y-6">
          <DeckUpload teamId={team.id} deck={deck} canChange={eligibility.ok && isMember} reason={isMember ? eligibility.reasons[0] : undefined} />
          <SubmissionForm
            teamId={team.id}
            initial={s}
            tracks={team.hackathon.tracks}
            problems={team.hackathon.problemStatements}
            disabled={!eligibility.ok || !isMember}
            reasons={isMember ? eligibility.reasons : ["Only team members can edit this submission."]}
          />
        </div>
        {s && s.versions.length > 0 && (
          <Section title="Version history" description="Every save is kept.">
            <ol className="space-y-2.5 border-l border-line pl-4">
              {s.versions.map((v) => (
                <li key={v.id} className="text-[13px]">
                  <span className="font-medium">v{v.version}</span> <span className="text-muted">by {v.createdBy.name}</span>
                  <span className="block text-xs text-faint"><RelativeTime value={v.createdAt} /></span>
                </li>
              ))}
            </ol>
          </Section>
        )}
      </div>
    </>
  );
}
