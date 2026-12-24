"use client";

import { useState } from "react";
import { PencilLine, Shuffle, Trophy, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useAction } from "@/hooks/use-action";

export function AutoAssign({ hackathonId, judges }: { hackathonId: string; judges: number }) {
  const { run, busy } = useAction();
  const [n, setN] = useState(Math.min(2, Math.max(1, judges)));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="text-[13px] text-muted" htmlFor="perProject">Judges per project</label>
      <Input id="perProject" type="number" min={1} max={Math.max(1, judges)} value={n} onChange={(e) => setN(Number(e.target.value))} className="w-20" />
      <Button variant="outline" loading={busy} disabled={judges === 0} onClick={() => run(`/api/hackathons/${hackathonId}/judging/assign`, { body: { mode: "auto", judgesPerProject: n }, success: "Assignments balanced" })}>
        <Shuffle /> Auto-assign
      </Button>
    </div>
  );
}

export function AssignJudges({ hackathonId, submissionId, judges, assigned, conflicts = [] }: { hackathonId: string; submissionId: string; judges: { id: string; name: string }[]; assigned: string[]; conflicts?: { judgeId: string; reason: string | null }[] }) {
  const { run, busy } = useAction();
  const toggle = (id: string) => {
    const next = assigned.includes(id) ? assigned.filter((x) => x !== id) : [...assigned, id];
    run(`/api/hackathons/${hackathonId}/judging/assign`, { body: { mode: "manual", submissionId, judgeIds: next }, success: "Assignment updated" });
  };
  return (
    <div className="flex flex-wrap gap-1">
      {judges.map((j) => {
        const on = assigned.includes(j.id);
        const coi = conflicts.find((c) => c.judgeId === j.id);
        if (coi) {
          return (
            <span key={j.id} title={`Conflict of interest${coi.reason ? `: ${coi.reason}` : ""}`} className="cursor-help rounded-full border border-dashed border-danger/50 px-2 py-0.5 text-[12px] text-danger line-through decoration-danger/60">
              {j.name}
            </span>
          );
        }
        return (
          <button key={j.id} disabled={busy} onClick={() => toggle(j.id)} className={`rounded-full border px-2 py-0.5 text-[12px] transition-colors ${on ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-muted hover:border-line-strong hover:text-ink"}`} aria-pressed={on}>
            {j.name}
          </button>
        );
      })}
    </div>
  );
}

export function PublishResults({ hackathonId, published, rows }: { hackathonId: string; published: boolean; rows: { submissionId: string; title: string; rank: number }[] }) {
  const { run, busy } = useAction();
  const [finalists, setFinalists] = useState(Math.min(5, rows.length));
  const [awards, setAwards] = useState<Record<string, string>>(() => {
    const defaults = ["Winner", "1st Runner-up", "2nd Runner-up"];
    return Object.fromEntries(rows.slice(0, 3).map((r, i) => [r.submissionId, defaults[i]!]));
  });

  if (published) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm"><Badge tone="success" dot>Published</Badge> Results are public and scores are locked.</p>
        <Button variant="outline" loading={busy} onClick={() => confirm("Unpublish results? The results page will be hidden, and you can reopen a judge's scores to correct them.") && run(`/api/hackathons/${hackathonId}/results`, { body: { publish: false }, success: "Results unpublished" })}><Undo2 /> Unpublish</Button>
      </div>
    );
  }
  if (rows.length === 0) return <p className="text-sm text-muted">Results can be published once at least one evaluation is submitted.</p>;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <label htmlFor="finalists" className="text-[13px] text-muted">Top</label>
        <Input id="finalists" type="number" min={0} max={rows.length} value={finalists} onChange={(e) => setFinalists(Number(e.target.value))} className="w-20" />
        <span className="text-[13px] text-muted">projects are finalists</span>
      </div>
      <div className="space-y-2">
        <p className="text-[13px] font-medium text-ink-2">Awards (leave blank for none)</p>
        {rows.slice(0, 30).map((r) => (
          <div key={r.submissionId} className="grid grid-cols-[32px_1fr_180px] items-center gap-2 text-sm">
            <span className="font-mono text-muted tabular">#{r.rank}</span>
            <span className="truncate">{r.title}</span>
            <Input value={awards[r.submissionId] ?? ""} onChange={(e) => setAwards({ ...awards, [r.submissionId]: e.target.value })} placeholder="Award name" className="h-8" aria-label={`Award for ${r.title}`} />
          </div>
        ))}
      </div>
      <Button variant="brand" loading={busy} disabled={rows.length === 0} onClick={() => {
        if (!confirm("Publish official results? Everyone will be notified and scores will lock.")) return;
        run(`/api/hackathons/${hackathonId}/results`, {
          body: { publish: true, finalistCount: finalists, awards: Object.entries(awards).filter(([, a]) => a.trim()).map(([submissionId, award]) => ({ submissionId, award })) },
          success: "Results published 🏆",
        });
      }}>
        <Trophy /> Publish results
      </Button>
    </div>
  );
}

/** Gives one submitted scorecard back to its judge, after a wrong score. */
export function ReopenScores({ hackathonId, assignmentId, judge, team }: { hackathonId: string; assignmentId: string; judge: string; team: string }) {
  const { run, busy } = useAction();
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={`Let ${judge} change the scores for ${team}`}
      title="Let this judge change their scores"
      className="-my-0.5 -mr-1 ml-1 inline-grid size-6 place-items-center rounded align-middle text-muted hover:bg-sunken hover:text-ink disabled:opacity-50"
      onClick={() => confirm(`Let ${judge} change their scores for ${team}? They leave the ranking until ${judge} submits them again.`) && run(`/api/hackathons/${hackathonId}/judging/reopen`, { body: { assignmentId }, success: `${judge} can change their scores now` })}
    >
      <PencilLine className="size-3.5" />
    </button>
  );
}
