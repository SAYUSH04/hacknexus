"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, Download, RotateCcw, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Mascot } from "@/components/common/mascot";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { parseCategories } from "@/lib/score-sheets/categories";
import { fitsOnSheet, type SheetCriterion } from "@/lib/score-sheets/layout";
import type { SheetEvent } from "@/services/score-sheets";

type Step = "event" | "categories" | "marks" | "judges" | "teams" | "date" | "review" | "done";
type Line = { from: "bot" | "me"; text: string };
type Category = SheetCriterion & { needsMarks?: boolean };
type Draft = {
  event?: SheetEvent;
  /** Null keeps the event's own categories. */
  categories?: Category[] | null;
  judges?: { ids: string[]; names: string[] };
  teamIds?: string[] | null;
  date?: string;
};
type Made = { batchId: string; sheets: number; judges: number; teams: number };

const list = (names: string[], max = 8) => (names.length > max ? `${names.slice(0, max).join(", ")} and ${names.length - max} more` : names.join(", "));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const describe = (c: SheetCriterion[]) => c.map((x) => `${x.name} (${x.maxScore})`).join(", ");

const ASK: Record<Step, (d: Draft) => string> = {
  event: () => "Hi! I'll make your judging sheets. What's the hackathon ID?",
  categories: ({ event }) =>
    event!.criteriaLocked
      ? `Judges have already submitted scores for this event, so I have to keep its categories: ${describe(event!.criteria)}. Shall I use them?`
      : `What should the judges score? Type the categories with their marks, like "Innovation 10, Design 10, Presentation 20".${event!.criteria.length ? ` The event has these now: ${describe(event!.criteria)}.` : ""}`,
  marks: ({ categories }) => `How many marks is each one out of? I still need it for ${list(categories!.filter((c) => c.needsMarks).map((c) => c.name))}.`,
  judges: ({ event }) =>
    `Who is judging? Type how many judges you have, or their names. They don't need accounts.${event!.judges.length ? ` Already on this event: ${list(event!.judges.map((j) => j.name))}.` : ""}`,
  teams: ({ event }) => `There ${event!.teams.length === 1 ? "is 1 team" : `are ${event!.teams.length} teams`}. Which ones should get sheets? You can also type team names.`,
  date: () => "Which date should I print on the sheets?",
  review: () => "Here's what I'll print. All good?",
  done: () => "Your sheets are ready. Print them on A4, one side only.",
};

function chipsFor(step: Step, d: Draft, events: { slug: string; title: string }[]): { label: string; send: string }[] {
  const e = d.event;
  switch (step) {
    case "event": return events.map((x) => ({ label: x.title, send: x.slug }));
    case "categories": return e!.criteria.length ? [{ label: "Use the event's categories", send: "Use the event's categories" }] : [];
    case "marks": return ["5", "10", "20"].map((n) => ({ label: `${n} marks`, send: n }));
    case "judges": return [...(e!.judges.length ? [{ label: "Everyone on this event", send: "Everyone on this event" }] : []), ...["3", "5"].map((n) => ({ label: `${n} judges`, send: n }))];
    case "teams": {
      const fresh = e!.teams.filter((t) => !t.hasSheets).length;
      return [{ label: "All teams", send: "All teams" }, ...(fresh && fresh < e!.teams.length ? [{ label: `Only the ${fresh} without sheets`, send: "Only teams without sheets" }] : [])];
    }
    case "date": return [{ label: e!.date, send: e!.date }];
    default: return [];
  }
}

const PLACEHOLDER: Partial<Record<Step, string>> = {
  event: "nexus-hack-winter", categories: "Innovation 10, Design 10, Presentation 20", marks: "10", judges: "5, or Asha Rao, Vikram Shah", teams: "All teams", date: "26 December 2026",
};

/**
 * A guided chat that collects what a score sheet needs. It understands typed
 * lists with plain rules, so it needs no AI key and always asks the same way.
 */
