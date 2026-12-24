"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, CameraOff, CloudOff, LogIn, LogOut, RefreshCw, ScanLine, ShieldAlert, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { api, isUnreachable } from "@/lib/client";
import { DESK_TIMEOUT_MS, useDeskOffline } from "./DeskOffline";

type Lookup = {
  /** From the list on this phone, because the server can't be reached. */
  saved?: boolean;
  registrationId: string; status: string; isInside: boolean; entries: number;
  user: { name: string; organization: string | null; team: string | null };
  history: { type: "CHECK_IN" | "CHECK_OUT"; at: string; by: string }[];
};

/**
 * Scans participant QR codes with the device camera (jsQR on video frames, so
 * it works in every modern browser) or accepts a typed code. Shows who the
 * person is and their registration state before anyone presses a button.
 * Without a connection it uses the list saved on the phone, and sends the
 * check-ins with the time they were really made once the connection is back.
 */
export function CheckInScanner({ hackathonId }: { hackathonId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastCode = useRef<{ code: string; at: number } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<Lookup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** A pass that isn't on the saved list. It can still be kept and checked later. */
  const [unknown, setUnknown] = useState<string | null>(null);
  const router = useRouter();
  const offline = useDeskOffline();
  const { findPass, savedAt } = offline;

  const lookupSaved = useCallback(async (raw: string) => {
    const p = await findPass(raw);
    setCode(raw);
    if (p) {
      setInfo({ saved: true, registrationId: p.registrationId, status: p.status, isInside: p.isInside, entries: 0, user: { name: p.name, organization: null, team: p.team }, history: [] });
      return;
    }
    setInfo(null);
    setUnknown(raw);
  }, [findPass]);

  const lookup = useCallback(async (raw: string) => {
    setError(null);
    setUnknown(null);
    if (!navigator.onLine) return lookupSaved(raw);
    try {
      const data = await api<Lookup>(`/api/hackathons/${hackathonId}/attendance?code=${encodeURIComponent(raw)}`, { timeoutMs: DESK_TIMEOUT_MS });
      setInfo(data);
      setCode(raw);
    } catch (e) {
      if (isUnreachable(e)) return lookupSaved(raw);
      setInfo(null);
      setError((e as Error).message);
    }
  }, [hackathonId, lookupSaved]);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);

  async function start() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setScanning(true);
    } catch {
      setError("Couldn't open the camera. Allow camera access, or type the code instead.");
    }
  }

  useEffect(() => {
    if (!scanning) return;
    let raf = 0;
    const tick = () => {
      const v = videoRef.current, c = canvasRef.current;
      if (v && c && v.readyState === v.HAVE_ENOUGH_DATA) {
        const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * 480) || 360;
        c.width = w; c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(v, 0, 0, w, h);
        const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
        const now = Date.now();
        if (found?.data && !(lastCode.current?.code === found.data && now - lastCode.current.at < 4000)) {
          lastCode.current = { code: found.data, at: now };
          navigator.vibrate?.(80);
          lookup(found.data);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scanning, lookup]);

  useEffect(() => stop, [stop]);

  async function record(type: "CHECK_IN" | "CHECK_OUT") {
    if (!info) return;
    const done = type === "CHECK_IN" ? "Checked in" : "Checked out";
    const keep = () => {
      offline.add({ registrationId: info.registrationId, name: info.user.name, type });
      setInfo({ ...info, saved: true, isInside: type === "CHECK_IN" });
      toast.success(`${done}. Kept on this phone until the connection is back.`);
    };
    if (info.saved && !navigator.onLine) return keep();
    setBusy(true);
    try {
      setInfo(await api<Lookup>(`/api/hackathons/${hackathonId}/attendance`, { body: { code, type }, timeoutMs: DESK_TIMEOUT_MS }));
      setError(null);
      toast.success(done);
      router.refresh();
    } catch (e) {
      if (isUnreachable(e)) keep();
      else toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-night">
          <video ref={videoRef} className={`h-full w-full object-cover ${scanning ? "" : "hidden"}`} playsInline muted />
          {!scanning && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-white/60">
              <ScanLine className="size-10" />
              <p className="text-sm">Camera is off</p>
            </div>
          )}
          {scanning && <div className="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-lime" />}
          <canvas ref={canvasRef} className="hidden" />
        </div>
        <div className="mt-3 flex gap-2">
          {scanning ? <Button variant="outline" onClick={stop}><CameraOff /> Stop camera</Button> : <Button onClick={start}><Camera /> Start scanning</Button>}
        </div>
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) lookup(code.trim()); }}>
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Or paste a check-in code" aria-label="Check-in code" className="font-mono" />
          <Button type="submit" variant="outline">Look up</Button>
        </form>
      </div>

      <div>
        {(!offline.online || offline.queue.length > 0) && (
          <div className="mb-3 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2"><CloudOff className="size-4" />{offline.online ? `${offline.queue.length} offline scan${offline.queue.length === 1 ? "" : "s"}` : `Offline · ${offline.queue.length} scan${offline.queue.length === 1 ? "" : "s"} saved on this device`}</span>
              {offline.online && offline.queue.some((q) => !q.error) && <Button size="sm" variant="ghost" loading={offline.syncing} onClick={offline.sync}><RefreshCw /> Sync now</Button>}
            </div>
            {offline.queue.some((q) => q.error) && (
              <ul className="mt-2 space-y-1 text-xs">
                {offline.queue.map((q, i) => q.error && (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <span>{q.name ?? <span className="font-mono">{q.code?.slice(0, 14)}</span>} · {q.error}</span>
                    <button className="underline" onClick={() => offline.dismiss(i)}>Dismiss</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {unknown && (
          <div className="mb-3 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
            <p className="flex items-start gap-2"><ShieldAlert className="mt-0.5 size-4 shrink-0" />{savedAt ? <span>No connection, and this pass isn&apos;t on the list saved at <DateTime value={savedAt} format="time" />. Check the name with the organiser before letting them in.</span> : <span>No connection, and this phone has no saved list yet. Check the name on the printed list.</span>}</p>
            <Button size="sm" variant="outline" className="mt-2" onClick={() => { offline.add({ code: unknown, type: "CHECK_IN" }); setUnknown(null); setCode(""); toast.message("Kept. It is checked when the connection is back."); }}>Check in anyway</Button>
          </div>
        )}
        {error && <p className="mb-3 flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"><ShieldAlert className="size-4" />{error}</p>}
        {info ? (
          <div className="rounded-lg border border-line bg-surface p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{info.user.name}</p>
                <p className="text-sm text-muted">{info.user.team ? `Team ${info.user.team}` : "No team"}{info.user.organization ? ` · ${info.user.organization}` : ""}</p>
              </div>
              {info.status === "APPROVED" ? <Badge tone="success"><ShieldCheck className="size-3" /> Verified</Badge> : <StatusBadge status={info.status} />}
            </div>
            <div className="mt-4 flex items-center gap-2 text-sm">
              <span className="text-muted">Currently</span>
              <Badge tone={info.isInside ? "success" : "neutral"} dot>{info.isInside ? "Inside" : "Outside"}</Badge>
              {info.saved && <span className="text-xs text-muted">from the list saved on this phone</span>}
              {info.entries > 0 && <span className="text-xs text-muted">{info.entries} entr{info.entries === 1 ? "y" : "ies"} so far</span>}
            </div>
            {info.status === "APPROVED" ? (
              <div className="mt-5 flex gap-2">
                <Button variant="brand" size="lg" className="flex-1" loading={busy} disabled={info.isInside} onClick={() => record("CHECK_IN")}><LogIn /> {info.entries > 0 ? "Re-admit" : "Check in"}</Button>
                <Button variant="outline" size="lg" className="flex-1" loading={busy} disabled={!info.isInside} onClick={() => record("CHECK_OUT")}><LogOut /> Check out</Button>
              </div>
            ) : (
              <p className="mt-5 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">This registration isn&apos;t approved. Don&apos;t admit; send them to the organiser desk.</p>
            )}
            {info.history.length > 0 && (
              <ul className="mt-5 space-y-1 border-t border-line pt-3 text-xs text-muted">
                {info.history.map((h, i) => <li key={i}>{h.type === "CHECK_IN" ? "In" : "Out"} · <DateTime value={h.at} format="datetime" /> · by {h.by}</li>)}
              </ul>
            )}
          </div>
        ) : (
          !error && !unknown && <div className="flex h-full min-h-48 items-center justify-center rounded-lg border border-dashed border-line-strong text-sm text-muted">Scan a pass to see who it belongs to.</div>
        )}
      </div>
    </div>
  );
}
