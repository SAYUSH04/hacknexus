"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, X } from "lucide-react";
import { Mascot } from "@/components/common/mascot";
import { NexiPlay } from "@/components/nexi/NexiPlay";
import { CHEERS, OOPS, tipsFor, type NexiMood } from "@/lib/nexi-tips";
import { cn } from "@/lib/utils";

const HIDE_KEY = "hnx-nexi";
const SEEN_KEY = "hnx-nexi-seen";
const TRICKS = ["hnx-trick-spin", "hnx-trick-peek", "hnx-trick-jump", "hnx-trick-wiggle"] as const;

type Bubble = { mood: NexiMood; text: string; tip?: number; key: number };

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Say something from anywhere: window.dispatchEvent(new CustomEvent("hnx:nexi", { detail: { mood, text } })). */
export function nexiSay(mood: NexiMood, text: string) {
  window.dispatchEvent(new CustomEvent("hnx:nexi", { detail: { mood, text } }));
}

/**
 * Nexi in the corner of every page: floats, does a little trick now and then,
 * gives a tip for the page you're on (once per visit, then on tap), and reacts
 * when something succeeds or fails. Can be tucked away; remembered per device.
 * People can also pat it, or pick it up and throw it (NexiPlay).
 * On phones it stays off pages with a save bar at the bottom, so it never covers the buttons.
 */
