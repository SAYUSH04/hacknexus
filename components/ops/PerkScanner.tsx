"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import { Camera, CameraOff, CheckCircle2, Gift, Plus, Trash2, Undo2, Utensils, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Progress } from "@/components/ui/misc";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/client";
import { percent } from "@/lib/utils";

type Perk = { id: string; name: string; kind: "MEAL" | "SWAG" | "OTHER"; given: number };
type Outcome =
  | { ok: true; redemptionId: string; name: string; team: string | null; perk: string }
  | { ok: false; message: string; at?: string; by?: string };

/**
 * Food counter / swag table: pick the item, then scan passes one after another.
 * Each scan hands the item out immediately; a repeat is refused with when and
 * by whom it was collected.
 */
export function PerkScanner({ hackathonId, perks, approved, isAdmin }: { hackathonId: string; perks: Perk[]; approved: number; isAdmin: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const last = useRef<{ code: string; at: number } | null>(null);
  const pending = useRef(false);
  const [perkId, setPerkId] = useState(perks[0]?.id ?? "");
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const router = useRouter();
  const { run, busy } = useAction();
  const current = perks.find((p) => p.id === perkId) ?? perks[0];

  const redeem = useCallback(async (raw: string) => {
    if (!current || pending.current) return;
    pending.current = true;
    try {
      const r = await api<Extract<Outcome, { ok: true }>>(`/api/hackathons/${hackathonId}/perks/redeem`, { body: { perkId: current.id, code: raw } });
      setOutcome({ ...r, ok: true });
      router.refresh();
      navigator.vibrate?.(60);
    } catch (e) {
      const d = (e as Error & { details?: { at?: string; by?: string } }).details;
      setOutcome({ ok: false, message: (e as Error).message, at: d?.at, by: d?.by });
      navigator.vibrate?.([80, 60, 80]);
    } finally {
      pending.current = false;
      setCode("");
    }
  }, [current, hackathonId, router]);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      setScanning(true);
    } catch {
      setOutcome({ ok: false, message: "Couldn't open the camera. Allow camera access, or type the code." });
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
        if (found?.data && !(last.current?.code === found.data && now - last.current.at < 4000)) {
          last.current = { code: found.data, at: now };
          redeem(found.data);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scanning, redeem]);

  useEffect(() => stop, [stop]);

  return (
    <div className="space-y-5">
      {perks.length === 0 ? (
        <p className="rounded-md border border-dashed border-line-strong px-3 py-4 text-sm text-muted">{isAdmin ? "Add the meals and swag you'll hand out below, then scan passes here." : "An organiser hasn't added any meals or swag yet."}</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <label htmlFor="perk-select" className="text-[13px] font-medium text-ink-2">Handing out</label>
            <Select id="perk-select" value={current?.id ?? ""} onChange={(e) => { setPerkId(e.target.value); setOutcome(null); }} className="mb-3 mt-1.5">
              {perks.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-night">
              <video ref={videoRef} className={`h-full w-full object-cover ${scanning ? "" : "hidden"}`} playsInline muted />
              {!scanning && <div className="flex h-full items-center justify-center text-sm text-white/60">Camera is off</div>}
              {scanning && <div className="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-lime" />}
              <canvas ref={canvasRef} className="hidden" />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {scanning ? <Button variant="outline" onClick={stop}><CameraOff /> Stop camera</Button> : <Button onClick={start}><Camera /> Scan passes</Button>}
            </div>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) redeem(code.trim()); }}>
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Or paste a pass code" aria-label="Pass code for meals and swag" className="font-mono" />
              <Button type="submit" variant="outline">Hand out</Button>
            </form>
          </div>
          <div className="space-y-3">
            {outcome ? (
              outcome.ok ? (
                <div className="rounded-lg border-[1.5px] border-success bg-success-soft p-5" role="status">
                  <p className="flex items-center gap-2 text-lg font-bold text-success"><CheckCircle2 className="size-5" /> Give {outcome.perk}</p>
                  <p className="mt-1 font-semibold">{outcome.name}</p>
                  {outcome.team && <p className="text-sm text-muted">Team {outcome.team}</p>}
                  <Button size="sm" variant="ghost" className="mt-2" loading={busy} onClick={async () => {
                    const ok = await run(`/api/hackathons/${hackathonId}/perks/redeem/${outcome.redemptionId}`, { method: "DELETE", success: "Scan undone" });
                    if (ok) setOutcome(null);
                  }}><Undo2 /> Undo, scanned by mistake</Button>
                </div>
              ) : (
                <div className="rounded-lg border-[1.5px] border-danger bg-danger-soft p-5" role="alert">
                  <p className="flex items-center gap-2 text-lg font-bold text-danger"><XCircle className="size-5" /> Don&apos;t hand out</p>
                  <p className="mt-1 text-sm">{outcome.message}</p>
                  {outcome.at && <p className="text-xs text-muted">Collected {new Date(outcome.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{outcome.by ? ` from ${outcome.by}` : ""}.</p>}
                </div>
              )
            ) : (
              <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-line-strong text-sm text-muted">Scan a pass to hand out {current?.name}.</div>
            )}
            <ul className="space-y-2 rounded-lg border border-line bg-surface p-3 text-sm">
              {perks.map((p) => {
                const given = p.given;
                return (
                  <li key={p.id}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">{p.kind === "MEAL" ? <Utensils className="size-3.5 text-muted" /> : <Gift className="size-3.5 text-muted" />}{p.name}</span>
                      <span className="tabular text-xs text-muted">{given} / {approved}</span>
                    </div>
                    <Progress value={percent(given, approved)} />
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      {isAdmin && <PerkEditor hackathonId={hackathonId} perks={perks} />}
    </div>
  );
}

function PerkEditor({ hackathonId, perks }: { hackathonId: string; perks: Perk[] }) {
  const { run, busy } = useAction();
  return (
    <div className="border-t border-line pt-4">
      <p className="mb-2 text-[13px] font-semibold">Items to hand out <span className="font-normal text-muted">(admins only)</span></p>
      {perks.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-1.5">
          {perks.map((p) => (
            <li key={p.id} className="flex items-center gap-1 rounded-md border border-line bg-surface py-0.5 pl-2 pr-0.5 text-[13px]">
              {p.name}
              <Button size="icon-sm" variant="ghost" aria-label={`Remove ${p.name}`} disabled={busy} onClick={() => confirm(`Remove ${p.name}${p.given ? ` and its ${p.given} scans` : ""}?`) && run(`/api/hackathons/${hackathonId}/perks/${p.id}`, { method: "DELETE", success: "Removed" })}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      )}
      <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        const ok = await run(`/api/hackathons/${hackathonId}/perks`, { body: { name: f.get("name"), kind: f.get("kind") }, success: "Added" });
        if (ok) form.reset();
      }}>
        <Input name="name" required minLength={2} maxLength={60} placeholder="e.g. Lunch day 1, T-shirt" className="w-60" aria-label="Item name" />
        <Select name="kind" defaultValue="MEAL" className="w-32" aria-label="Kind"><option value="MEAL">Meal</option><option value="SWAG">Swag</option><option value="OTHER">Other</option></Select>
        <Button type="submit" variant="outline" loading={busy}><Plus /> Add</Button>
      </form>
    </div>
  );
}
