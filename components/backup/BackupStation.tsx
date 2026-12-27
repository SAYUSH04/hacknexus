"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FolderDown, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { DATA_PART, gunzipText, makeKey, sealBackup, type BackupData, type BackupKey } from "@/lib/backup-file";

const EVERY_MS = 10 * 60_000;
const RETRY_MS = 60_000;

type Bytes = Uint8Array<ArrayBuffer>;
/** The bit of the File System Access API (Chrome and Edge on computers) used here. */
type Folder = {
  name: string;
  getDirectoryHandle(name: string, o: { create: true }): Promise<Folder>;
  getFileHandle(name: string, o: { create: true }): Promise<{ createWritable(): Promise<{ write(d: Bytes): Promise<void>; close(): Promise<void> }> }>;
};
type Run = { folder: Folder; key: BackupKey; password: string; savedFiles: Set<string> };
type Copy = { at: Date; name: string; note?: string };

const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** A wrong password or a lost session won't fix itself, so the timer stops for those. */
class NeedsYou extends Error {}

async function fetchBytes(url: string, init?: RequestInit): Promise<Bytes> {
  const res = await fetch(url, init).catch(() => {
    throw new Error("Couldn't reach HackNexus.");
  });
  if (!res.ok) {
    const message = (await res.json().catch(() => ({}))).error ?? `HackNexus answered with an error (${res.status}).`;
    throw res.status === 401 || res.status === 403 ? new NeedsYou(message) : new Error(message);
  }
  return new Uint8Array(await res.arrayBuffer());
}

