import { orNotFound } from "@/lib/page";
import { ExternalLink, GitBranch, PlayCircle, Presentation, FileText } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { getAssignmentForJudge } from "@/services/judging";
import { PageHeader } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScoringForm } from "@/components/judge/ScoringForm";
import { safeUrl } from "@/lib/utils";

export const metadata = { title: "Score project" };

export default async function ScorePage({ params }: { params: Promise<{ assignmentId: string }> }) {
  const { assignmentId } = await params;
  const user = await requireRole("JUDGE", "ADMIN");
  const a = await orNotFound(getAssignmentForJudge(assignmentId, user));
  const s = a.submission;
  const locked = a.evaluation?.status === "SUBMITTED" || !!a.hackathon.resultsPublishedAt;
  const links = [
    { u: safeUrl(s.githubUrl), i: GitBranch, l: "Repository" },
    { u: safeUrl(s.liveUrl), i: ExternalLink, l: "Live demo" },
    { u: safeUrl(s.presentationUrl), i: Presentation, l: "Slides" },
    { u: safeUrl(s.videoUrl), i: PlayCircle, l: "Video" },
    ...s.documents.map((d, n) => ({ u: safeUrl(d), i: FileText, l: `Document ${n + 1}` })),
  ].filter((x) => x.u);
  const initialScores = Object.fromEntries((a.evaluation?.scores ?? []).map((x) => [x.criterionId, x.value]));

  return (
    <>
      <PageHeader back={{ href: "/judge", label: "Judging queue" }} title={s.title} eyebrow={<StatusBadge status={a.evaluation?.status ?? "TODO"} label={a.evaluation?.status === "SUBMITTED" ? "Submitted" : a.evaluation ? "Draft" : "Not started"} />} description={`${s.team.name} · ${a.hackathon.title}`} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_440px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>About the project</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              {s.tagline && <p className="text-base font-medium">{s.tagline}</p>}
              <div className="flex flex-wrap gap-1">{s.track && <Badge tone="brand">{s.track.name}</Badge>}{s.technologies.map((t) => <Badge key={t}>{t}</Badge>)}</div>
              {s.problemStatement && <p className="text-muted">Problem statement: <span className="text-ink">{s.problemStatement.title}</span></p>}
              <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Description</p><p className="prose-plain text-ink-2">{s.description}</p></div>
              {s.problem && <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Problem</p><p className="prose-plain text-ink-2">{s.problem}</p></div>}
              {s.solution && <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Solution</p><p className="prose-plain text-ink-2">{s.solution}</p></div>}
            </CardContent>
          </Card>
          {links.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Links</CardTitle></CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2">
                {links.map((x) => <a key={x.l} href={x.u!} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:bg-sunken"><x.i className="size-4 text-muted" />{x.l}</a>)}
              </CardContent>
            </Card>
          )}
          {s.screenshots.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Screenshots</CardTitle></CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {s.screenshots.map((src) => safeUrl(src) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <a key={src} href={safeUrl(src)!} target="_blank" rel="noopener noreferrer nofollow"><img src={safeUrl(src)!} alt="Project screenshot" className="aspect-video w-full rounded-md border border-line object-cover" loading="lazy" referrerPolicy="no-referrer" /></a>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
        <div><ScoringForm assignmentId={a.id} criteria={a.hackathon.criteria} initialScores={initialScores} initialComments={a.evaluation?.comments ?? ""} locked={locked} /></div>
      </div>
    </>
  );
}
