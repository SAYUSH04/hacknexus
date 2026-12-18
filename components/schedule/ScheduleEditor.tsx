"use client";

import { useState } from "react";
import { CalendarPlus, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { api, localToIso } from "@/lib/client";
import { humanize } from "@/lib/utils";
import { ScheduleTimeline, type ScheduleEntry } from "./ScheduleTimeline";

const KINDS = ["CEREMONY", "WORKSHOP", "MEAL", "MENTORING", "DEADLINE", "JUDGING", "SOCIAL", "OTHER"];

type Draft = Omit<ScheduleEntry, "id"> & { startsAt: string; endsAt: string | null };

export function ScheduleEditor({ hackathonId, items, aiEnabled }: { hackathonId: string; items: ScheduleEntry[]; aiEnabled: boolean }) {
  const { run, busy } = useAction();
  return (
    <div className="space-y-6">
      {items.length ? (
        <ScheduleTimeline
          items={items}
          actions={(i) => (
            <Button size="icon-sm" variant="ghost" aria-label={`Delete ${i.title}`} disabled={busy}
              onClick={() => confirm(`Delete "${i.title}"?`) && run(`/api/hackathons/${hackathonId}/schedule/${i.id}`, { method: "DELETE", success: "Removed" })}>
              <Trash2 />
            </Button>
          )}
        />
      ) : (
        <p className="rounded-md border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted">No schedule yet. Add items below, or let the assistant draft one.</p>
      )}

      <form
        className="grid gap-3 rounded-lg border border-line p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const ok = await run(`/api/hackathons/${hackathonId}/schedule`, {
            body: {
              title: f.get("title"), kind: f.get("kind"), location: f.get("location"), description: f.get("description"),
              startsAt: localToIso(String(f.get("startsAt"))), endsAt: f.get("endsAt") ? localToIso(String(f.get("endsAt"))) : null,
            },
            success: "Added to schedule",
          });
          if (ok) form.reset();
        }}
      >
        <p className="text-sm font-medium">Add an item</p>
        <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
          <Input name="title" required minLength={2} maxLength={120} placeholder="Workshop: intro to vector search" aria-label="Title" />
          <Select name="kind" defaultValue="OTHER" aria-label="Kind">{KINDS.map((k) => <option key={k} value={k}>{humanize(k)}</option>)}</Select>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Starts" htmlFor="sStart"><Input id="sStart" name="startsAt" type="datetime-local" required /></Field>
          <Field label="Ends (optional)" htmlFor="sEnd"><Input id="sEnd" name="endsAt" type="datetime-local" /></Field>
          <Field label="Where" htmlFor="sLoc"><Input id="sLoc" name="location" maxLength={120} placeholder="Main hall" /></Field>
        </div>
        <Input name="description" maxLength={1000} placeholder="Short note (optional)" aria-label="Description" />
        <div><Button type="submit" variant="outline" loading={busy}><CalendarPlus /> Add</Button></div>
      </form>

      <ScheduleDrafter hackathonId={hackathonId} aiEnabled={aiEnabled} hasItems={items.length > 0} />
    </div>
  );
}

