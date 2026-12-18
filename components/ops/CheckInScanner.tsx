"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, CameraOff, LogIn, LogOut, ScanLine, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/client";

type Lookup = {
  registrationId: string; status: string; isInside: boolean; entries: number;
  user: { name: string; organization: string | null; team: string | null };
  history: { type: "CHECK_IN" | "CHECK_OUT"; at: string; by: string }[];
};

/**
 * Scans participant QR codes with the device camera (jsQR on video frames, so
 * it works in every modern browser) or accepts a typed code. Shows who the
 * person is and their registration state before anyone presses a button.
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
  const { run, busy } = useAction();

  const lookup = useCallback(async (raw: string) => {
    setError(null);
    try {
      const data = await api<Lookup>(`/api/hackathons/${hackathonId}/attendance?code=${encodeURIComponent(raw)}`);
      setInfo(data);
      setCode(raw);
    } catch (e) {
      setInfo(null);
      setError((e as Error).message);
    }
  }, [hackathonId]);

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
    const res = await run<Lookup & { reentry: boolean }>(`/api/hackathons/${hackathonId}/attendance`, { body: { code, type }, success: type === "CHECK_IN" ? "Checked in" : "Checked out" });
    if (res) {
      setInfo(res);
      if (res.reentry) setError(null);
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
          {scanning && <div className="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-[#2bd4a4]/80" />}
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
          !error && <div className="flex h-full min-h-48 items-center justify-center rounded-lg border border-dashed border-line-strong text-sm text-muted">Scan a pass to see who it belongs to.</div>
        )}
      </div>
    </div>
  );
}
