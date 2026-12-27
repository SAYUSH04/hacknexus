"use client";

import { useRef, useState } from "react";
import { FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { DATA_PART, gunzipText, openBackup, type BackupData, type BackupKey, type Part } from "@/lib/backup-file";

type Summary = { counts: Record<string, number>; lastActivity: string | null; missingFiles: number };
type Opened = { data: BackupData; bytes: Part["bytes"]; uploads: Part[]; unreadable: number };

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const list = (c: Record<string, number>) => Object.entries(c).map(([k, n]) => `${n} ${k}`).join(", ");
const countsOf = ({ tables: t }: BackupData) => ({
  users: t.User?.length ?? 0, events: t.Hackathon?.length ?? 0, teams: t.Team?.length ?? 0, submissions: t.Submission?.length ?? 0, scorecards: t.Evaluation?.length ?? 0, "check-ins": t.Attendance?.length ?? 0,
});
const read = async (f: File) => new Uint8Array(await f.arrayBuffer());

async function call<T>(key: string, url: string, method = "GET", body?: BodyInit): Promise<T> {
  const res = await fetch(url, { method, body, headers: { "x-restore-key": key } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `This site answered with an error (${res.status}).`);
  return json as T;
}

export function RestoreForm() {
  const [key, setKey] = useState("");
  const [password, setPassword] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [chosen, setChosen] = useState("");
  const [now, setNow] = useState<Summary | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Summary | null>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Names hold the date and time, so the newest sorts first.
  const copies = files.filter((f) => /^hacknexus-.*\.hnx$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));

  function pick(fl: FileList | null) {
    const hnx = [...(fl ?? [])].filter((f) => f.name.endsWith(".hnx"));
    setFiles(hnx);
    const newest = hnx.filter((f) => f.name.startsWith("hacknexus-")).map((f) => f.name).sort().at(-1) ?? "";
    setChosen(newest);
    setError(newest ? null : hnx.length ? "Pick a backup whose name starts with “hacknexus-”. If you renamed it, change the name back first." : "There are no .hnx backup files there.");
  }

  async function attempt(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const check = () =>
    attempt("Opening the backup…", async () => {
      const main = copies.find((f) => f.name === chosen);
      if (!main) throw new Error("Pick your backup folder first.");
      const summary = await call<Summary>(key, "/api/restore");
      const keys = new Map<string, BackupKey>();
      const parts = await openBackup(await read(main), password, keys);
      const bytes = parts.find((p) => p.name === DATA_PART)?.bytes;
      if (!bytes) throw new Error("That file has no data in it. Pick one whose name starts with “hacknexus-”.");
      const data = JSON.parse(await gunzipText(bytes)) as BackupData;
      const uploads = parts.filter((p) => p.name !== DATA_PART);
      const have = new Set(uploads.map((p) => p.name));
      let unreadable = 0;
      for (const { id } of data.files) {
        if (have.has(id)) continue;
        const f = files.find((x) => x.name === `${id}.hnx`);
        try {
          uploads.push(...(await openBackup(await read(f!), password, keys)));
        } catch {
          unreadable++;
        }
      }
      setNow(summary);
      setOpened({ data, bytes, uploads, unreadable });
    });

  const restore = () =>
    attempt("Replacing the data…", async () => {
      const { bytes, uploads } = opened!;
      await call(key, "/api/restore", "POST", bytes);
      for (const [i, u] of uploads.entries()) {
        setBusy(`Putting back uploaded files (${i + 1} of ${uploads.length})…`);
        // The data is already in; a file that fails is counted as missing below.
        await call(key, `/api/restore/files/${u.name}`, "PUT", u.bytes).catch(() => {});
      }
      setDone(await call<Summary>(key, "/api/restore"));
    });

  const alert = error && <p role="alert" className="mt-4 rounded-md border-[1.5px] border-danger/50 bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>;

  if (done) {
    return (
      <div className="mt-5 text-sm" role="status">
        <p className="text-lg font-bold text-ink">The backup is loaded</p>
        <p className="mt-1 text-muted">This site now has {list(done.counts)}. Everyone signs in with their usual password.</p>
        {done.missingFiles > 0 && <p className="mt-2 font-medium text-danger">{done.missingFiles} uploaded file{done.missingFiles === 1 ? " is" : "s are"} missing. Teams can upload them again.</p>}
        <Button asChild variant="brand" className="mt-4"><a href="/login">Sign in and check</a></Button>
      </div>
    );
  }

  if (opened && now) {
    const empty = now.counts.users === 0;
    return (
      <form className="mt-5 grid gap-4 text-sm" onSubmit={(e) => { e.preventDefault(); void restore(); }}>
        <div className="rounded-md border border-line bg-mint/40 px-3 py-2">
          <p className="font-semibold text-ink">Backup from {when(opened.data.takenAt)}</p>
          <p className="text-muted">{list(countsOf(opened.data))}, {opened.data.files.length} uploaded files</p>
          {opened.unreadable > 0 && <p className="mt-1 text-danger">{opened.unreadable} uploaded files couldn&apos;t be found or opened. Everything else will load.</p>}
        </div>
        <div className="rounded-md border border-line bg-surface px-3 py-2">
          <p className="font-semibold text-ink">On this site now</p>
          <p className="text-muted">{empty ? "Nothing yet." : `${list(now.counts)}.${now.lastActivity ? ` Last activity ${when(now.lastActivity)}.` : ""}`}</p>
        </div>
        {!empty && now.lastActivity && now.lastActivity > opened.data.takenAt && (
          <p className="font-medium text-danger">This site has changes made after the backup. They will be lost.</p>
        )}
        <Field label="Type REPLACE to continue" htmlFor="confirm"><Input id="confirm" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        <div className="flex gap-2">
          <Button type="submit" variant="danger" loading={!!busy} disabled={confirm !== "REPLACE"}>Replace this site&apos;s data</Button>
          <Button type="button" variant="outline" disabled={!!busy} onClick={() => { setOpened(null); setConfirm(""); setError(null); }}>Back</Button>
        </div>
        {busy && <p className="text-muted" role="status">{busy}</p>}
        {alert}
      </form>
    );
  }

  return (
    <form className="mt-5 grid gap-4" onSubmit={(e) => { e.preventDefault(); void check(); }}>
      <Field label="Restore key" htmlFor="restore-key" hint="In Render: open the spare site, then Environment, then RESTORE_KEY."><PasswordInput id="restore-key" what="restore key" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required /></Field>
      <div>
        <input ref={folderInput} type="file" className="hidden" aria-label="Backup folder" onChange={(e) => pick(e.target.files)} {...{ webkitdirectory: "" }} />
        <input ref={fileInput} type="file" className="hidden" aria-label="Backup file" accept=".hnx" multiple onChange={(e) => pick(e.target.files)} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => folderInput.current?.click()}><FolderOpen /> Pick the backup folder</Button>
          <Button type="button" variant="ghost" onClick={() => fileInput.current?.click()}>or a single file</Button>
        </div>
      </div>
      {copies.length > 0 && (
        <Field label="Which copy" htmlFor="copy" hint="The newest is picked for you.">
          <Select id="copy" value={chosen} onChange={(e) => setChosen(e.target.value)}>{copies.map((f) => <option key={f.name}>{f.name}</option>)}</Select>
        </Field>
      )}
      <Field label="Admin password" htmlFor="backup-password" hint="The one you had when the backup was made."><PasswordInput id="backup-password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
      <Button type="submit" variant="brand" loading={!!busy} disabled={!chosen || !key || !password}>Check this backup</Button>
      {alert}
    </form>
  );
}
