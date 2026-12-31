"use client";

import { useState } from "react";
import { Lock, Pencil, Plus, Send, Trash2 } from "lucide-react";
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

type Track = { id: string; name: string };
type Problem = { id: string; title: string; description: string; trackId: string | null };

function ProblemFields({ tracks, problem }: { tracks: Track[]; problem?: Problem }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <Input name="title" defaultValue={problem?.title} placeholder="Problem title" required minLength={3} maxLength={120} aria-label="Problem title" />
        <Select name="trackId" defaultValue={problem?.trackId ?? ""} aria-label="Track"><option value="">Any track</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
      </div>
      <Textarea name="description" defaultValue={problem?.description} placeholder="Describe the problem, constraints and what a great solution looks like." rows={problem ? 8 : 4} required minLength={10} maxLength={4000} aria-label="Problem description" />
    </>
  );
}

const problemBody = (form: HTMLFormElement) => {
  const f = new FormData(form);
  return { title: f.get("title"), description: f.get("description"), trackId: f.get("trackId") || null };
};

export function ProblemEditor({ hackathonId, problems, drafts, tracks }: { hackathonId: string; problems: Problem[]; drafts: Problem[]; tracks: Track[] }) {
  const { run, busy } = useAction();
  const [editing, setEditing] = useState<string | null>(null);
  const [showOnScreen, setShowOnScreen] = useState(true);
  const url = `/api/hackathons/${hackathonId}/problems`;
  const trackName = (id: string | null) => tracks.find((t) => t.id === id)?.name;

  function publish(list: Problem[]) {
    const what = list.length === 1 ? `"${list[0]!.title}"` : `all ${list.length} drafts`;
    if (!confirm(`Publish ${what} now? Everyone in the event gets an alert straight away${showOnScreen ? ", and the projector shows the full text" : ""}.`)) return;
    void run(`${url}/publish`, { body: { ids: list.map((p) => p.id), showOnScreen }, success: "Published. Everyone can see it now." });
  }

  return (
    <div className="space-y-5">
      {drafts.length > 0 && (
        <section aria-label="Drafts" className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-[13px] font-semibold"><Lock className="size-3.5" /> Drafts, only organisers see these</h3>
          <ul className="divide-y divide-line rounded-md border border-dashed border-line-strong bg-sunken/40">
            {drafts.map((p) => (
              <li key={p.id} className="px-3 py-3">
                {editing === p.id ? (
                  <form className="grid gap-3" onSubmit={async (e) => {
                    e.preventDefault();
                    if (await run(`${url}/drafts/${p.id}`, { method: "PUT", body: problemBody(e.currentTarget), success: "Draft saved" })) setEditing(null);
                  }}>
                    <ProblemFields tracks={tracks} problem={p} />
                    <div className="flex gap-2"><Button type="submit" size="sm" loading={busy}>Save changes</Button><Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button></div>
                  </form>
                ) : (
                  <>
                    <p className="text-sm font-medium [overflow-wrap:anywhere]">{p.title}</p>
                    <p className="line-clamp-3 whitespace-pre-line text-xs text-muted [overflow-wrap:anywhere]">{p.description}</p>
                    {p.trackId && <p className="text-xs text-faint">{trackName(p.trackId)}</p>}
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Button size="sm" variant="brand" disabled={busy} onClick={() => publish([p])}><Send /> Publish</Button>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(p.id)}><Pencil /> Edit</Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm("Delete this draft?") && run(`${url}/drafts/${p.id}`, { method: "DELETE", success: "Draft deleted" })}><Trash2 /> Delete</Button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="size-4 accent-brand" checked={showOnScreen} onChange={(e) => setShowOnScreen(e.target.checked)} /> Show it on the projector when I publish</label>
            {drafts.length > 1 && <Button size="sm" variant="outline" disabled={busy || editing !== null} onClick={() => publish(drafts)}><Send /> Publish all {drafts.length}</Button>}
          </div>
        </section>
      )}

      <section aria-label="Published" className="space-y-2.5">
        <h3 className="text-[13px] font-semibold">Published, everyone sees these</h3>
        <ul className="divide-y divide-line rounded-md border border-line">
          {problems.length === 0 && <li className="px-3 py-4 text-sm text-muted">Nothing published yet.</li>}
          {problems.map((p, i) => (
            <li key={p.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium"><span className="mr-1.5 font-mono text-xs text-muted">PS-{String(i + 1).padStart(2, "0")}</span>{p.title}</p>
                <p className="line-clamp-2 text-xs text-muted">{p.description}</p>
                {p.trackId && <p className="text-xs text-faint">{trackName(p.trackId)}</p>}
              </div>
              <Button size="icon-sm" variant="ghost" aria-label="Delete problem" disabled={busy} onClick={() => confirm("Delete this problem statement? It disappears for everyone.") && run(`${url}/${p.id}`, { method: "DELETE", success: "Problem deleted" })}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      </section>

      <form className="grid gap-3 border-t border-line pt-4" onSubmit={async (e) => {
        e.preventDefault(); const form = e.currentTarget;
        resetOnOk(form, await run(url, { body: problemBody(form), success: "Draft saved. Only organisers can see it." }));
      }}>
        <h3 className="text-[13px] font-semibold">Write a new one</h3>
        <ProblemFields tracks={tracks} />
        <div><Button type="submit" variant="outline" loading={busy}><Plus /> Save draft</Button></div>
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
