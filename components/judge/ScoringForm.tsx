"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";

type Criterion = { id: string; name: string; description: string | null; weight: number; maxScore: number };

export function ScoringForm({ assignmentId, criteria, initialScores, initialComments, locked, shareFeedback, doneHref = "/judge" }: { assignmentId: string; criteria: Criterion[]; initialScores: Record<string, number>; initialComments: string; locked: boolean; shareFeedback: boolean; doneHref?: string }) {
  const router = useRouter();
  const { run, busy } = useAction();
  const [scores, setScores] = useState<Record<string, number>>(initialScores);
  const [comments, setComments] = useState(initialComments);

  const total = useMemo(() => {
    const w = criteria.reduce((s, c) => s + c.weight, 0) || 1;
    return (criteria.reduce((s, c) => s + ((scores[c.id] ?? 0) / c.maxScore) * c.weight, 0) / w) * 100;
  }, [criteria, scores]);
  const complete = criteria.every((c) => scores[c.id] != null);

  async function save(submit: boolean) {
    if (submit && !confirm("Submit this evaluation? You won't be able to change it afterwards.")) return;
    const ok = await run(`/api/evaluations/${assignmentId}`, { method: "PUT", body: { scores, comments, submit }, success: submit ? "Evaluation submitted" : "Draft saved" });
    if (ok && submit) router.push(doneHref);
  }

  return (
    <div className="space-y-5">
      {criteria.map((c) => {
        const v = scores[c.id];
        return (
          <div key={c.id} className="rounded-lg border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div><p className="font-medium">{c.name}</p>{c.description && <p className="text-[13px] text-muted">{c.description}</p>}</div>
              <span className="shrink-0 font-mono text-lg font-semibold tabular">{v ?? "–"}<span className="text-sm text-faint">/{c.maxScore}</span></span>
            </div>
            <div className={c.maxScore <= 10 ? "mt-3 grid gap-1" : "mt-3 flex flex-wrap gap-1"} style={c.maxScore <= 10 ? { gridTemplateColumns: `repeat(${c.maxScore + 1}, minmax(0, 1fr))` } : undefined} role="radiogroup" aria-label={c.name}>
              {Array.from({ length: c.maxScore + 1 }, (_, i) => i).map((i) => (
                <button key={i} type="button" role="radio" aria-checked={v === i} disabled={locked}
                  onClick={() => setScores({ ...scores, [c.id]: i })}
                  className={`h-9 min-w-9 rounded-md border text-sm tabular transition-colors ${v === i ? "border-frame bg-brand-pastel font-semibold text-ink" : "border-line bg-surface hover:border-line-strong"} disabled:opacity-60`}>
                  {i}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <Field label={shareFeedback ? "Feedback for the team" : "Comments"} htmlFor="comments" hint={shareFeedback ? "The team can read this after results are out, without your name. Be specific and kind." : "Only organisers can see this."}>
        <Textarea id="comments" value={comments} onChange={(e) => setComments(e.target.value)} rows={4} disabled={locked} maxLength={4000} />
      </Field>
      <div data-bottom-bar className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface/95 px-4 py-3 shadow-pop backdrop-blur">
        <p className="text-sm">Weighted score <span className="ml-1 font-mono text-lg font-semibold tabular">{total.toFixed(1)}</span><span className="text-faint">/100</span></p>
        {!locked && (
          <div className="flex gap-2">
            <Button variant="outline" loading={busy} onClick={() => save(false)}><Save /> Save draft</Button>
            <Button variant="brand" loading={busy} disabled={!complete} onClick={() => save(true)}><Send /> Submit evaluation</Button>
          </div>
        )}
      </div>
    </div>
  );
}
