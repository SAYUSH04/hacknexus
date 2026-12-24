"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Download, FileUp, Pencil, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Progress } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { BOX, PAGE, type SheetCriterion } from "@/lib/score-sheets/layout";
import type { RowIssue, RowReading } from "@/lib/score-sheets/reader";
import type { SheetBatchView, SheetView } from "@/services/score-sheets";

type Known = SheetView & { criteria: SheetCriterion[]; outdated: boolean };
type Item = {
  key: number;
  file: string;
  sheetId: string | null;
  image: string | null;
  /** Only a new picture is sent with the marks. */
  isNew: boolean;
  straight: boolean;
  rows: RowReading[] | null;
  marks: string[];
  comments: string;
  note: string | null;
};

const WHY: Record<RowIssue, string> = {
  blank: "No box marked",
  several: "More than one box marked",
  faint: "Mark too faint to be sure",
  over: "Higher than the maximum",
};

const markOk = (m: string | undefined, max: number) => m !== undefined && m.trim() !== "" && Number(m) >= 0 && Number(m) <= max;
const complete = (it: Item, s?: Known) => !!s && s.criteria.every((c, i) => markOk(it.marks[i], c.maxScore));
/** Every row was read without doubt, and nothing was saved for this sheet before. */
const clear = (it: Item, s?: Known) => complete(it, s) && !!it.rows?.every((r) => r.issue === null) && !s!.confirmed && !s!.covered && !s!.judgeLeft && !s!.outdated;

let nextKey = 1;

