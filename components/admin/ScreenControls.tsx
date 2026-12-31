"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Eye, EyeOff, KeyRound, Lightbulb, MessageSquareText, MonitorPlay, RotateCcw, SkipBack, Sparkles, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/utils";

type State = { mode: "auto" | "message" | "problems" | "results"; problemIds: string[]; message: string | null; revealLimit: number; revealCount: number };

export function ScreenControls({ hackathonId, link, state, problems, ranking, missing, published }: { hackathonId: string; link: string; state: State; problems: { id: string; title: string }[]; ranking: { place: number; title: string; team: string }[]; missing: string[]; published: boolean }) {
  const { run, busy } = useAction();
  const [copied, setCopied] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const url = `/api/hackathons/${hackathonId}/screen`;
  const top = ranking.filter((r) => r.place <= state.revealLimit);
  const revealedFrom = Math.max(0, top.length - state.revealCount); // positions >= this are on screen
  const nextUp = top[revealedFrom - 1];

  const modes = [
    { id: "auto" as const, icon: Timer, label: "Countdown", hint: "Live countdown, stats and the latest announcements." },
    { id: "message" as const, icon: MessageSquareText, label: "Big message", hint: "One line in giant type, like “Lunch is served 🍕”." },
    { id: "problems" as const, icon: Lightbulb, label: "Problem statement", hint: problems.length ? "The full text of what you published, in large type." : "Publish one under Tracks & criteria first." },
    { id: "results" as const, icon: Sparkles, label: "Results reveal", hint: "Reveal winners one at a time, from the bottom up." },
  ];

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <Card>
          <CardHeader><div><CardTitle>What&apos;s on the screen</CardTitle><CardDescription>Changes appear on the projector within about 3 seconds. Urgent announcements take over the screen for 15 minutes on their own.</CardDescription></div></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={busy || (m.id === "message" && !state.message) || (m.id === "problems" && !problems.length)}
                  onClick={() => run(url, { method: "PUT", body: m.id === "problems" ? { action: "show-problems", problemId: null } : { action: "set-mode", mode: m.id }, success: `Screen: ${m.label}` })}
                  className={cn(
                    "rounded-lg border-[1.5px] p-3 text-left transition-[transform,box-shadow] disabled:opacity-50",
                    state.mode === m.id ? "border-frame bg-lime shadow-[3px_3px_0_var(--color-frame)]" : "border-frame/30 bg-surface hover:-translate-y-px hover:border-frame hover:shadow-[3px_3px_0_var(--color-shade)]",
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold"><m.icon className="size-4" /> {m.label}{state.mode === m.id && <span className="ml-auto font-pixel text-[11px]">ON AIR</span>}</span>
                  <span className="mt-1 block text-xs text-muted">{m.hint}</span>
                </button>
              ))}
            </div>
            {problems.length > 1 && (
              <div className="space-y-2">
                <p className="text-[13px] text-muted">Problem statement shows all {problems.length} in turn. To keep one up, pick it here.</p>
                <div className="flex flex-wrap gap-2">
                  {problems.map((p, i) => {
                    const on = state.mode === "problems" && state.problemIds.length === 1 && state.problemIds[0] === p.id;
                    return <Button key={p.id} type="button" size="sm" variant={on ? "brand" : "outline"} aria-pressed={on} disabled={busy} onClick={() => run(url, { method: "PUT", body: { action: "show-problems", problemId: p.id }, success: "Problem statement is on screen" })}>PS-{String(i + 1).padStart(2, "0")} <span className="max-w-[22ch] truncate">{p.title}</span></Button>;
                  })}
                </div>
              </div>
            )}
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const message = String(new FormData(e.currentTarget).get("message") ?? "");
                run(url, { method: "PUT", body: { action: "set-mode", mode: "message", message }, success: "Message is on screen" });
              }}
            >
              <Textarea name="message" defaultValue={state.message ?? ""} rows={2} maxLength={240} required placeholder="Lunch is served in the atrium 🍕" aria-label="Big message" />
              <Button type="submit" variant="outline" size="sm" loading={busy}><MonitorPlay /> Show this message</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Results reveal</CardTitle>
              <CardDescription>
                {published ? "Uses the published results." : "Results aren't published yet, so this uses the live ranking from judges' scores. Only places you reveal are sent to the screen."}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm">Reveal the top
                <Select value={state.revealLimit} disabled={busy} onChange={(e) => run(url, { method: "PUT", body: { action: "reveal", step: "reset", revealLimit: Number(e.target.value) } })} className="w-20" aria-label="How many places">
                  {[3, 5, 10, 15, 20].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </label>
              <Button variant="brand" loading={busy} disabled={!nextUp} onClick={() => run(url, { method: "PUT", body: { action: "reveal", step: "next" } })}>
                <Sparkles /> {nextUp ? `Reveal #${nextUp.place}` : top.length ? "All revealed" : "Nothing to reveal"}
              </Button>
              <Button variant="outline" disabled={busy || state.revealCount === 0} onClick={() => run(url, { method: "PUT", body: { action: "reveal", step: "prev" } })}><SkipBack /> Undo</Button>
              <Button variant="ghost" disabled={busy || state.revealCount === 0} onClick={() => run(url, { method: "PUT", body: { action: "reveal", step: "reset" } })}><RotateCcw /> Start over</Button>
            </div>
            {missing.length > 0 && <p data-testid="reveal-missing" className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">Not every score is in: {missing.join(", ")}. The order can still change, so add the missing ones before you start, unless a judge skipped the team on purpose.</p>}
            {top.length === 0 ? (
              <p className="rounded-md bg-sunken px-3 py-3 text-sm text-muted">No scored projects yet. The reveal fills in once judges submit scores.</p>
            ) : (
              <ol className="divide-y divide-line rounded-md border border-line">
                {top.map((r, i) => {
                  const shown = i >= revealedFrom;
                  return (
                    <li key={`${r.place}-${r.title}`} className={cn("flex items-center gap-3 px-3 py-2 text-sm", shown && "bg-lime-soft")}>
                      <span className="w-8 font-mono tabular text-muted">#{r.place}</span>
                      <span className="min-w-0 flex-1"><span className="font-medium">{r.title}</span> <span className="text-xs text-muted">· {r.team}</span></span>
                      {shown ? <span className="flex items-center gap-1 text-xs font-medium text-success"><Eye className="size-3.5" /> on screen</span> : i === revealedFrom - 1 ? <span className="text-xs font-medium text-brand">next</span> : <EyeOff className="size-3.5 text-faint" />}
                    </li>
                  );
                })}
              </ol>
            )}
            <p className="text-xs text-muted">This list is only on your screen. Keep it off the projector if you share your laptop display.</p>
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit">
        <CardHeader><div><CardTitle>Projector link</CardTitle><CardDescription>Open it on the venue computer. It needs no sign-in, so share it only with whoever runs the display.</CardDescription></div></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input readOnly value={showKey ? link : link.replace(/k=.*/, "k=••••••••")} aria-label="Projector link" className="font-mono text-xs" onFocus={(e) => showKey && e.currentTarget.select()} />
            <Button type="button" size="icon" variant="outline" aria-label={showKey ? "Hide link" : "Show link"} onClick={() => setShowKey((v) => !v)}>{showKey ? <EyeOff /> : <Eye />}</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild><a href={link} target="_blank" rel="noreferrer"><ExternalLink /> Open screen</a></Button>
            <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}</Button>
          </div>
          <div className="border-t border-line pt-3">
            <Button type="button" variant="danger-outline" size="sm" disabled={busy} onClick={() => confirm("Make a new link? The old one stops working within a few seconds, so you'll need to open the new one on the projector.") && run(url, { method: "PUT", body: { action: "rotate-key" }, success: "New link created" })}>
              <KeyRound /> Make a new link
            </Button>
            <p className="mt-1.5 text-xs text-muted">Do this if the link leaks, for example in a photo of the screen&apos;s address bar.</p>
          </div>
          <ul className="space-y-1 border-t border-line pt-3 text-xs text-muted">
            <li>• Press <b className="text-ink-2">Full screen</b> on the projector (bottom right, hides itself).</li>
            <li>• If the venue Wi-Fi drops, the screen keeps the last view and the countdown keeps running.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
