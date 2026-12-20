"use client";

import { useEffect, useState } from "react";
import { BellRing, Download, Share, X, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { enablePush, isIos, isStandalone, pushSupported, syncPush } from "./device";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Header button: turn on phone alerts for urgent announcements. Hidden once alerts are on. */
export function AlertsButton() {
  const [state, setState] = useState<"hidden" | "off" | "busy">("hidden");

  useEffect(() => {
    let live = true;
    (async () => {
      const on = await syncPush().catch(() => false);
      if (!live) return;
      // iPhone Safari can only get alerts from the installed app, so the install banner covers it.
      if (on || (!pushSupported() && !isIos()) || (isIos() && !isStandalone())) return;
      if (typeof Notification !== "undefined" && Notification.permission === "denied") return;
      setState("off");
    })();
    return () => { live = false; };
  }, []);

  if (state === "hidden") return null;
  return (
    <Button
      size="sm"
      variant="brand"
      className="h-8"
      loading={state === "busy"}
      onClick={async () => {
        setState("busy");
        try {
          await enablePush();
          toast.success("Alerts are on for this device");
          setState("hidden");
        } catch (e) {
          toast.error((e as Error).message);
          setState("off");
        }
      }}
    >
      <BellRing /> <span className="hidden sm:inline">Turn on alerts</span><span className="sm:hidden">Alerts</span>
    </Button>
  );
}

/** Slim bar on phones: add HackNexus to the home screen. Dismissal is remembered for a week. */
export function InstallBanner() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    const dismissed = Number(localStorage.getItem("hnx-install-dismissed") ?? 0);
    if (Date.now() - dismissed < 7 * 86_400_000) return;
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPrompt); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if (isIos() && window.innerWidth < 900) queueMicrotask(() => setIos(true));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!prompt && !ios) return null;
  const dismiss = () => { localStorage.setItem("hnx-install-dismissed", String(Date.now())); setPrompt(null); setIos(false); };
  return (
    <div className="mb-6 flex items-center gap-3 rounded-lg border-[1.5px] border-frame bg-lime-soft px-3.5 py-2.5 shadow-[3px_3px_0_var(--color-shade)] print:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static icon, also cached offline */}
      <img src="/icons/icon-192.png" alt="" className="size-9 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1 text-[13px] leading-snug">
        <p className="font-semibold text-ink">Add HackNexus to your home screen</p>
        {ios ? (
          <p className="text-muted">Tap <Share className="inline size-3.5 -translate-y-px" aria-label="Share" /> then “Add to Home Screen”. You&apos;ll get event alerts and it loads faster on venue Wi-Fi.</p>
        ) : (
          <p className="text-muted">Opens like an app, loads faster on venue Wi-Fi, and gets event alerts.</p>
        )}
      </div>
      {prompt && (
        <Button size="sm" onClick={async () => { await prompt.prompt(); const r = await prompt.userChoice; if (r.outcome === "accepted") setPrompt(null); }}>
          <Download /> Install
        </Button>
      )}
      <button onClick={dismiss} className="rounded p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Dismiss"><X className="size-4" /></button>
    </div>
  );
}

/** Shown while the device has no connection. Saved pages still open from the service worker. */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    queueMicrotask(update);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center gap-2 border-t-[1.5px] border-frame bg-butter px-4 py-2 text-[13px] font-medium text-ink print:hidden">
      <WifiOff className="size-4" /> You&apos;re offline. Pages you&apos;ve opened before still work; new ones load when the connection is back.
    </div>
  );
}
