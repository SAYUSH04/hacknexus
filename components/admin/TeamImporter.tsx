"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, FileSpreadsheet, Link2, RefreshCw, Unlink, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { RelativeTime } from "@/components/common/date-time";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/client";
import { MAX_PEOPLE, PERSON_FIELDS, personLabel, targetLabel, type ColumnTarget } from "@/lib/team-form";
import { cn, pluralize } from "@/lib/utils";
import type { PreviewTeam } from "@/services/team-import";

type Sheet = { headers: string[]; rows: string[][]; columns: ColumnTarget[] };
type Preview = { seatsLeft: number | null; teams: PreviewTeam[] };
type Result = { teams: { id: string; name: string }[]; people: number; needNames: number; skipped: number };

const STATE = {
  ready: { tone: "success", label: "Ready" },
  done: { tone: "neutral", label: "Already in" },
  blocked: { tone: "danger", label: "Can't add" },
} as const;

export function TeamImporter({ hackathonId, savedUrl, lastImportAt }: { hackathonId: string; savedUrl: string | null; lastImportAt: string | null }) {
  const base = `/api/hackathons/${hackathonId}/team-import`;
  const { run, busy: saving } = useAction();
  const [link, setLink] = useState(savedUrl ?? "");
  const [loading, setLoading] = useState<"file" | "link" | "preview" | null>(null);
  const [source, setSource] = useState<{ name: string; sheetUrl: string | null } | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [approve, setApprove] = useState(true);
  const [result, setResult] = useState<Result | null>(null);

  async function check(next: Sheet) {
    setSheet(next);
    setLoading("preview");
    try {
      const p = await api<Preview>(`${base}/preview`, { body: next });
      setPreview(p);
      setProblem(null);
      setPick(new Set(p.teams.filter((t) => t.state === "ready" && !t.repeat).map((t) => t.row)));
    } catch (e) {
      setPreview(null);
      setProblem((e as Error).message);
    } finally {
      setLoading(null);
    }
  }

  async function read(kind: "file" | "link", body: FormData, name: string, sheetUrl: string | null) {
    setLoading(kind);
    setResult(null);
    try {
      const res = await fetch(`${base}/read`, { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "The sheet couldn't be read.");
      setSource({ name, sheetUrl });
      await check({ headers: data.headers, rows: data.rows, columns: data.columns });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(null);
    }
  }

  function readLink() {
    const body = new FormData();
    body.set("sheetUrl", link);
    void read("link", body, "the linked Google Sheet", link);
  }

  async function register() {
    const res = await run<Result>(base, { body: { plan: sheet, pick: [...pick], approve, sheetUrl: source?.sheetUrl ?? null } });
    if (!res) return;
    setResult(res);
    setSheet(null);
    setPreview(null);
  }

  const seats = preview ? preview.teams.filter((t) => pick.has(t.row)).reduce((n, t) => n + t.newSeats, 0) : 0;
  const tooMany = preview?.seatsLeft != null && seats > preview.seatsLeft;
  const counts = preview && { ready: preview.teams.filter((t) => t.state === "ready").length, done: preview.teams.filter((t) => t.state === "done").length, blocked: preview.teams.filter((t) => t.state === "blocked").length };

  return (
    <>
      {result && (
        <Card className="bg-mint" role="status">
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-bold">{pluralize(result.teams.length, "team")} registered, {pluralize(result.people, "person", "people")} in all.</p>
              <p className="mt-0.5 text-sm">
                {result.needNames > 0 && `${pluralize(result.needNames, "team")} still ${result.needNames === 1 ? "needs" : "need"} a name. `}
                Next, open Teams and press Login slips. Choose One login per team to give each lead a single slip.
              </p>
            </div>
            <Button asChild><Link href={`/admin/hackathons/${hackathonId}/teams`}><UsersRound /> Go to teams</Link></Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>Upload the sheet</CardTitle><CardDescription>In Google Sheets choose File, Download, then Microsoft Excel or CSV. The sheet stays private.</CardDescription></div></CardHeader>
          <CardContent>
            <label className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-md border-[1.5px] border-dashed border-line-strong bg-sunken px-4 py-6 text-center text-sm hover:border-frame has-focus-visible:border-brand", loading && "pointer-events-none opacity-60")}>
              <FileSpreadsheet className="size-6 text-muted" />
              <span className="font-semibold">{loading === "file" ? "Reading…" : "Choose an .xlsx or .csv file"}</span>
              <input
                type="file"
                className="sr-only"
                accept=".xlsx,.csv,.tsv"
                disabled={!!loading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  const body = new FormData();
                  body.set("file", file);
                  void read("file", body, file.name, null);
                }}
              />
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Or link the Google Sheet</CardTitle>
              <CardDescription>The link is remembered, so you can come back and add new answers. The sheet must be shared as &ldquo;Anyone with the link&rdquo;, so anyone who gets the link can read your participants&apos; details.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => { e.preventDefault(); readLink(); }} className="space-y-3">
              <Field label="Link to the answers sheet" htmlFor="ti-link" hint={lastImportAt ? <>Last import <RelativeTime value={lastImportAt} />.</> : "In your form, open Responses and choose View in Sheets to find it."}>
                <Input id="ti-link" type="url" required maxLength={500} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="outline" loading={loading === "link"} disabled={!!loading}>{savedUrl && link === savedUrl ? <><RefreshCw /> Check for new answers</> : <><Link2 /> Load sheet</>}</Button>
                {savedUrl && <Button type="button" variant="ghost" disabled={saving} onClick={async () => { if (await run(base, { method: "DELETE", success: "Link removed" })) setLink(""); }}><Unlink /> Forget link</Button>}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {sheet && (
        <Card>
          <CardHeader><div><CardTitle>What each column holds</CardTitle><CardDescription>Guessed from the headings in {source?.name}. Correct anything that&apos;s wrong.</CardDescription></div></CardHeader>
          <CardContent>
            <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
              {sheet.headers.map((head, i) => (
                <div key={i} className="grid grid-cols-[1fr_190px] items-center gap-3 border-b border-line pb-3">
                  <label htmlFor={`ti-col-${i}`} className="min-w-0">
                    <span className="line-clamp-2 text-[13px] font-semibold">{head}</span>
                    <span className="block truncate text-xs text-muted">{sheet.rows.find((r) => r[i])?.[i] ?? "No answers"}</span>
                  </label>
                  <Select id={`ti-col-${i}`} value={sheet.columns[i]} disabled={loading === "preview"} onChange={(e) => check({ ...sheet, columns: sheet.columns.map((c, j) => (j === i ? (e.target.value as ColumnTarget) : c)) })}>
                    <option value="note">{targetLabel("note")}</option>
                    <option value="skip">{targetLabel("skip")}</option>
                    <option value="team">{targetLabel("team")}</option>
                    <option value="members">{targetLabel("members")}</option>
                    {Array.from({ length: MAX_PEOPLE }, (_, p) => (
                      <optgroup key={p} label={personLabel(p)}>
                        {PERSON_FIELDS.map((f) => <option key={f} value={`p${p}.${f}`}>{targetLabel(`p${p}.${f}`)}</option>)}
                      </optgroup>
                    ))}
                  </Select>
                </div>
              ))}
            </div>
            {problem && <p role="alert" className="mt-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{problem}</p>}
          </CardContent>
        </Card>
      )}

      {sheet && preview && counts && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Teams to register</CardTitle>
              <CardDescription>
                {counts.ready} ready, {counts.done} already in, {counts.blocked} can&apos;t be added.{preview.seatsLeft != null && ` The event has ${pluralize(preview.seatsLeft, "seat")} left.`}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-h-[60vh] overflow-auto rounded-md border border-line">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 z-10 bg-sunken text-left text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2">
                      <input type="checkbox" className="size-4 accent-brand" aria-label="Pick every ready team" checked={counts.ready > 0 && pick.size === counts.ready} disabled={!counts.ready} onChange={(e) => setPick(new Set(e.target.checked ? preview.teams.filter((t) => t.state === "ready").map((t) => t.row) : []))} />
                    </th>
                    <th className="px-3 py-2">Row</th><th className="px-3 py-2">Team</th><th className="px-3 py-2">People</th><th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line align-top">
                  {preview.teams.map((t) => (
                    <tr key={t.row} className={cn(t.state !== "ready" && "text-muted")}>
                      <td className="px-3 py-2.5">
                        <input type="checkbox" className="size-4 accent-brand" aria-label={`Pick row ${t.row + 2}`} disabled={t.state !== "ready"} checked={pick.has(t.row)} onChange={(e) => setPick((s) => { const n = new Set(s); if (e.target.checked) n.add(t.row); else n.delete(t.row); return n; })} />
                      </td>
                      <td className="px-3 py-2.5 tabular">{t.row + 2}</td>
                      <td className="px-3 py-2.5 font-medium">{t.teamName ?? (t.state === "ready" ? <span className="font-normal text-muted">Name later</span> : "—")}</td>
                      <td className="px-3 py-2.5">
                        <ul className="space-y-1">
                          {t.people.map((p, i) => (
                            <li key={i}>
                              <span className="font-medium">{p.name || "No name"}</span>{i === 0 && <span className="text-xs text-muted"> (lead)</span>}
                              <span className="block text-xs text-muted">{[p.email || "no email", p.phone, p.organization, p.hasAccount && "has an account"].filter(Boolean).join(" · ")}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={STATE[t.state].tone}>{STATE[t.state].label}</Badge>
                        {t.messages.length > 0 && <ul className="mt-1.5 max-w-xs space-y-1 text-xs">{t.messages.map((m, i) => <li key={i}>{m}</li>)}</ul>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Checkbox checked={approve} onChange={(e) => setApprove(e.target.checked)} label="Approve them right away. Untick to review each person under Registrations first." />
            {tooMany && <p role="alert" className="text-sm text-danger">These teams need {seats} seats, but only {preview.seatsLeft} are left. Raise the limit in Details or untick some teams.</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={register} loading={saving} disabled={!pick.size || !!loading || tooMany}><Check /> Register {pluralize(pick.size, "team")}</Button>
              <p className="text-xs text-muted">No emails are sent, and nobody can sign in yet. You make their logins afterwards, with Login slips on the Teams page.</p>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
