"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

type Answer = { answer: string; answered: boolean; sources: string[]; mode: "ai" | "faq" };
type Turn = { q: string; a?: Answer; error?: string };

const STARTERS = ["When are submissions due?", "How big can teams be?", "What's on the schedule next?"];

/** Ask questions about one event. Answers come only from the event's official information. */
export function AskAssistant({ hackathonId, signedIn, loginHref, aiEnabled }: { hackathonId: string; signedIn: boolean; loginHref: string; aiEnabled: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function ask(q: string) {
    const question = q.trim();
    if (question.length < 3 || busy) return;
    setBusy(true);
    setTurns((t) => [...t, { q: question }]);
    try {
      const a = await api<Answer>(`/api/hackathons/${hackathonId}/assistant`, { body: { question } });
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, a } : x)));
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: (e as Error).message } : x)));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="rounded-lg border border-line bg-surface">
      <div className="border-b border-line px-4 py-3">
        <p className="flex items-center gap-2 text-sm font-medium"><MessageCircleQuestion className="size-4 text-brand" /> Ask about this event</p>
        <p className="mt-0.5 text-[11px] text-faint">{aiEnabled ? "Claude answers from the official event information only." : "Answers come from the official FAQ and event details."}</p>
      </div>
      <div className="max-h-80 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {turns.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {STARTERS.map((s) => (
              <button key={s} type="button" disabled={!signedIn} onClick={() => ask(s)}
                className="rounded-full border border-line px-3 py-1 text-[13px] text-ink-2 transition-colors hover:border-line-strong hover:bg-sunken disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className="space-y-1.5 text-sm">
            <p className="ml-auto w-fit max-w-[85%] rounded-lg rounded-br-sm border border-frame/40 bg-brand-pastel px-3 py-1.5 text-ink">{t.q}</p>
            {t.a ? (
              <div className={cn("max-w-[92%] rounded-lg rounded-bl-sm px-3 py-2", t.a.answered ? "bg-sunken" : "bg-warning-soft")}>
                <p className="prose-plain text-ink-2">{t.a.answer}</p>
                {t.a.sources.length > 0 && <p className="mt-1 text-[11px] text-muted">From: {t.a.sources.join(" · ")}</p>}
              </div>
            ) : t.error ? (
              <p className="text-[13px] text-danger">{t.error}</p>
            ) : (
              <p className="text-[13px] text-muted">Looking that up…</p>
            )}
          </div>
        ))}
      </div>
      {signedIn ? (
        <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); ask(input.current?.value ?? ""); }}>
          <Input ref={input} maxLength={500} placeholder="Can we use an existing project?" aria-label="Your question" disabled={busy} />
          <Button type="submit" size="icon" aria-label="Ask" loading={busy}><ArrowUp /></Button>
        </form>
      ) : (
        <p className="border-t border-line px-4 py-3 text-[13px] text-muted"><Link href={loginHref} className="font-medium text-brand hover:underline">Sign in</Link> to ask a question.</p>
      )}
    </div>
  );
}