async function fetchData(password: string) {
  const bytes = await fetchBytes("/api/admin/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
  return { bytes, data: JSON.parse(await gunzipText(bytes)) as BackupData };
}

async function write(folder: Folder, name: string, bytes: Bytes) {
  const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await out.write(bytes);
  await out.close();
}

async function saveToFolder(run: Run): Promise<Copy> {
  const { bytes, data } = await fetchData(run.password);
  const at = new Date();
  const name = `hacknexus-${stamp(at)}.hnx`;
  await write(run.folder, name, await sealBackup(run.key, [{ name: DATA_PART, bytes }]));

  // Uploads never change once stored, so each is saved once per session.
  const problems: string[] = [];
  const uploads = await run.folder.getDirectoryHandle("uploads", { create: true });
  for (const f of data.files) {
    if (run.savedFiles.has(f.id)) continue;
    try {
      await write(uploads, `${f.id}.hnx`, await sealBackup(run.key, [{ name: f.id, bytes: await fetchBytes(`/api/files/${f.id}`) }]));
      run.savedFiles.add(f.id);
    } catch {
      problems.push("an uploaded file");
    }
  }
  // A plain Excel copy per event, readable with no internet at all.
  for (const h of data.tables.Hackathon ?? []) {
    if (h.status === "ARCHIVED") continue;
    try {
      const sheet = await fetchBytes(`/api/hackathons/${h.id}/backup?auto=1`);
      // Windows won't let us replace a file that's open in Excel, so save beside it.
      await write(run.folder, `${h.slug}.xlsx`, sheet).catch(() => write(run.folder, `${h.slug}-${stamp(at)}.xlsx`, sheet));
    } catch {
      problems.push(`the Excel file for ${h.title}`);
    }
  }
  return { at, name, note: problems.length ? `Couldn't save ${[...new Set(problems)].join(" or ")}. Trying again next time.` : undefined };
}

async function downloadOne(password: string) {
  const { bytes, data } = await fetchData(password);
  const parts = [{ name: DATA_PART, bytes }];
  for (const f of data.files) parts.push({ name: f.id, bytes: await fetchBytes(`/api/files/${f.id}`) });
  const url = URL.createObjectURL(new Blob([await sealBackup(await makeKey(password), parts)]));
  const a = document.createElement("a");
  a.href = url;
  a.download = `hacknexus-${stamp(new Date())}.hnx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return a.download;
}

export function BackupStation({ email }: { email: string }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"folder" | "download" | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [copies, setCopies] = useState<Copy[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const nextAt = useRef(0);

  useEffect(() => {
    if (!run) return;
    let live = true;
    let working = false;
    let lock: { release(): Promise<void> } | null = null;
    const keepAwake = async () => {
      lock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
      if (!live) await lock?.release();
    };
    // Checks the clock often instead of sleeping for 10 minutes, so it catches up at once after the laptop wakes.
    const tick = async () => {
      if (!live || working || Date.now() < nextAt.current) return;
      working = true;
      try {
        const copy = await saveToFolder(run);
        nextAt.current = Date.now() + EVERY_MS;
        if (!live) return;
        setCopies((c) => [copy, ...c].slice(0, 6));
        setError(null);
      } catch (e) {
        nextAt.current = Date.now() + RETRY_MS;
        if (!live) return;
        if (e instanceof NeedsYou) {
          setError(`Backups stopped: ${e.message} Start them again.`);
          setRun(null);
        } else {
          setError(`${(e as Error).message} Trying again every minute. Your earlier copies are safe.`);
        }
      } finally {
        working = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void keepAwake();
      void tick();
    };
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    void keepAwake();
    const timer = setInterval(tick, 5000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("beforeunload", warn);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeunload", warn);
      void lock?.release();
    };
  }, [run]);

  async function start() {
    const pick = (window as unknown as { showDirectoryPicker?: (o: object) => Promise<Folder> }).showDirectoryPicker;
    setError(null);
    setMessage(null);
    if (!pick) return setError("Automatic copies need Chrome or Edge on a computer. You can still download one copy here.");
    let folder: Folder;
    try {
      folder = await pick({ id: "hacknexus-backups", mode: "readwrite", startIn: "documents" });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("The browser didn't allow that folder. Pick a new, empty folder inside Documents.");
      return;
    }
    setBusy("folder");
    try {
      const next = { folder, password, key: await makeKey(password), savedFiles: new Set<string>() };
      const copy = await saveToFolder(next);
      nextAt.current = Date.now() + EVERY_MS;
      setCopies([copy]);
      setRun(next);
      setPassword("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    setBusy("download");
    setError(null);
    setMessage(null);
    try {
      setMessage(`Saved ${await downloadOne(password)} to your downloads.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="px-5 py-5">
      {error && <p role="alert" className="mb-4 rounded-md border-[1.5px] border-danger/50 bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-md border-[1.5px] border-frame/60 bg-mint/60 px-3 py-2 text-sm">{message}</p>}
      {run ? (
        <div>
          <p className="text-lg font-bold text-ink">Saving a copy every 10 minutes</p>
          <p className="mt-1 text-sm text-muted">Into the folder “{run.folder.name}”. Keep this tab open and the laptop plugged in.</p>
          <ul className="mt-4 space-y-1.5 text-sm" aria-label="Recent copies">
            {copies.map((c) => (
              <li key={c.name}>
                <span className="font-semibold tabular">{time(c.at)}</span> <span className="font-mono text-xs text-muted">{c.name}</span>
                {c.note && <span className="block text-xs text-danger">{c.note}</span>}
              </li>
            ))}
          </ul>
          <Button className="mt-5" variant="outline" onClick={() => setRun(null)}><Square /> Stop</Button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void start(); }}>
          <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
          <Field label="Your HackNexus password" htmlFor="backup-password" hint="It also locks the backup files. You'll need this same password to open them, even if you change it later.">
            <PasswordInput id="backup-password" autoComplete="current-password" className="max-w-sm" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="submit" variant="brand" loading={busy === "folder"} disabled={!password || !!busy}><FolderDown /> Pick a folder and start</Button>
            <Button type="button" variant="outline" loading={busy === "download"} disabled={!password || !!busy} onClick={() => void download()}><Download /> Download one copy</Button>
          </div>
          <p className="mt-3 text-xs text-muted">The folder also gets a plain Excel file for each event, which isn&apos;t locked. Keep the folder private.</p>
        </form>
      )}
    </div>
  );
}
