"use client";

import { Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";

function resetOnOk(form: HTMLFormElement, ok: unknown) {
  if (ok) form.reset();
}

export function TrackEditor({ hackathonId, tracks }: { hackathonId: string; tracks: { id: string; name: string; description: string | null }[] }) {
  const { run, busy } = useAction();
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line rounded-md border border-line">
        {tracks.length === 0 && <li className="px-3 py-4 text-sm text-muted">No tracks. Projects compete in one open category.</li>}
        {tracks.map((t) => (
          <li key={t.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
            <div><p className="text-sm font-medium">{t.name}</p>{t.description && <p className="text-xs text-muted">{t.description}</p>}</div>
            <Button size="icon-sm" variant="ghost" aria-label={`Delete ${t.name}`} disabled={busy} onClick={() => confirm(`Delete track "${t.name}"?`) && run(`/api/hackathons/${hackathonId}/tracks/${t.id}`, { method: "DELETE", success: "Track deleted" })}><Trash2 /></Button>
          </li>
        ))}
      </ul>
      <form className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]" onSubmit={async (e) => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        resetOnOk(form, await run(`/api/hackathons/${hackathonId}/tracks`, { body: { name: f.get("name"), description: f.get("description") }, success: "Track added" }));
      }}>
        <Input name="name" placeholder="Track name" required minLength={2} maxLength={60} aria-label="Track name" />
        <Input name="description" placeholder="Short description (optional)" maxLength={500} aria-label="Track description" />
        <Button type="submit" variant="outline" loading={busy}><Plus /> Add</Button>
      </form>
    </div>
  );
}

export function ProblemEditor({ hackathonId, problems, tracks }: { hackathonId: string; problems: { id: string; title: string; description: string; trackId: string | null }[]; tracks: { id: string; name: string }[] }) {
  const { run, busy } = useAction();
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line rounded-md border border-line">
        {problems.length === 0 && <li className="px-3 py-4 text-sm text-muted">No problem statements. Teams can build anything.</li>}
        {problems.map((p, i) => (
          <li key={p.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-medium"><span className="mr-1.5 font-mono text-xs text-muted">PS-{String(i + 1).padStart(2, "0")}</span>{p.title}</p>
              <p className="line-clamp-2 text-xs text-muted">{p.description}</p>
              {p.trackId && <p className="text-xs text-faint">{tracks.find((t) => t.id === p.trackId)?.name}</p>}
            </div>
            <Button size="icon-sm" variant="ghost" aria-label="Delete problem" disabled={busy} onClick={() => confirm("Delete this problem statement?") && run(`/api/hackathons/${hackathonId}/problems/${p.id}`, { method: "DELETE", success: "Problem deleted" })}><Trash2 /></Button>
          </li>
        ))}
      </ul>
      <form className="grid gap-3" onSubmit={async (e) => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        resetOnOk(form, await run(`/api/hackathons/${hackathonId}/problems`, { body: { title: f.get("title"), description: f.get("description"), trackId: f.get("trackId") || null }, success: "Problem statement added" }));
      }}>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Input name="title" placeholder="Problem title" required minLength={3} maxLength={120} aria-label="Problem title" />
          <Select name="trackId" defaultValue="" aria-label="Track"><option value="">Any track</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        </div>
        <Textarea name="description" placeholder="Describe the problem, constraints and what a great solution looks like." rows={3} required minLength={10} aria-label="Problem description" />
        <div><Button type="submit" variant="outline" loading={busy}><Plus /> Add problem statement</Button></div>
      </form>
    </div>
  );
}

type Criterion = { id: string; name: string; description: string | null; weight: number; maxScore: number };

export function CriteriaEditor({ hackathonId, criteria, locked }: { hackathonId: string; criteria: Criterion[]; locked: boolean }) {
  const { run, busy } = useAction();
  const total = criteria.reduce((s, c) => s + c.weight, 0) || 1;
  return (
    <div className="space-y-4">
      {locked && <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">Judges have submitted scores, so criteria are locked to keep results consistent.</p>}
      <div className="overflow-hidden rounded-md border border-line">
        <div className="grid grid-cols-[1fr_72px_72px_52px_36px] gap-2 border-b border-line bg-sunken/60 px-3 py-2 text-xs font-medium text-muted">
          <span>Criterion</span><span>Weight</span><span>Max score</span><span className="text-right">Share</span><span />
        </div>
        {criteria.map((c) => (
          <form key={c.id} className="grid grid-cols-[1fr_72px_72px_52px_36px] items-center gap-2 border-b border-line px-3 py-2 last:border-0" onSubmit={(e) => {
            e.preventDefault(); const f = new FormData(e.currentTarget);
            run(`/api/hackathons/${hackathonId}/criteria/${c.id}`, { method: "PATCH", body: { name: f.get("name"), description: c.description, weight: f.get("weight"), maxScore: f.get("maxScore") }, success: "Criterion updated" });
          }}>
            <Input name="name" defaultValue={c.name} disabled={locked} aria-label="Criterion name" />
            <Input name="weight" type="number" step="0.1" min="0.1" defaultValue={c.weight} disabled={locked} aria-label="Weight" />
            <Input name="maxScore" type="number" min="1" max="100" defaultValue={c.maxScore} disabled={locked} aria-label="Max score" />
            <span className="text-right text-sm tabular text-muted">{Math.round((c.weight / total) * 100)}%</span>
            <div className="flex">
              {!locked && <Button type="submit" className="sr-only">Save</Button>}
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${c.name}`} disabled={busy || locked} onClick={() => confirm(`Delete "${c.name}"?`) && run(`/api/hackathons/${hackathonId}/criteria/${c.id}`, { method: "DELETE", success: "Criterion deleted" })}><Trash2 /></Button>
            </div>
          </form>
        ))}
      </div>
      <p className="text-xs text-muted">Edit a value and press Enter to save. Weights are relative, so 25/25/20/15/15 and 5/5/4/3/3 give the same result.</p>
      {!locked && (
        <form className="grid gap-2 sm:grid-cols-[1fr_90px_90px_auto]" onSubmit={async (e) => {
          e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
          resetOnOk(form, await run(`/api/hackathons/${hackathonId}/criteria`, { body: { name: f.get("name"), weight: f.get("weight"), maxScore: f.get("maxScore") }, success: "Criterion added" }));
        }}>
          <Input name="name" placeholder="New criterion" required minLength={2} aria-label="New criterion name" />
          <Field><Input name="weight" type="number" step="0.1" min="0.1" defaultValue={10} aria-label="Weight" /></Field>
          <Field><Input name="maxScore" type="number" min="1" max="100" defaultValue={10} aria-label="Max score" /></Field>
          <Button type="submit" variant="outline" loading={busy}><Plus /> Add</Button>
        </form>
      )}
    </div>
  );
}
