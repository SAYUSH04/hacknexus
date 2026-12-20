"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Siren } from "lucide-react";
import { Button } from "@/components/ui/button";

export type UrgentItem = { id: string; title: string; body: string | null; link: string | null };

function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.22, 0.44].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "square";
      o.frequency.value = i === 2 ? 988 : 784;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch {
    /* autoplay blocked: the visual alert is enough */
  }
}

/** Full-screen alert for an urgent announcement. Stays until the person taps "Got it". */
export function UrgentAlert({ item, onClose }: { item: UrgentItem; onClose: () => void }) {
  const router = useRouter();
  useEffect(() => {
    chime();
    // Browsers only allow vibration after the person has tapped the page once.
    if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive) navigator.vibrate?.([400, 120, 400, 120, 800]);
  }, [item.id]);

  // Portal to <body>: the header's backdrop blur would otherwise trap this fixed overlay inside the header.
  return createPortal(
    <div role="alertdialog" aria-modal="true" aria-labelledby="urgent-title" aria-describedby="urgent-body" className="fixed inset-0 z-[100] flex items-center justify-center bg-scrim/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-xl border-2 border-frame bg-surface shadow-[6px_6px_0_var(--color-frame)]">
        <div className="flex items-center gap-2 border-b-2 border-frame bg-peach px-4 py-2 font-pixel text-sm tracking-wide text-ink">
          <Siren className="size-4 animate-pulse" /> URGENT ANNOUNCEMENT
        </div>
        <div className="px-5 py-5">
          <h2 id="urgent-title" className="text-2xl font-extrabold leading-tight tracking-tight text-ink">{item.title.replace(/^⚠\s*/, "")}</h2>
          {item.body && <p id="urgent-body" className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-ink-2">{item.body}</p>}
          <div className="mt-6 flex flex-wrap gap-2">
            <Button autoFocus size="lg" onClick={onClose}>Got it</Button>
            {item.link && <Button size="lg" variant="outline" onClick={() => { onClose(); router.push(item.link!); }}>Open event</Button>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
