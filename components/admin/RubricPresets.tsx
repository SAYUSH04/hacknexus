"use client";

import { useState } from "react";
import { Bookmark, Trash2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import type { Rubric } from "@/lib/rubrics";

export function RubricPresets({ hackathonId, presets, hasCriteria, locked }: { hackathonId: string; presets: Rubric[]; hasCriteria: boolean; locked: boolean }) {
  const { run, busy } = useAction();
  const [picked, setPicked] = useState(presets[0]?.id ?? "");
  const preset = presets.find((p) => p.id === picked);
  const total = preset?.criteria.reduce((s, c) => s + c.weight, 0) || 1;

  return (
    <div className="space-y-4">
      <div className="rounded-md border-[1.5px] border-frame/30 bg-lilac/40 p-3">
        <p className="mb-2 text-[13px] font-semibold text-ink">Start from a preset</p>
        <div className="flex flex-wrap gap-2">
          <Select value={picked} onChange={(e) => setPicked(e.target.value)} aria-label="Rubric preset" className="min-w-0 flex-1">
            <optgroup label="Built in">{presets.filter((p) => p.builtIn).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
            {presets.some((p) => !p.builtIn) && <optgroup label="Saved by your team">{presets.filter((p) => !p.builtIn).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
          </Select>
          <Button
            type="button"
            disabled={locked || !preset}
            loading={busy}
            onClick={() => {
              if (hasCriteria && !confirm(`Replace this event's criteria with "${preset!.name}"?`)) return;
              run(`/api/hackathons/${hackathonId}/rubric`, { method: "PUT", body: { presetId: picked }, success: `Applied "${preset!.name}"` });
            }}
          >
            <Wand2 /> Apply
          </Button>
          {preset && !preset.builtIn && (
            <Button type="button" size="icon" variant="ghost" aria-label={`Delete preset ${preset.name}`} disabled={busy} onClick={() => confirm(`Delete the saved preset "${preset.name}"? Events that used it keep their criteria.`) && run(`/api/rubric-presets/${preset.id}`, { method: "DELETE", success: "Preset deleted", onSuccess: () => setPicked(presets[0]?.id ?? "") })}>
              <Trash2 />
            </Button>
          )}
        </div>
        {preset && (
          <div className="mt-2.5">
            {preset.description && <p className="mb-1.5 text-xs text-muted">{preset.description}</p>}
            <ul className="flex flex-wrap gap-1.5">
              {preset.criteria.map((c) => (
                <li key={c.name} className="rounded border border-frame/25 bg-surface px-1.5 py-0.5 text-[12px]">{c.name} <span className="tabular text-muted">{Math.round((c.weight / total) * 100)}%</span></li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {hasCriteria && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const name = String(new FormData(form).get("name") ?? "");
            if (await run(`/api/hackathons/${hackathonId}/rubric`, { body: { name }, success: "Saved as a preset" })) form.reset();
          }}
        >
          <Input name="name" placeholder="Save these criteria as… (e.g. Spring 2027 rubric)" required minLength={3} maxLength={60} aria-label="Preset name" className="min-w-0 flex-1" />
          <Button type="submit" variant="outline" loading={busy}><Bookmark /> Save preset</Button>
        </form>
      )}
    </div>
  );
}

export function TieBreakToggle({ hackathonId, on, cascade }: { hackathonId: string; on: boolean; cascade: string[] }) {
  const { run, busy } = useAction();
  return (
    <div className="rounded-md border border-line bg-sunken/50 px-3 py-2.5">
      <Checkbox
        checked={on}
        disabled={busy}
        onChange={(e) => run(`/api/hackathons/${hackathonId}/tie-break`, { method: "PUT", body: { autoTieBreak: e.target.checked }, success: e.target.checked ? "Automatic tie-breaks on" : "Ties will share a rank" })}
        label={<span className="font-medium text-ink">Break ties automatically</span>}
      />
      <p className="mt-1 pl-6.5 text-xs text-muted">
        {on
          ? <>Equal scores are settled by the higher average on {cascade.length ? cascade.map((c, i) => <span key={c}>{i > 0 && (i === cascade.length - 1 ? ", then " : ", ")}<b className="font-medium text-ink-2">{c}</b></span>) : "each criterion, heaviest first"}, then the earlier submission.</>
          : "Projects with equal scores share a rank (1, 2, 2, 4)."}
      </p>
    </div>
  );
}