export function NexiGuide({ role }: { role?: string }) {
  const pathname = usePathname() ?? "/";
  const tips = tipsFor(pathname, role);
  const [hidden, setHidden] = useState(true);
  const [ready, setReady] = useState(false);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [mood, setMood] = useState<NexiMood>("wave");
  const [bounce, setBounce] = useState(0);
  const [trick, setTrick] = useState<{ name: string; key: number } | null>(null);
  const hovering = useRef(false);
  const tipsRef = useRef(tips);
  useEffect(() => { tipsRef.current = tips; });

  const say = useCallback((b: Omit<Bubble, "key">, ms = 8000) => {
    setMood(b.mood);
    setBubble({ ...b, key: Date.now() });
    setBounce(Date.now());
    if (ms > 0) {
      const key = Date.now();
      setTimeout(() => {
        if (hovering.current) return;
        setBubble((cur) => (cur && cur.key <= key ? null : cur));
      }, ms);
    }
  }, []);

  // Read the hide preference after mount (localStorage isn't there on the server).
  useEffect(() => {
    queueMicrotask(() => {
      try { setHidden(localStorage.getItem(HIDE_KEY) === "hidden"); } catch { setHidden(false); }
      setReady(true);
    });
  }, []);

  // A tip for each page, the first time it's opened this visit.
  useEffect(() => {
    if (!ready || hidden) return;
    const list = tipsRef.current;
    queueMicrotask(() => { setBubble(null); setMood(list[0]?.mood ?? "wave"); });
    if (list.length === 0) return;
    // Automated test browsers get no pop-ups unless a test asks for them.
    try { if (navigator.webdriver && localStorage.getItem("hnx-nexi-test") !== "1") return; } catch { /* ignore */ }
    let seen: string[] = [];
    try { seen = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "[]"); } catch { /* ignore */ }
    if (seen.includes(pathname)) return;
    const t = setTimeout(() => {
      if (document.body.dataset.tour) return; // the first-time tour is talking
      try { sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, pathname].slice(-60))); } catch { /* ignore */ }
      say({ ...list[0], tip: 0 }, 9000);
    }, 1100);
    return () => clearTimeout(t);
  }, [pathname, ready, hidden, say]);

  // React to success and error toasts anywhere in the app.
  useEffect(() => {
    if (!ready || hidden) return;
    const obs = new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (!(n instanceof HTMLElement)) continue;
          const toast = n.matches("[data-sonner-toast]") ? n : n.querySelector("[data-sonner-toast]");
          const type = toast?.getAttribute("data-type");
          if (type === "success") say({ mood: "cheer", text: pick(CHEERS) }, 3200);
          else if (type === "error") say({ mood: "oops", text: pick(OOPS) }, 4500);
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
    const onSay = (e: Event) => {
      const d = (e as CustomEvent<{ mood: NexiMood; text: string }>).detail;
      if (d?.text) say({ mood: d.mood ?? "wave", text: d.text }, 6000);
    };
    window.addEventListener("hnx:nexi", onSay);
    return () => { obs.disconnect(); window.removeEventListener("hnx:nexi", onSay); };
  }, [ready, hidden, say]);

  // A little trick every so often: a spin, a peek, a jump or a wiggle.
  useEffect(() => {
    if (!ready || hidden || reducedMotion()) return;
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      t = setTimeout(() => {
        if (!document.hidden && !hovering.current) setTrick({ name: pick(TRICKS), key: Date.now() });
        next();
      }, 14000 + Math.random() * 16000);
    };
    next();
    return () => clearTimeout(t);
  }, [ready, hidden]);

  const tap = useCallback(() => {
    const list = tipsRef.current;
    if (bubble && bubble.tip !== undefined && list.length > 1) {
      const i = (bubble.tip + 1) % list.length;
      say({ ...list[i], tip: i }, 0);
    } else if (bubble) {
      setBubble(null);
    } else if (list.length > 0) {
      say({ ...list[0], tip: 0 }, 0);
    } else {
      say({ mood: "wave", text: pick(["Beep boop! Need anything?", "I'm Nexi. Tap me on any page for a tip.", "Ship it! 🚀", "Hydrate 💧"]) }, 4000);
    }
  }, [bubble, say]);

  const react = useCallback((mood: NexiMood, text: string) => say({ mood, text }, 3200), [say]);

  function setHide(h: boolean) {
    try { if (h) localStorage.setItem(HIDE_KEY, "hidden"); else localStorage.removeItem(HIDE_KEY); } catch { /* ignore */ }
    setHidden(h);
    setBubble(null);
    if (!h) setTimeout(() => say({ mood: "wave", text: "I'm back! Tap me any time for a tip." }, 4000), 50);
  }

  if (!ready) return null;

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => setHide(false)}
        className="fixed bottom-4 right-0 z-40 flex items-center gap-1.5 rounded-l-lg border-[1.5px] border-r-0 border-frame bg-brand-pastel px-2.5 py-1.5 font-pixel text-[12px] text-ink shadow-[2px_2px_0_var(--color-shade)] transition-transform hover:-translate-x-1 print:hidden"
        aria-label="Bring Nexi back"
      >
        <span className="size-2 rounded-full border border-frame bg-lime" /> Nexi
      </button>
    );
  }

  const total = tips.length;
  return (
    <div
      className="pointer-events-none fixed bottom-3 right-3 z-40 flex flex-col items-end sm:bottom-5 sm:right-5 max-lg:[body:has([data-bottom-bar])_&]:hidden lg:[body:has([data-bottom-bar])_&]:bottom-32 [body[data-tour]_&]:hidden print:hidden"
      onPointerEnter={() => { hovering.current = true; }}
      onPointerLeave={() => { hovering.current = false; }}
    >
      {bubble && (
        <div
          key={bubble.key}
          role="status"
          className="hnx-pop pointer-events-auto relative mb-2 w-[min(17rem,calc(100vw-2rem))] rounded-xl border-[1.5px] border-frame bg-surface p-3 pr-8 text-[13.5px] leading-snug text-ink shadow-pop"
        >
          <p className="mb-1 font-pixel text-[11px] uppercase tracking-wider text-brand">nexi{bubble.tip !== undefined && total > 1 ? ` · tip ${bubble.tip + 1}/${total}` : ""}</p>
          <p>{bubble.text}</p>
          {bubble.tip !== undefined && (
            <div className="mt-2 flex items-center gap-3">
              {total > 1 && (
                <button type="button" onClick={tap} className="inline-flex items-center gap-0.5 font-medium text-brand hover:underline">
                  Next tip <ChevronRight className="size-3.5" />
                </button>
              )}
              <button type="button" onClick={() => setHide(true)} className="text-[12px] text-muted hover:text-ink hover:underline">
                Hide Nexi
              </button>
            </div>
          )}
          <button type="button" onClick={() => setBubble(null)} className="absolute right-1.5 top-1.5 rounded p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Close tip">
            <X className="size-3.5" />
          </button>
          <span className="absolute -bottom-[7px] right-9 size-3 rotate-45 border-b-[1.5px] border-r-[1.5px] border-frame bg-surface" />
        </div>
      )}
      <div className="hnx-nexi-enter pointer-events-auto">
        <NexiPlay onReact={react}>
        <div className="hnx-float">
          <div key={trick?.key ?? 0} className={cn(trick?.name)} onAnimationEnd={(e) => { if (e.target === e.currentTarget) setTrick(null); }}>
            <Mascot
              mood={mood}
              onTap={tap}
              bounce={bounce}
              title="Nexi, your HackNexus guide"
              className="size-16 drop-shadow-[0_6px_14px_rgb(90_100_220_/_0.28)] sm:size-20"
            />
          </div>
        </div>
        </NexiPlay>
      </div>
    </div>
  );
}
