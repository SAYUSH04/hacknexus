import Link from "next/link";
import { ArrowRight, Printer, Search, Users } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { listTeamsForJudge } from "@/services/judge-portal";
import { PageHeader, EmptyState, StatCard } from "@/components/common/page";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { hackathonOrBack } from "../_lookup";

export const metadata = { title: "Teams to evaluate" };

type MyStatus = "none" | "todo" | "draft" | "done" | "conflict";
const STATUS: Record<MyStatus, { label: string; tone: "neutral" | "warning" | "success" | "brand" }> = {
  none: { label: "No submission yet", tone: "neutral" },
  todo: { label: "Ready to score", tone: "brand" },
  draft: { label: "Your draft", tone: "warning" },
  done: { label: "You scored this", tone: "success" },
  conflict: { label: "Conflict declared", tone: "neutral" },
};

export default async function JudgeTeamsPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ q?: string; track?: string; show?: string }> }) {
  const user = await requireRole("JUDGE", "ADMIN");
  const { code } = await params;
  const sp = await searchParams;
  const h = await hackathonOrBack(user, code);
  const teams = await listTeamsForJudge(h.id, user.id);

  const rows = teams.map((t) => {
    const s = t.submission;
    // An unfinished project belongs to its team until they submit it.
    const project = s?.status === "SUBMITTED" ? s : null;
    const mine = s?.assignments[0];
    const my: MyStatus = s?.judgeConflicts.length ? "conflict" : !s || s.status !== "SUBMITTED" ? "none" : mine?.evaluation?.status === "SUBMITTED" ? "done" : mine?.evaluation ? "draft" : "todo";
    return { ...t, project, my, assigned: !!mine };
  });
  const q = sp.q?.trim().toLowerCase() ?? "";
  const shown = rows.filter((r) =>
    (!q || r.name.toLowerCase().includes(q) || r.project?.title.toLowerCase().includes(q) || r.members.some((m) => m.user.name.toLowerCase().includes(q))) &&
    (!sp.track || r.track?.id === sp.track) &&
    (sp.show === "all" || r.my !== "none" || !!q),
  );
  const ready = rows.filter((r) => r.my !== "none" && r.my !== "conflict").length;
  const done = rows.filter((r) => r.my === "done").length;
  // Their own drafts first, then teams the organiser gave them, then the rest.
  const next = h.resultsPublishedAt ? undefined : rows.filter((r) => r.my === "draft").concat(rows.filter((r) => r.my === "todo" && r.assigned), rows.filter((r) => r.my === "todo"))[0];
  const base = `/judge/h/${encodeURIComponent(h.slug)}`;

  return (
    <>
      <PageHeader
        back={{ href: "/judge", label: "Judging" }}
        title={h.title}
        eyebrow={<span className="text-xs text-muted">Hackathon ID <code className="rounded bg-butter px-1.5 py-0.5 font-mono font-semibold text-ink">{h.slug}</code></span>}
        description="Pick a team to see its problem statement, proposed solution and members, then score it against the event's criteria. Other judges' scores stay hidden from you."
        actions={<Button asChild variant="outline"><Link href={`${base}/sheet`}><Printer /> Printable score sheet</Link></Button>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Teams" value={rows.length} />
        <StatCard label="Submitted projects" value={ready} />
        <StatCard label="You've scored" value={done} hint={ready ? `of ${ready}` : undefined} />
        <StatCard label="Criteria" value={h.criteria.length} hint={h.criteria.map((c) => c.name).slice(0, 2).join(", ") + (h.criteria.length > 2 ? "…" : "")} />
      </div>
      {next && done + rows.filter((r) => r.my === "draft").length > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border-[1.5px] border-frame bg-butter/60 px-4 py-3">
          <p className="text-sm"><b>{done} of {ready} scored.</b> {next.my === "draft" ? `Your scores for ${next.name} aren't submitted yet.` : `Next team: ${next.name}.`}</p>
          <Button asChild variant="brand"><Link href={`${base}/${next.id}`}>{next.my === "draft" ? "Finish" : "Score"} {next.name} <ArrowRight /></Link></Button>
        </div>
      )}
      {!h.resultsPublishedAt && ready > 0 && done === ready && <p className="mb-6 rounded-lg border-[1.5px] border-frame bg-mint/60 px-4 py-3 text-sm font-semibold">You&apos;ve scored every submitted team. Thank you!</p>}
      {h.resultsPublishedAt && <p className="mb-4 rounded-md border border-line bg-sunken px-3 py-2 text-sm">Results are published, so scores are locked. You can still read every project.</p>}

      <form className="mb-4 flex flex-wrap gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input name="q" defaultValue={sp.q} placeholder="Team, project or member" className="w-64 pl-8" aria-label="Search teams" />
        </div>
        {h.tracks.length > 0 && (
          <Select name="track" defaultValue={sp.track ?? ""} className="w-48" aria-label="Track"><option value="">All tracks</option>{h.tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        )}
        <Select name="show" defaultValue={sp.show ?? ""} className="w-52" aria-label="Which teams"><option value="">Teams with a submission</option><option value="all">All teams</option></Select>
        <Button type="submit" variant="outline">Filter</Button>
      </form>

      {shown.length === 0 ? (
        <EmptyState icon={Users} title={rows.length ? "No teams match" : "No teams yet"} description={rows.length ? "Try another search, or show all teams." : "Teams appear here as participants form them."} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((t) => (
            <li key={t.id}>
              <Link href={`${base}/${t.id}`} className={cn("flex h-full flex-col rounded-lg border-[1.5px] bg-surface p-4 transition-[box-shadow,border-color] hover:border-frame hover:shadow-[3px_3px_0_var(--color-frame)]", t.my === "done" ? "border-success/40" : "border-line")}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold">{t.name}</p>
                  <Badge tone={STATUS[t.my].tone}>{STATUS[t.my].label}</Badge>
                </div>
                {t.project ? <p className="mt-1 text-sm">{t.project.title}{t.project.tagline ? <span className="text-muted"> · {t.project.tagline}</span> : null}</p> : <p className="mt-1 text-sm text-faint">{t.submission ? "Project still in draft" : "No project yet"}</p>}
                {t.project?.problemStatement && <p className="mt-2 text-xs text-muted">Problem: <span className="text-ink-2">{t.project.problemStatement.title}</span></p>}
                <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-3 text-xs text-muted">
                  {t.track && <Badge tone="brand">{t.track.name}</Badge>}
                  <span>{t.members.map((m) => m.user.name).join(", ")}</span>
                  {t.assigned && t.my !== "done" && <span className="font-semibold text-ink-2">· Assigned to you</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