function ScheduleDrafter({ hackathonId, aiEnabled, hasItems }: { hackathonId: string; aiEnabled: boolean; hasItems: boolean }) {
  const { run, busy } = useAction();
  const [drafting, setDrafting] = useState(false);
  const [draft, setDraft] = useState<{ items: Draft[]; source: "ai" | "template" } | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [replace, setReplace] = useState(false);

  async function makeDraft(useAi: boolean, notes: string) {
    setDrafting(true);
    try {
      const res = await api<{ items: Draft[]; source: "ai" | "template" }>(`/api/hackathons/${hackathonId}/schedule/draft`, { body: { useAi, notes } });
      setDraft(res);
      setPicked(new Set(res.items.map((_, i) => i)));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDrafting(false);
    }
  }

  return (
    <div className="rounded-lg border border-line bg-sunken/40 p-4">
      <p className="flex items-center gap-2 text-sm font-medium"><Wand2 className="size-4 text-brand" /> Schedule assistant</p>
      <p className="mt-1 text-[13px] text-muted">
        {aiEnabled
          ? "Describe what you want and Claude drafts an agenda inside your event dates. You review every item before anything is saved."
          : "Builds a starting agenda from your event dates: ceremonies, meals, mentor hours, deadline and judging. Add an Anthropic API key to get tailored drafts."}
      </p>
      <form
        className="mt-3 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          makeDraft(aiEnabled, String(f.get("notes") ?? ""));
        }}
      >
        {aiEnabled && <Textarea name="notes" rows={2} maxLength={1500} placeholder="e.g. Times are IST. Lunch at 1 pm each day, two workshops on day one, a midnight snack, quiet hours 2–6 am." aria-label="Notes for the assistant" />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="brand" loading={drafting}><Wand2 /> {aiEnabled ? "Draft with AI" : "Draft from event dates"}</Button>
          {aiEnabled && <Button type="button" variant="ghost" disabled={drafting} onClick={() => makeDraft(false, "")}>Use the basic template</Button>}
        </div>
      </form>

      {draft && (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-muted">{draft.source === "ai" ? "Drafted by Claude." : "Drafted from your event dates."} Untick anything you don&apos;t want.</p>
          <ul className="divide-y divide-line rounded-md border border-line bg-surface">
            {draft.items.map((i, idx) => (
              <li key={idx} className="flex items-start gap-3 px-3 py-2 text-sm">
                <input type="checkbox" className="mt-1 size-4 accent-brand" aria-label={`Include ${i.title}`} checked={picked.has(idx)}
                  onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(idx); else n.delete(idx); return n; })} />
                <div className="min-w-0 flex-1">
                  <p><span className="tabular text-muted" suppressHydrationWarning>{new Date(i.startsAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</span> · <span className="font-medium">{i.title}</span> <span className="text-xs text-muted">({humanize(i.kind)})</span></p>
                  {i.description && <p className="text-[13px] text-muted">{i.description}</p>}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-4">
            <Button variant="brand" loading={busy} disabled={picked.size === 0}
              onClick={async () => {
                const items = draft.items.filter((_, i) => picked.has(i));
                const ok = await run(`/api/hackathons/${hackathonId}/schedule/bulk`, { body: { items, replace }, success: `Saved ${items.length} items` });
                if (ok) setDraft(null);
              }}>
              Save {picked.size} item{picked.size === 1 ? "" : "s"}
            </Button>
            {hasItems && <Checkbox checked={replace} onChange={(e) => setReplace(e.target.checked)} label="Replace the current schedule" />}
            <Button variant="ghost" onClick={() => setDraft(null)}>Discard</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function FaqEditor({ hackathonId, faqs }: { hackathonId: string; faqs: { id: string; question: string; answer: string }[] }) {
  const { run, busy } = useAction();
  return (
    <div className="space-y-4">
      {faqs.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line">
          {faqs.map((f) => (
            <li key={f.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium">{f.question}</p>
                <p className="prose-plain mt-0.5 text-[13px] text-muted">{f.answer}</p>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label="Delete question" disabled={busy}
                onClick={() => confirm("Delete this question?") && run(`/api/hackathons/${hackathonId}/faq/${f.id}`, { method: "DELETE", success: "Removed" })}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const ok = await run(`/api/hackathons/${hackathonId}/faq`, { body: { question: f.get("question"), answer: f.get("answer") }, success: "Question added" });
          if (ok) form.reset();
        }}
      >
        <Input name="question" required minLength={5} maxLength={300} placeholder="Can we use code we wrote before the event?" aria-label="Question" />
        <Textarea name="answer" required rows={2} maxLength={3000} placeholder="The official answer" aria-label="Answer" />
        <div><Button type="submit" variant="outline" loading={busy}>Add question</Button></div>
      </form>
    </div>
  );
}
