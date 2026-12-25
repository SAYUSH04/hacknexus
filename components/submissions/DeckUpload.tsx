"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Presentation, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DateTime } from "@/components/common/date-time";
import { useAction } from "@/hooks/use-action";
import { api, isUnreachable } from "@/lib/client";
import { DECK_MAX_BYTES, DECK_PART_BYTES, megabytes, partCount } from "@/lib/deck";

type Deck = { filename: string; size: number; finishedAt: Date | null; uploadedBy: { name: string } };
type Sending = { name: string; done: number; total: number; waiting: boolean };

const MAX_MB = DECK_MAX_BYTES / 1024 / 1024;
/** Long enough for one piece on very slow Wi-Fi. */
const PIECE_TIMEOUT_MS = 120_000;

/** No answer, or the server is busy or broken: worth trying again. Anything else is a real refusal. */
const passing = (e: unknown) => isUnreachable(e) || (e as { status: number }).status >= 500;

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const stop = () => { clearTimeout(t); window.removeEventListener("online", stop); signal.removeEventListener("abort", stop); done(); };
    const t = setTimeout(stop, ms);
    window.addEventListener("online", stop);
    signal.addEventListener("abort", stop);
  });

async function putPiece(url: string, body: Blob, signal: AbortSignal) {
  const res = await fetch(url, { method: "PUT", body, headers: { "Content-Type": "application/octet-stream" }, signal: AbortSignal.any([signal, AbortSignal.timeout(PIECE_TIMEOUT_MS)]) });
  if (res.ok) return;
  const { error } = await res.json().catch(() => ({}));
  throw Object.assign(new Error(error ?? "Upload failed."), { status: res.status });
}

/** The team's PPT: sent in small pieces, so weak Wi-Fi only costs the piece that was on its way. */
export function DeckUpload({ teamId, deck, canChange }: { teamId: string; deck: Deck | null; canChange: boolean }) {
  const router = useRouter();
  const { run, busy } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = !!sending;

  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);

  async function send(file: File) {
    setError(null);
    if (!/\.(pptx?|pdf)$/i.test(file.name)) return setError("Choose a PowerPoint file (.pptx or .ppt) or a PDF.");
    if (file.size === 0) return setError("That file is empty.");
    if (file.size > DECK_MAX_BYTES) return setError(`That file is ${megabytes(file.size)}. The limit is ${MAX_MB} MB. In PowerPoint, select a picture, then Picture Format → Compress Pictures, or take out videos.`);

    const control = new AbortController();
    const { signal } = control;
    stop.current = control;
    const total = partCount(file.size);
    setSending({ name: file.name, done: 0, total, waiting: false });

    /** Keeps trying through dropped connections until it works or the person cancels. */
    const persist = async <T,>(step: () => Promise<T>): Promise<T> => {
      for (let wait = 1000; ; wait = Math.min(wait * 2, 15_000)) {
        try {
          const result = await step();
          setSending((s) => s && { ...s, waiting: false });
          return result;
        } catch (e) {
          if (signal.aborted || !passing(e)) throw e;
          setSending((s) => s && { ...s, waiting: true });
          await pause(wait, signal);
          if (signal.aborted) throw e;
        }
      }
    };

    try {
      const base = `/api/teams/${teamId}/deck`;
      const uploadKey = `${file.name}:${file.size}:${file.lastModified}`.slice(-400);
      const up = await persist(() => api<{ id: string; done: boolean; have: number[] }>(base, { body: { filename: file.name.slice(-255), size: file.size, uploadKey }, timeoutMs: 30_000 }));
      if (!up.done) {
        const have = new Set(up.have);
        setSending((s) => s && { ...s, done: have.size });
        for (let i = 0; i < total; i++) {
          if (have.has(i)) continue;
          // Read first: a file changed or moved since it was chosen fails here, and trying again wouldn't help.
          const bytes = await file.slice(i * DECK_PART_BYTES, (i + 1) * DECK_PART_BYTES).arrayBuffer().catch(() => {
            throw Object.assign(new Error("The file changed or moved while it was uploading. Choose it again."), { status: 400 });
          });
          await persist(() => putPiece(`${base}/${up.id}/parts/${i}`, new Blob([bytes]), signal));
          setSending((s) => s && { ...s, done: s.done + 1 });
        }
        await persist(() => api(`${base}/${up.id}`, { method: "POST", timeoutMs: 30_000 }));
      }
      toast.success("Your PPT is uploaded");
      router.refresh();
    } catch (e) {
      if (!signal.aborted) setError((e as Error).message);
    } finally {
      if (stop.current === control) stop.current = null;
      setSending(null);
    }
  }

  const percent = sending ? Math.round((sending.done / sending.total) * 100) : 0;
  return (
    <Card>
      <CardHeader><div><CardTitle className="flex items-center gap-2"><Presentation className="size-4" /> Your PPT</CardTitle><CardDescription>PowerPoint or PDF, up to {MAX_MB} MB. Only your team, the organisers and, once you submit, the judges can open it.</CardDescription></div></CardHeader>
      <CardContent className="space-y-3">
        {deck ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-[1.5px] border-frame/60 bg-mint/50 px-3 py-2.5">
            <div className="min-w-0 text-sm">
              <p className="break-words font-semibold">{deck.filename}</p>
              <p className="text-xs text-muted">{megabytes(deck.size)} · uploaded <DateTime value={deck.finishedAt!} /> by {deck.uploadedBy.name}</p>
            </div>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm"><a href={`/api/teams/${teamId}/deck`}><Download /> Download</a></Button>
              {canChange && !sending && (
                <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => { if (confirm("Remove your PPT? You can upload one again until the deadline.")) void run(`/api/teams/${teamId}/deck`, { method: "DELETE", success: "PPT removed" }); }}><Trash2 /> Remove</Button>
              )}
            </div>
          </div>
        ) : (
          !sending && <p className="text-sm text-muted">{canChange ? "Nothing uploaded yet." : "No PPT uploaded. The note below says why you can't upload one now."}</p>
        )}
        {sending && (
          <div className="space-y-2" role="status">
            <div className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate">{sending.name}</span><span className="tabular shrink-0 font-semibold">{percent}%</span></div>
            <div className="h-3 overflow-hidden rounded-full border-[1.5px] border-frame bg-sunken"><div className="h-full bg-brand transition-[width]" style={{ width: `${percent}%` }} /></div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={`text-xs ${sending.waiting ? "text-warning" : "text-muted"}`}>{sending.waiting ? "The connection dropped. Carrying on by itself as soon as it's back." : "Keep this page open until it's done."}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => stop.current?.abort()}><X /> Cancel</Button>
            </div>
          </div>
        )}
        {error && <p role="alert" className="rounded-md border-[1.5px] border-danger/50 bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
        {canChange && !sending && (
          <>
            <input ref={input} type="file" aria-label="PPT file" className="hidden" accept=".pptx,.ppt,.pdf" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void send(f); }} />
            <Button type="button" variant={deck ? "outline" : "brand"} size="sm" onClick={() => input.current?.click()}><Upload /> {deck ? "Replace PPT" : "Upload PPT"}</Button>
            <p className="text-xs text-muted">This saves on its own. You still need to press Submit project below.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
