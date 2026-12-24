"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { api, isUnreachable } from "@/lib/client";
import { dropDraft, readDraft, writeDraft } from "@/lib/device-store";

type Draft = { scores: Record<string, number>; comments: string };
/** saved: on the server. device: only in this browser, because the server can't be reached. */
type SaveState = "idle" | "saving" | "saved" | "device";
const AUTOSAVE_MS = 1200;
const RETRY_MS = 15_000;

type Criterion = { id: string; name: string; description: string | null; weight: number; maxScore: number };

export function ScoringForm({ assignmentId, criteria, initialScores, initialComments, locked, shareFeedback, doneHref = "/judge" }: { assignmentId: string; criteria: Criterion[]; initialScores: Record<string, number>; initialComments: string; locked: boolean; shareFeedback: boolean; doneHref?: string }) {
  const router = useRouter();
  const { run, busy } = useAction();
  const [scores, setScores] = useState<Record<string, number>>(initialScores);
  const [comments, setComments] = useState(initialComments);
  const [state, setState] = useState<SaveState>("idle");
  const draftKey = `score:${assignmentId}`;
  /** Changes the server doesn't have yet. */
  const unsaved = useRef<Draft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saving = useRef<Promise<void> | null>(null);

  /** Sends what's unsaved, one request at a time, so an older one can't land last. */
  const autosave = useCallback(async () => {
    clearTimeout(timer.current);
    if (saving.current) await saving.current;
    const draft = unsaved.current;
    if (!draft) return;
    setState("saving");
    saving.current = (async () => {
      try {
        await api(`/api/evaluations/${assignmentId}`, { method: "PUT", body: { ...draft, submit: false }, timeoutMs: 15_000 });
        if (unsaved.current === draft) { unsaved.current = null; dropDraft(draftKey); setState("saved"); }
      } catch (e) {
        if (isUnreachable(e)) {
          setState("device");
        } else {
          setState("idle");
          toast.error((e as Error).message);
        }
      }
    })();
    await saving.current;
    saving.current = null;
  }, [assignmentId, draftKey]);
  useEffect(() => {
    if (state !== "device") return;
    const t = setTimeout(() => void autosave(), RETRY_MS);
    return () => clearTimeout(t);
  }, [state, autosave]);

  function change(next: Draft) {
    setScores(next.scores);
    setComments(next.comments);
    unsaved.current = next;
    writeDraft(draftKey, next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void autosave(), AUTOSAVE_MS);
  }

  useEffect(() => {
    if (locked) { dropDraft(draftKey); return; }
    // Marks that never reached the server before this page was last closed.
    const left = readDraft<Draft>(draftKey);
    if (left) queueMicrotask(() => {
      const known = Object.fromEntries(Object.entries(left.scores).filter(([id]) => criteria.some((c) => c.id === id)));
      setScores(known);
      setComments(left.comments);
      unsaved.current = { scores: known, comments: left.comments };
      void autosave();
    });
    const again = () => void autosave();
    window.addEventListener("online", again);
    return () => { window.removeEventListener("online", again); clearTimeout(timer.current); if (unsaved.current) again(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per scorecard
  }, [draftKey, locked, autosave]);

  const total = useMemo(() => {
    const w = criteria.reduce((s, c) => s + c.weight, 0) || 1;
    return (criteria.reduce((s, c) => s + ((scores[c.id] ?? 0) / c.maxScore) * c.weight, 0) / w) * 100;
  }, [criteria, scores]);
  const complete = criteria.every((c) => scores[c.id] != null);

  async function save(submit: boolean) {
    if (submit && !confirm("Submit this evaluation? You won't be able to change it afterwards.")) return;
    clearTimeout(timer.current);
    if (saving.current) await saving.current;
    const ok = await run(`/api/evaluations/${assignmentId}`, { method: "PUT", body: { scores, comments, submit }, success: submit ? "Evaluation submitted" : "Draft saved", onError: (e) => {
      if (!isUnreachable(e)) return false;
      setState("device");
      toast.error(submit ? "No connection, so this isn't submitted yet. Your marks are kept: press Submit again when you're back online." : "No connection. Your marks are kept on this device.");
      return true;
    } });
    if (ok) { unsaved.current = null; dropDraft(draftKey); setState("saved"); }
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
                  onClick={() => change({ scores: { ...scores, [c.id]: i }, comments })}
                  className={`h-9 min-w-9 rounded-md border text-sm tabular transition-colors ${v === i ? "border-frame bg-brand-pastel font-semibold text-ink" : "border-line bg-surface hover:border-line-strong"} disabled:opacity-60`}>
                  {i}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <Field label={shareFeedback ? "Feedback for the team" : "Comments"} htmlFor="comments" hint={shareFeedback ? "The team can read this after results are out, without your name. Be specific and kind." : "Only organisers can see this."}>
        <Textarea id="comments" value={comments} onChange={(e) => change({ scores, comments: e.target.value })} rows={4} disabled={locked} maxLength={4000} />
      </Field>
      <div data-bottom-bar className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface/95 px-4 py-3 shadow-pop backdrop-blur">
        <p className="text-sm">Weighted score <span className="ml-1 font-mono text-lg font-semibold tabular">{total.toFixed(1)}</span><span className="text-faint">/100</span>
          {!locked && state !== "idle" && <span role="status" className={`block text-xs ${state === "device" ? "font-medium text-warning" : "text-muted"}`}>{state === "saving" ? "Saving…" : state === "saved" ? "Draft saved. Not submitted yet." : <><CloudOff className="mr-1 inline size-3.5" />Kept on this device. Saves when you&apos;re back online.</>}</span>}
        </p>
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