export function PaperMarks({ hackathonId, batches, published }: { hackathonId: string; batches: SheetBatchView[]; published: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [over, setOver] = useState(false);

  const sheets = useMemo(() => new Map(batches.flatMap((b) => b.sheets.map((s): [string, Known] => [s.id, { ...s, criteria: b.criteria, outdated: b.outdated }]))), [batches]);
  const byCode = useMemo(() => new Map([...sheets.values()].map((s) => [s.code, s])), [sheets]);
  const item = items.find((i) => i.key === current) ?? items[0];
  const clearItems = items.filter((i) => clear(i, sheets.get(i.sheetId ?? "")));

  const patch = (key: number, change: Partial<Item>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...change } : i)));

  async function read(files: File[]) {
    if (!files.length || reading !== null) return;
    setReading("Opening files…");
    const readable = (rows: RowReading[] | null) => rows?.filter((r) => r.issue === null).length ?? 0;
    const listed = new Map(items.flatMap((i): [string, { key: number; good: number }][] => (i.sheetId ? [[i.sheetId, { key: i.key, good: readable(i.rows) }]] : [])));
    let pages = 0, repeats = 0;
    try {
      const { pagesOf, scanPage } = await import("@/lib/score-sheets/scan");
      for await (const page of pagesOf(files)) {
        setReading(`Reading page ${++pages}…`);
        // Let the browser paint the progress line between pages.
        await new Promise((r) => setTimeout(r, 0));
        const base = { key: nextKey++, file: page.name, isNew: true, comments: "" };
        if ("error" in page) {
          toast.error(`${page.name}: ${page.error}`);
          continue;
        }
        const scan = scanPage(page.name, page.canvas, (code) => byCode.get(code)?.criteria ?? null);
        page.canvas.width = 0; // frees the memory right away, which matters on phones
        const sheet = scan.code ? byCode.get(scan.code) : undefined;
        // The same sheet again: a retaken photo replaces one that was harder to read, anything else is skipped.
        const old = sheet && listed.get(sheet.id);
        const good = readable(scan.rows);
        if (old && good <= old.good) { repeats++; continue; }
        const key = old?.key ?? base.key;
        if (sheet) listed.set(sheet.id, { key, good });
        const note = !scan.code
          ? "The code on this page couldn't be read. Pick the sheet below using the letters under its QR code, or retake the photo with the whole page in view."
          : !sheet
            ? `Sheet ${scan.code} isn't from this event.`
            : !scan.rows
              ? "The boxes couldn't be read. All four corner squares need to be in the picture, in focus. Type the marks from the picture, or retake it."
              : null;
        setItems((all) => {
          const before = all.find((i) => i.key === key);
          const item: Item = {
            ...base, key, note, sheetId: sheet?.id ?? null, image: scan.image, straight: scan.straight, rows: scan.rows, comments: before?.comments ?? "",
            // Anything typed for the old photo stays where the new one can't be read either.
            marks: scan.rows?.map((r, n) => (r.value === null ? (before?.marks[n] ?? "") : String(r.value))) ?? [],
          };
          return before ? all.map((i) => (i === before ? item : i)) : [...all, item];
        });
      }
      if (repeats) toast.info(`${repeats} page${repeats === 1 ? " was" : "s were"} already in the list, so I skipped ${repeats === 1 ? "it" : "them"}.`);
    } catch (e) {
      console.error(e);
      toast.error("Something went wrong while reading. Try the files again.");
    } finally {
      setReading(null);
    }
  }

  function edit(s: Known) {
    const open = items.find((i) => i.sheetId === s.id);
    if (open) setCurrent(open.key);
    else {
      const key = nextKey++;
      setItems((all) => [{ key, file: "Typed in", sheetId: s.id, image: s.imageUrl, isNew: false, straight: true, rows: null, marks: s.marks?.map(String) ?? [], comments: s.comments ?? "", note: null }, ...all]);
      setCurrent(key);
    }
    requestAnimationFrame(() => editor.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function save(list: Item[]) {
    setSaving(true);
    let saved = 0;
    for (const it of list) {
      const s = sheets.get(it.sheetId!)!;
      try {
        await api(`/api/hackathons/${hackathonId}/score-sheets/marks/${s.id}`, {
          method: "PUT",
          body: { marks: s.criteria.map((_, i) => Number(it.marks[i])), comments: it.comments, image: it.isNew ? it.image : null },
        });
        saved++;
        setItems((all) => {
          const at = all.findIndex((i) => i.key === it.key);
          setCurrent((c) => (c === it.key || c === null ? ((all[at + 1] ?? all[at - 1])?.key ?? null) : c));
          return all.filter((i) => i.key !== it.key);
        });
      } catch (e) {
        patch(it.key, { note: (e as Error).message });
        toast.error((e as Error).message);
        // A lost connection fails for every sheet; the rest stay in the list to try again.
        if (!(e as { status?: number }).status) break;
      }
    }
    if (saved) toast.success(saved === 1 ? "Marks saved" : `Marks saved from ${saved} sheets`);
    setSaving(false);
    router.refresh();
  }

  return (
    <>
      {published ? (
        <p className="rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">Results are published, so marks are locked. Unpublish them on the judging page to add or correct sheets.</p>
      ) : (
        <Card>
          <CardHeader><div><CardTitle>Upload filled sheets</CardTitle><CardDescription>Photos or a scanned PDF, as many pages as you like. The marks are read on this device, and nothing counts until you save it.</CardDescription></div></CardHeader>
          <CardContent>
            <input ref={input} type="file" multiple accept="image/*,application/pdf" className="hidden" data-testid="sheet-files" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void read(f); }} />
            <button
              type="button" disabled={reading !== null} onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); void read([...e.dataTransfer.files]); }}
              className={cn("flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors", over ? "border-brand bg-brand-soft" : "border-line-strong bg-sunken/50 hover:border-frame/60 hover:bg-sunken")}
            >
              <FileUp className="size-7 text-brand" />
              <span className="text-sm font-semibold text-ink" aria-live="polite">{reading ?? "Choose files or drop them here"}</span>
              <span className="text-[13px] text-muted">For photos: page flat, good light, all four corner squares showing.</span>
            </button>
          </CardContent>
        </Card>
      )}

      {items.length > 0 && item && !published && (
        <div ref={editor} className="scroll-mt-20">
          <Card>
            <CardHeader className="flex-wrap">
              <div><CardTitle>Check the marks</CardTitle><CardDescription>{items.length} sheet{items.length === 1 ? "" : "s"} waiting. Compare with the picture, fix what&apos;s wrong, then save.</CardDescription></div>
              {clearItems.length > 1 && (
                <Button variant="outline" loading={saving} disabled={reading !== null} onClick={() => confirm(`Save the marks from ${clearItems.length} sheets? Every row on them was read clearly. You can still correct them until results are published.`) && save(clearItems)}>
                  <Check /> Save {clearItems.length} clear sheets
                </Button>
              )}
            </CardHeader>
            <CardContent className="grid gap-5 lg:grid-cols-[210px_minmax(0,1fr)]">
              <ul className="flex max-h-[720px] gap-2 overflow-auto lg:flex-col" data-testid="sheet-queue">
                {items.map((i) => {
                  const s = sheets.get(i.sheetId ?? "");
                  const good = clear(i, s);
                  return (
                    <li key={i.key} className="shrink-0">
                      <button type="button" onClick={() => setCurrent(i.key)} aria-current={i.key === item.key} className={cn("w-44 rounded-md border-[1.5px] px-3 py-2 text-left text-[13px] lg:w-full", i.key === item.key ? "border-frame bg-brand-soft" : "border-line hover:border-line-strong")}>
                        <span className="block truncate font-medium text-ink">{s?.team ?? i.file}</span>
                        <span className="flex items-center justify-between gap-2 text-xs text-muted"><span className="truncate">{s?.judge ?? "Unknown sheet"}</span><Badge tone={good ? "success" : "warning"}>{good ? "Clear" : "Check"}</Badge></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <Editor
                key={item.key} item={item} sheet={sheets.get(item.sheetId ?? "")} all={sheets} saving={saving}
                onChange={(c) => patch(item.key, c)} onSave={() => save([item])}
                onDiscard={() => { setItems((all) => all.filter((i) => i.key !== item.key)); setCurrent(null); }}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {batches.map((b) => <Batch key={b.id} hackathonId={hackathonId} batch={b} published={published} onEdit={(s) => edit(sheets.get(s.id)!)} />)}
    </>
  );
}

function Editor({ item, sheet, all, saving, onChange, onSave, onDiscard }: { item: Item; sheet?: Known; all: Map<string, Known>; saving: boolean; onChange: (c: Partial<Item>) => void; onSave: () => void; onDiscard: () => void }) {
  const total = sheet?.criteria.reduce((sum, _, i) => sum + (Number(item.marks[i]) || 0), 0) ?? 0;
  const max = sheet?.criteria.reduce((sum, c) => sum + c.maxScore, 0) ?? 0;
  const blocked = sheet?.outdated ? "This sheet was printed with different categories than the event has now, so its marks can't be used." : null;
  return (
    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        {item.image ? (
          <div className="relative overflow-hidden rounded-md border-[1.5px] border-line-strong bg-white">
            {/* A data URL or an admin-only file: nothing for the image optimiser to do. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.image} alt={`Score sheet${sheet ? ` of ${sheet.judge} for ${sheet.team}` : ""}`} className="block w-full" />
            {item.straight && item.rows?.flatMap((r) => r.marked).map((p, i) => (
              <span key={i} aria-hidden className="absolute rounded-[3px] ring-2 ring-[#2f9e5b]" style={{ left: `${((p.x - BOX / 2 - 1) / PAGE.width) * 100}%`, top: `${((p.y - BOX / 2 - 1) / PAGE.height) * 100}%`, width: `${((BOX + 2) / PAGE.width) * 100}%`, height: `${((BOX + 2) / PAGE.height) * 100}%` }} />
            ))}
          </div>
        ) : (
          <p className="rounded-md border border-dashed border-line-strong px-4 py-10 text-center text-[13px] text-muted">No picture for this sheet. Type the marks from the paper.</p>
        )}
      </div>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (complete(item, sheet) && !blocked) onSave(); }}>
        {item.note && <p role="alert" className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">{item.note}</p>}
        {blocked && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">{blocked}</p>}
        {sheet ? (
          <>
            <div>
              <p className="text-lg font-bold text-ink">{sheet.team}</p>
              <p className="text-[13px] text-muted">{sheet.judge} · sheet <span className="font-mono">{sheet.code}</span></p>
            </div>
            {sheet.confirmed && <p className="rounded-md bg-butter px-3 py-2 text-[13px] text-ink">Marks from this sheet are already saved. Saving again replaces them.</p>}
            {sheet.covered && <p className="rounded-md bg-butter px-3 py-2 text-[13px] text-ink">{sheet.judge}&apos;s marks for {sheet.team} are already in, {sheet.covered === "online" ? "sent online" : "from another sheet"}.</p>}
            {sheet.judgeLeft && <p className="rounded-md bg-butter px-3 py-2 text-[13px] text-ink">{sheet.judge} was taken off this event. Saving still counts these marks.</p>}
            {!sheet.submittedOnline && !sheet.confirmed && <p className="rounded-md bg-sunken px-3 py-2 text-[13px] text-ink-2">This team hasn&apos;t submitted a project online. Saving adds it to the ranking.</p>}
            <div className="space-y-2.5">
              {sheet.criteria.map((c, i) => {
                const issue = item.rows?.[i]?.issue;
                const ok = markOk(item.marks[i], c.maxScore);
                return (
                  <div key={c.name}>
                    <div className="flex items-center justify-between gap-3">
                      <label htmlFor={`m-${item.key}-${i}`} className="min-w-0 text-sm text-ink">{c.name}</label>
                      <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted">
                        <Input id={`m-${item.key}-${i}`} type="number" inputMode="decimal" min={0} max={c.maxScore} step="any" value={item.marks[i] ?? ""} aria-invalid={!ok}
                          onChange={(e) => onChange({ marks: sheet.criteria.map((_, k) => (k === i ? e.target.value : (item.marks[k] ?? ""))) })} className="w-20 text-right tabular" />
                        <span className="w-9">/ {c.maxScore}</span>
                      </span>
                    </div>
                    {issue && <p className={cn("mt-0.5 text-xs", ok ? "text-muted" : "text-danger")}>{WHY[issue]}{ok ? "" : ". Type the mark."}</p>}
                  </div>
                );
              })}
            </div>
            <p className="flex justify-between border-t border-line pt-3 text-sm font-semibold"><span>Total</span><span className="tabular" data-testid="sheet-total">{Math.round(total * 100) / 100} / {max}</span></p>
            <div>
              <label htmlFor={`c-${item.key}`} className="text-[13px] font-medium text-ink-2">Comments (optional)</label>
              <Textarea id={`c-${item.key}`} value={item.comments} maxLength={4000} onChange={(e) => onChange({ comments: e.target.value })} className="mt-1 min-h-16" placeholder="Handwriting isn't read. Type anything worth keeping." />
            </div>
          </>
        ) : (
          <div>
            <label htmlFor="pick-sheet" className="text-[13px] font-medium text-ink-2">Which sheet is this?</label>
            <Select id="pick-sheet" className="mt-1" value="" onChange={(e) => onChange({ sheetId: e.target.value, note: null, marks: [] })}>
              <option value="">Choose…</option>
              {[...all.values()].filter((s) => !s.confirmed && !s.covered && !s.outdated).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.team} · {s.judge}</option>)}
            </Select>
          </div>
        )}
        <div className="flex gap-2">
          {sheet && <Button type="submit" variant="brand" loading={saving} disabled={!complete(item, sheet) || !!blocked}><Check /> Save marks</Button>}
          <Button type="button" variant="ghost" disabled={saving} onClick={onDiscard}><X /> Discard</Button>
        </div>
      </form>
    </div>
  );
}

function Batch({ hackathonId, batch, published, onEdit }: { hackathonId: string; batch: SheetBatchView; published: boolean; onEdit: (s: SheetView) => void }) {
  const { run, busy } = useAction();
  const needed = batch.sheets.filter((s) => !s.covered && !s.judgeLeft);
  const saved = needed.filter((s) => s.confirmed).length;
  const pdf = `/api/hackathons/${hackathonId}/score-sheets/${batch.id}`;
  const judges = [...new Map(batch.sheets.map((s) => [s.judgeId, s.judge]))];
  return (
    <Card>
      <CardHeader className="flex-wrap">
        <div>
          <CardTitle>Sheets for {batch.dateText} {batch.outdated && <Badge tone="danger" className="ml-1">Old categories</Badge>}</CardTitle>
          <CardDescription>{batch.criteria.map((c) => `${c.name} (${c.maxScore})`).join(", ")} · {saved} of {needed.length} saved</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select aria-label="Download one judge's sheets" value="" className="w-44" onChange={(e) => e.target.value && window.open(`${pdf}?judge=${e.target.value}`, "_blank", "noopener")}>
            <option value="">One judge&apos;s sheets…</option>
            {judges.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <Button asChild variant="outline"><a href={pdf} target="_blank" rel="noreferrer"><Download /> All sheets</a></Button>
          {!batch.sheets.some((s) => s.confirmed) && (
            <Button variant="danger-outline" size="icon" aria-label="Delete these sheets" loading={busy} onClick={() => confirm("Delete this set of sheets? Printed copies won't be readable any more.") && run(pdf, { method: "DELETE", success: "Sheets deleted" })}><Trash2 /></Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {batch.outdated && <p className="mb-3 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">The event&apos;s categories changed after these were made, so they can&apos;t be used. Make new sheets, or change the categories back.</p>}
        <Progress value={needed.length ? (saved / needed.length) * 100 : 0} className="mb-4" />
        <div className="max-h-96 overflow-auto rounded-md border border-line">
          <Table>
            <THead><tr><TH>Team</TH><TH>Judge</TH><TH>Sheet</TH><TH>Marks</TH><TH><span className="sr-only">Actions</span></TH></tr></THead>
            <TBody>
              {batch.sheets.map((s) => (
                <TR key={s.id}>
                  <TD className="font-medium">{s.team}</TD>
                  <TD className="text-[13px]">{s.judge}</TD>
                  <TD className="font-mono text-[13px]">{s.code}</TD>
                  <TD className="text-[13px] tabular">{s.confirmed ? (s.marks?.join(" · ") ?? "Saved") : s.covered ? <span className="text-muted">{s.covered === "online" ? "Sent online" : "On another sheet"}</span> : s.judgeLeft ? <span className="text-muted">Judge removed</span> : <Badge tone="warning">Waiting</Badge>}</TD>
                  <TD>
                    {!published && !batch.outdated && !s.covered && (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => onEdit(s)}><Pencil /> {s.confirmed ? "Correct" : "Type marks"}</Button>
                        {s.confirmed && <Button variant="ghost" size="icon-sm" aria-label={`Remove marks of ${s.judge} for ${s.team}`} loading={busy} onClick={() => confirm(`Remove ${s.judge}'s marks for ${s.team} from the ranking?`) && run(`/api/hackathons/${hackathonId}/score-sheets/marks/${s.id}`, { method: "DELETE", success: "Marks removed" })}><Trash2 /></Button>}
                      </div>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
