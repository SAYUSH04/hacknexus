import { requireRole } from "@/lib/auth/session";
import { FileCode2, ExternalLink, GitBranch, PlayCircle, Presentation } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { EmptyState } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { safeUrl } from "@/lib/utils";
import { unsubmittedTeams } from "@/services/event-day";
import { DeckList } from "@/components/admin/DeckList";
import { RemindTeams } from "@/components/admin/EventTodos";

export default async function AdminSubmissionsPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [missing, subs] = await Promise.all([unsubmittedTeams(id), prisma.submission.findMany({
    where: { hackathonId: id },
    orderBy: [{ status: "desc" }, { submittedAt: "asc" }],
    include: {
      team: { select: { name: true } }, track: { select: { name: true } }, problemStatement: { select: { title: true } },
      assignments: { include: { judge: { select: { name: true } }, evaluation: { select: { status: true } } } },
    },
  })]);
  const waiting = missing.teams.length > 0 && (
    <Card className="flex flex-wrap items-center justify-between gap-3 bg-butter/60 p-4">
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{missing.teams.length} team{missing.teams.length === 1 ? " hasn't" : "s haven't"} submitted</p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {missing.teams.map((t) => <li key={t.id}><Badge tone={t.draft ? "warning" : "neutral"}>{t.name}: {t.draft ? "draft" : "nothing yet"}{t.open ? "" : ", closed"}</Badge></li>)}
        </ul>
      </div>
      {missing.canRemind && <RemindTeams hackathonId={id} />}
    </Card>
  );
  if (subs.length === 0) return <div className="grid gap-3">{waiting}<DeckList hackathonId={id} /><EmptyState icon={FileCode2} title="No submissions yet" description="Teams can save drafts once hacking starts." /></div>;
  return (
    <div className="grid gap-3">
      {waiting}
      <DeckList hackathonId={id} />
      {subs.map((s) => {
        const links = [
          { u: safeUrl(s.githubUrl), i: GitBranch, l: "Repository" },
          { u: safeUrl(s.liveUrl), i: ExternalLink, l: "Live" },
          { u: safeUrl(s.presentationUrl), i: Presentation, l: "Slides link" },
          { u: safeUrl(s.videoUrl), i: PlayCircle, l: "Video" },
        ].filter((x) => x.u);
        return (
          <Card key={s.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{s.title}</p><StatusBadge status={s.status} />{s.track && <Badge>{s.track.name}</Badge>}</div>
                <p className="text-[13px] text-muted">{s.team.name} · v{s.version} · {s.submittedAt ? <>submitted <DateTime value={s.submittedAt} /></> : "draft"}</p>
                {s.tagline && <p className="mt-1 text-sm text-ink-2">{s.tagline}</p>}
                {s.technologies.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{s.technologies.map((t) => <Badge key={t}>{t}</Badge>)}</div>}
              </div>
              <div className="flex flex-wrap gap-3">
                {links.map((x) => <a key={x.l} href={x.u!} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink"><x.i className="size-3.5" />{x.l}</a>)}
              </div>
            </div>
            {s.assignments.length > 0 && (
              <p className="mt-3 border-t border-line pt-2 text-xs text-muted">
                Judges: {s.assignments.map((a) => `${a.judge.name} (${a.evaluation?.status === "SUBMITTED" ? "scored" : a.evaluation ? "draft" : "pending"})`).join(", ")}
              </p>
            )}
          </Card>
        );
      })}
    </div>
  );
}
