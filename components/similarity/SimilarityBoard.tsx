"use client";

import { useState } from "react";
import Link from "next/link";
import { ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/common/status";
import { useAction } from "@/hooks/use-action";

type Side = { id: string; title: string; tagline: string | null; githubUrl: string | null; liveUrl: string | null; team: { id: string; name: string } };
type Flag = {
  id: string; score: number; signals: string[]; aiSummary: string | null; status: string; reviewNote: string | null;
  submissionA: Side; submissionB: Side; reviewedBy: { name: string } | null;
};

export function ScanButton({ hackathonId }: { hackathonId: string }) {
  const { run, busy } = useAction();
  return (
    <Button variant="brand" loading={busy}
      onClick={() => run<{ compared: number; flagged: number }>(`/api/hackathons/${hackathonId}/similarity`, { body: {}, onSuccess: () => {}, success: "Check finished" })}>
      <ScanSearch /> Run similarity check
    </Button>
  );
}

function SideCard({ s }: { s: Side }) {
  return (
    <div className="min-w-0 rounded-md border border-line p-3">
      <p className="truncate text-sm font-medium">{s.title}</p>
      <p className="truncate text-xs text-muted">{s.team.name}</p>
      {s.tagline && <p className="mt-1 line-clamp-2 text-[13px] text-ink-2">{s.tagline}</p>}
      <div className="mt-1.5 flex gap-3 text-xs">
        {s.githubUrl && <a href={s.githubUrl} target="_blank" rel="noreferrer noopener" className="text-brand hover:underline">Repo</a>}
        {s.liveUrl && <a href={s.liveUrl} target="_blank" rel="noreferrer noopener" className="text-brand hover:underline">Demo</a>}
        <Link href={`/teams/${s.team.id}/submission`} className="text-brand hover:underline">Full submission</Link>
      </div>
    </div>
  );
}

export function SimilarityFlagCard({ flag, aiEnabled }: { flag: Flag; aiEnabled: boolean }) {
  const { run, busy } = useAction();
  const [status, setStatus] = useState(flag.status);
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm"><span className="font-semibold tabular">{Math.round(flag.score * 100)}%</span> <span className="text-muted">text similarity · {flag.signals.length} signal{flag.signals.length === 1 ? "" : "s"}</span></p>
        <StatusBadge status={flag.status} label={flag.status === "PENDING" ? "Needs review" : undefined} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2"><SideCard s={flag.submissionA} /><SideCard s={flag.submissionB} /></div>
      <ul className="mt-3 space-y-0.5 text-[13px] text-ink-2">{flag.signals.map((s) => <li key={s}>• {s}</li>)}</ul>
      {flag.aiSummary && <p className="mt-3 rounded-md bg-sunken px-3 py-2 text-[13px] text-ink-2"><span className="font-medium">Summary: </span>{flag.aiSummary}</p>}
      {aiEnabled && !flag.aiSummary && (
        <Button size="sm" variant="ghost" className="mt-2" loading={busy} onClick={() => run(`/api/similarity/${flag.id}/explain`, { body: {}, success: "Summary ready" })}>
          Summarise the overlap
        </Button>
      )}
      <form
        className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-[230px_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(`/api/similarity/${flag.id}`, { method: "PATCH", body: { status, note: f.get("note") }, success: "Review saved" });
        }}
      >
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Review outcome">
          <option value="PENDING">Not reviewed</option>
          <option value="CLEARED">Cleared, independent work</option>
          <option value="NEEDS_FOLLOW_UP">Follow up with teams</option>
        </Select>
        <Textarea name="note" rows={1} maxLength={1000} defaultValue={flag.reviewNote ?? ""} placeholder="Private note for organisers" aria-label="Review note" />
        <Button type="submit" variant="outline" loading={busy}>Save</Button>
      </form>
      {flag.reviewedBy && <p className="mt-1 text-[11px] text-faint">Last reviewed by {flag.reviewedBy.name}</p>}
    </div>
  );
}