export function SheetAssistant({ events, startWith }: { events: { slug: string; title: string }[]; startWith: string | null }) {
  const [lines, setLines] = useState<Line[]>([{ from: "bot", text: ASK.event({}) }]);
  const [step, setStep] = useState<Step>("event");
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [made, setMade] = useState<Made | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const say = (...more: Line[]) => setLines((l) => [...l, ...more]);
  const bot = (t: string): Line => ({ from: "bot", text: t });

  function ask(next: Step, d: Draft, before?: string) {
    setDraft(d);
    setStep(next);
    say(bot(before ? `${before} ${ASK[next](d)}` : ASK[next](d)));
  }

  /** After the categories are settled: check they fit, then move on. */
  function withCategories(d: Draft, categories: Category[]) {
    if (categories.some((c) => c.needsMarks)) return ask("marks", { ...d, categories });
    if (!fitsOnSheet(categories)) {
      return ask("categories", { ...d, categories: undefined }, "That's too many for one page. Up to 14 categories marked out of 10 fit, or 7 with bigger marks.");
    }
    ask("judges", { ...d, categories });
  }

  async function answer(raw: string) {
    const said = raw.trim();
    if (!said || busy) return;
    say({ from: "me", text: said });
    setText("");
    const e = draft.event;
    switch (step) {
      case "event": {
        setBusy(true);
        try {
          const event = await api<SheetEvent>(`/api/score-sheets/event?code=${encodeURIComponent(said.replace(/^.*\/hackathons\//, "").replace(/[/?#].*$/, ""))}`);
          if (event.published) say(bot(`Results for ${event.title} are already published, so judging is closed. Unpublish them first, or give me another ID.`));
          else if (!event.teams.length) say(bot(`${event.title} has no teams yet, so there's nobody to put on the sheets. Add or import the teams first, then come back.`));
          else ask("categories", { event }, `Found it: ${event.title}.`);
        } catch (err) {
          say(bot((err as Error).message));
        } finally {
          setBusy(false);
        }
        return;
      }
      case "categories": {
        if (/event'?s categor|^(yes|ok|okay|same|keep|use (them|these|those))\b/i.test(said) && e!.criteria.length) {
          if (!fitsOnSheet(e!.criteria)) return say(bot("The event has too many categories for one page. Type a shorter list."));
          return ask("judges", { ...draft, categories: null });
        }
        if (e!.criteriaLocked) return say(bot("They're locked because scores are already in. Press \"Use the event's categories\" to go on."));
        const parsed = parseCategories(said);
        if (!parsed.length) return say(bot("I didn't catch any categories. Try something like \"Innovation 10, Design 10\"."));
        const bad = parsed.find((c) => c.maxScore === 0 || (c.maxScore ?? 1) > 100);
        if (bad) return say(bot(`${bad.name} has to be out of 1 to 100 marks. Type the list again.`));
        const old = (name: string) => e!.criteria.find((c) => c.name.toLowerCase() === name.toLowerCase());
        const percents = parsed.every((c) => c.weight);
        return withCategories(draft, parsed.map((c) => ({
          name: c.name,
          description: old(c.name)?.description ?? null,
          maxScore: c.maxScore ?? 0,
          // Marks add up like on paper unless every category came with a percentage.
          weight: percents ? c.weight! : (c.maxScore ?? 0),
          needsMarks: c.maxScore === null,
        })));
      }
      case "marks": {
        const n = Number(/\d+/.exec(said)?.[0]);
        if (!(n >= 1 && n <= 100)) return say(bot("Give me a number from 1 to 100."));
        return withCategories(draft, draft.categories!.map((c) => (c.needsMarks ? { ...c, maxScore: n, weight: c.weight || n, needsMarks: false } : c)));
      }
      case "judges": {
        const known = e!.judges;
        const count = /^\s*(\d{1,3})\s*(judges?)?\s*$/i.exec(said);
        let judges: { ids: string[]; names: string[] };
        if (/^(everyone|all)\b/i.test(said) && known.length) judges = { ids: known.map((j) => j.id), names: [] };
        else if (count) {
          const n = Number(count[1]);
          if (n < 1 || n > 50) return say(bot("I can do 1 to 50 judges at a time."));
          // Reuse judges already on the event, then add "Judge 3", "Judge 4"… for the rest.
          const ids = known.slice(0, n).map((j) => j.id);
          const names: string[] = [];
          for (let i = 1; ids.length + names.length < n; i++) if (!known.some((j) => j.name.toLowerCase() === `judge ${i}`)) names.push(`Judge ${i}`);
          judges = { ids, names };
        } else {
          const typed = [...new Set(said.split(/[\n,;]+|\s+and\s+/i).map((s) => s.trim()).filter((s) => s.length > 1))];
          if (!typed.length) return say(bot("Type a number like 5, or the judges' names separated by commas."));
          if (typed.length > 50 || typed.some((s) => s.length > 60)) return say(bot("Up to 50 names, each under 60 letters, separated by commas."));
          judges = { ids: [], names: typed };
        }
        return ask("teams", { ...draft, judges });
      }
      case "teams": {
        if (/^all\b/i.test(said)) return ask("date", { ...draft, teamIds: null });
        if (/without sheets/i.test(said)) return ask("date", { ...draft, teamIds: e!.teams.filter((t) => !t.hasSheets).map((t) => t.id) });
        const typed = said.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
        const found = typed.map((s) => e!.teams.find((t) => t.name.toLowerCase() === s.toLowerCase()));
        const missing = typed.filter((_, i) => !found[i]);
        if (missing.length || !found.length) return say(bot(`I can't find ${list(missing)} on this event. Check the spelling, or press "All teams".`));
        return ask("date", { ...draft, teamIds: [...new Set(found.map((t) => t!.id))] });
      }
      case "date":
        if (said.length > 40) return say(bot("Keep the date under 40 letters, like \"26 December 2026\"."));
        return ask("review", { ...draft, date: said });
    }
  }

  async function create() {
    setBusy(true);
    try {
      const d = draft;
      const res = await api<Made>(`/api/hackathons/${d.event!.id}/score-sheets`, {
        body: {
          criteria: d.categories?.map(({ name, description, weight, maxScore }) => ({ name, description, weight, maxScore })) ?? null,
          judgeIds: d.judges!.ids, newJudges: d.judges!.names, teamIds: d.teamIds, dateText: d.date,
        },
      });
      setMade(res);
      setStep("done");
      say(bot(`Done! I made ${plural(res.sheets, "sheet")}: ${plural(res.teams, "team")} for ${plural(res.judges, "judge")}. ${ASK.done(d)}`));
    } catch (err) {
      say(bot((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    setMade(null);
    setText("");
    setLines([bot(ASK.event({}))]);
    setDraft({});
    setStep("event");
  }

  useEffect(() => {
    if (started.current || !startWith) return;
    started.current = true;
    void answer(startWith);
    // Runs once, with the event the admin came from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [lines, busy]);

  const chips = busy ? [] : chipsFor(step, draft, events);
  const typing = step !== "review" && step !== "done";
  return (
    <div className="flex h-[min(640px,75dvh)] flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5" aria-live="polite" data-testid="sheet-chat">
        {lines.map((l, i) =>
          l.from === "me" ? (
            <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg rounded-br-sm border border-frame/40 bg-brand-pastel px-3 py-2 text-sm text-ink">{l.text}</p>
          ) : (
            <div key={i} className="flex items-end gap-2">
              <Mascot mood="work" interactive={false} className="size-9 shrink-0" />
              <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-lg rounded-bl-sm bg-sunken px-3 py-2 text-sm text-ink-2">{l.text}</p>
            </div>
          ),
        )}
        {busy && <p className="pl-11 text-[13px] text-muted">One moment…</p>}
        {step === "review" && <Review draft={draft} />}
        <div ref={end} />
      </div>

      <div className="border-t-[1.5px] border-frame/25 p-3 sm:p-4">
        {chips.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {chips.map((c) => (
              <button key={c.label} type="button" onClick={() => answer(c.send)} className="rounded-full border-[1.5px] border-line-strong bg-surface px-3 py-1 text-[13px] text-ink-2 transition-colors hover:border-frame/60 hover:bg-sunken">{c.label}</button>
            ))}
          </div>
        )}
        {typing && (
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void answer(text); }}>
            <Textarea
              value={text} rows={1} maxLength={2000} disabled={busy} aria-label="Your answer" placeholder={PLACEHOLDER[step]}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void answer(text); } }}
              className="field-sizing-content max-h-40 min-h-9"
            />
            <Button type="submit" size="icon" aria-label="Send" disabled={busy || !text.trim()}><ArrowUp /></Button>
          </form>
        )}
        {step === "review" && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="brand" loading={busy} onClick={create}>Make the sheets</Button>
            <Button variant="outline" disabled={busy} onClick={() => ask("categories", { event: draft.event })}>Change answers</Button>
            <Button variant="ghost" disabled={busy} onClick={restart}><RotateCcw /> Start over</Button>
          </div>
        )}
        {step === "done" && made && (
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="brand"><a href={`/api/hackathons/${draft.event!.id}/score-sheets/${made.batchId}`} target="_blank" rel="noreferrer"><Download /> Open the PDF</a></Button>
            <Button asChild variant="outline"><Link href={`/admin/hackathons/${draft.event!.id}/judging/paper`}><ScanLine /> Upload filled sheets</Link></Button>
            <Button variant="ghost" onClick={restart}><RotateCcw /> Make more</Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Review({ draft }: { draft: Draft }) {
  const e = draft.event!;
  const cats = draft.categories ?? e.criteria;
  const judges = [...e.judges.filter((j) => draft.judges!.ids.includes(j.id)).map((j) => j.name), ...draft.judges!.names];
  const teams = draft.teamIds ? e.teams.filter((t) => draft.teamIds!.includes(t.id)) : e.teams;
  const weight = cats.reduce((s, c) => s + c.weight, 0);
  /** Printed sheets are matched by category name and marks. */
  const printed = (list: SheetCriterion[]) => list.map((c) => `${c.name.toLowerCase()}:${c.maxScore}`).sort().join("|");
  const breaksPrinted = !!draft.categories && e.teams.some((t) => t.hasSheets) && printed(cats) !== printed(e.criteria);
  const rows: [string, React.ReactNode][] = [
    ["Hackathon", e.title],
    ["Date", draft.date],
    ["Judges", `${judges.length}: ${list(judges)}`],
    ["Teams", `${teams.length}: ${list(teams.map((t) => t.name))}`],
    ["Categories", (
      <ul key="c" className="space-y-0.5">
        {cats.map((c) => <li key={c.name}>{c.name} <span className="text-muted">out of {c.maxScore}, counts {Math.round((c.weight / weight) * 100)}%</span></li>)}
      </ul>
    )],
    ["Pages", String(judges.length * teams.length)],
  ];
  return (
    <div className={cn("ml-11 rounded-lg border-[1.5px] border-frame/60 bg-surface p-4 text-sm")}>
      <dl className="grid grid-cols-[92px_1fr] gap-x-3 gap-y-2">
        {rows.map(([k, v]) => [<dt key={k} className="text-muted">{k}</dt>, <dd key={`${k}v`} className="min-w-0 break-words text-ink">{v}</dd>])}
      </dl>
      {breaksPrinted && <p className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">Sheets already printed for this event have other categories. They can&apos;t be read after this. To keep them, press Change answers, then &quot;Use the event&apos;s categories&quot;.</p>}
      {draft.categories && <p className="mt-3 rounded-md bg-butter px-3 py-2 text-[13px] text-ink">These become the event&apos;s judging categories, for digital judges too.</p>}
    </div>
  );
}
