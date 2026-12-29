"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Mascot } from "@/components/common/mascot";
import { Button } from "@/components/ui/button";
import { markTourDone, tourDone, TOURS, type TourKind, type TourStep } from "@/lib/nexi-tour";

const EVENT = "hnx:tour";
const HEADER = 72; // the sticky top bar, plus a little air
const PAD = 6;
const GAP = 14;
const TRAVEL_MS = 900;
const GLIDE = "top 520ms cubic-bezier(0.3, 1.1, 0.4, 1), left 520ms cubic-bezier(0.3, 1.1, 0.4, 1), width 520ms, height 520ms";

/** Shows the tour again, from anywhere. */
export function startTour() {
  window.dispatchEvent(new Event(EVENT));
}

type Tour = { kind: TourKind; href: string };
type Place = { ring: { top: number; left: number; width: number; height: number } | null; top: number; left: number; glide: boolean };

const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const find = (at: string) => [...document.querySelectorAll<HTMLElement>(`[data-tour="${at}"]`)].find(visible) ?? null;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const busyElsewhere = () => !!document.querySelector("[role=dialog], [role=alertdialog]") || !!document.activeElement?.matches("input, textarea, select");

function readStart(): Tour | null {
  const el = document.querySelector<HTMLElement>("[data-tour-start]");
  const { tourStart, tourHref } = el?.dataset ?? {};
  return tourStart && tourHref && tourStart in TOURS ? { kind: tourStart as TourKind, href: tourHref } : null;
}

/** "31 Dec, 3:00 PM", from the marked element; the sentence is dropped when there's no date. */
function fill(step: TourStep) {
  if (!step.text.includes("{due}")) return step.text;
  const due = step.at && find(step.at)?.dataset.tourDue;
  if (!due || new Date(due) < new Date()) return step.text.replace(/ [^.]*\{due\}\.?/, "");
  return step.text.replace("{due}", new Date(due).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }));
}

/**
 * The first-time tour. Never in the way: the page underneath stays usable, and
 * using it (or Skip, or Escape) ends the tour. It starts by itself once per
 * account: that is saved the moment it shows, so leaving halfway counts too.
 */
export function NexiTour({ userId, seen }: { userId: string; seen: boolean }) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [tour, setTour] = useState<Tour | null>(null);
  /** Null while saying hello, and while the page to walk through is opening. */
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [opening, setOpening] = useState(false);
  const [i, setI] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const [asked, setAsked] = useState(false);
  const bubble = useRef<HTMLDivElement>(null);

  const step = steps?.[i] ?? null;

  const close = useCallback(() => {
    setTour(null); setSteps(null); setOpening(false); setI(0); setPlace(null);
  }, []);

  // Asked for from the menu.
  useEffect(() => {
    const go = () => { close(); setAsked(true); router.push("/dashboard"); };
    window.addEventListener(EVENT, go);
    return () => window.removeEventListener(EVENT, go);
  }, [router, close]);

  // Say hello: once per account, or when asked.
  useEffect(() => {
    // Seen in this browser, but the account was never told (it was offline): tell it now.
    if (!seen && tourDone(userId)) markTourDone(userId);
    if (tour || pathname !== "/dashboard" || (!asked && (seen || tourDone(userId)))) return;
    // Automated test browsers get no pop-ups unless a test asks for them.
    try { if (!asked && navigator.webdriver && localStorage.getItem("hnx-nexi-test") !== "1") return; } catch { /* ignore */ }
    let tries = 0;
    const t = setInterval(() => {
      const found = readStart();
      if (found && navigator.onLine && !busyElsewhere()) { clearInterval(t); setAsked(false); setTour(found); markTourDone(userId); return; }
      if (++tries < 20) return;
      clearInterval(t);
      if (asked) { setAsked(false); toast("The tour starts once you're part of an event that's coming up."); }
    }, 400);
    return () => clearInterval(t);
  }, [tour, pathname, asked, userId, seen]);

  // The page has opened: keep the steps that have something to point at.
  useEffect(() => {
    if (!tour || !opening) return;
    let tries = 0;
    const t = setInterval(() => {
      const here = window.location.pathname === tour.href && !document.querySelector("main [aria-busy=true]");
      const found = here ? TOURS[tour.kind].steps.filter((s) => !s.at || find(s.at)) : [];
      // The account menu is on every page, so on its own it doesn't mean the page is ready.
      if (found.length > 1) { clearInterval(t); setSteps(found); setI(0); setOpening(false); }
      else if (++tries > 60) { clearInterval(t); close(); }
    }, 200);
    return () => clearInterval(t);
  }, [tour, opening, close]);

  // Went somewhere else (the back button, a notification): the tour is over.
  useEffect(() => {
    if (!tour) return;
    const at = steps ? tour.href : opening ? null : "/dashboard";
    if (at && pathname !== at) queueMicrotask(() => close());
  }, [pathname, tour, steps, opening, close]);

  useEffect(() => {
    if (!tour) return;
    document.body.dataset.tour = "on";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const onClick = (e: MouseEvent) => {
      const el = e.target as Element;
      if (bubble.current?.contains(el) || el.closest("[role=alertdialog]")) return;
      if (el.closest("a, button, input, select, textarea, summary, label")) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick, true);
    return () => {
      delete document.body.dataset.tour;
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick, true);
    };
  }, [tour, close]);

  // Bring the step's element into view, then follow it while the page moves.
  useEffect(() => {
    if (!tour) return;
    bubble.current?.querySelector<HTMLElement>("[data-next]")?.focus({ preventScroll: true });
    const behavior: ScrollBehavior = reducedMotion() ? "auto" : "smooth";
    const target = step?.at ? find(step.at) : null;
    if (target && !target.closest("header")) {
      // A tab in a row that scrolls sideways comes to the middle of it.
      const row = target.closest("nav");
      if (row) row.scrollTo({ left: target.offsetLeft - (row.clientWidth - target.offsetWidth) / 2, behavior });
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - HEADER - PAD, behavior });
    }
    let frame = 0;
    let last = "";
    const began = performance.now();
    const track = () => {
      frame = requestAnimationFrame(track);
      const box = bubble.current;
      if (!box) return;
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      const w = box.offsetWidth, h = box.offsetHeight;
      const el = step?.at ? find(step.at) : null;
      // Nexi travels to each new thing, then sticks to it while the page scrolls.
      const glide = !reducedMotion() && performance.now() - began < TRAVEL_MS;
      let p: Place;
      if (!el) {
        p = { glide, ring: null, top: Math.max(12, (vh - h) / 2), left: (vw - w) / 2 };
      } else {
        const r = el.getBoundingClientRect();
        const ring = { top: r.top - PAD, left: r.left - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD };
        const bottom = ring.top + ring.height;
        const below = bottom + GAP, above = ring.top - GAP - h;
        // Under it, else over it, else at the bottom of the screen on top of a long section.
        const top = below + h <= vh - 12 ? Math.max(12, below) : above >= 12 ? Math.min(above, vh - h - 12) : vh - h - 12;
        p = { glide, ring, top, left: clamp(r.left + r.width / 2 - w / 2, 12, Math.max(12, vw - w - 12)) };
      }
      const key = JSON.stringify(p);
      if (key !== last) { last = key; setPlace(p); }
    };
    frame = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame);
  }, [tour, step]);

  if (!tour) return null;

  const total = steps?.length ?? 0;
  const end = !!steps && i === total - 1;
  const forward = () => {
    if (steps) return end ? close() : setI(i + 1);
    setOpening(true);
    router.push(tour.href);
  };

  return (
    <div className="print:hidden">
      {place?.ring ? (
        <div className="pointer-events-none fixed z-[60] rounded-xl border-[2.5px] border-brand shadow-[0_0_0_200vmax_rgb(35_38_63_/_0.38)]" style={{ ...place.ring, transition: place.glide ? GLIDE : undefined }} />
      ) : (
        <div className="pointer-events-none fixed inset-0 z-[60] bg-[rgb(35_38_63_/_0.38)]" />
      )}
      <div
        ref={bubble}
        role="dialog"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        data-nexi-tour=""
        className="fixed z-[61] w-[min(21rem,calc(100vw-1.5rem))] rounded-xl border-[1.5px] border-frame bg-surface p-4 text-ink shadow-pop"
        style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? "visible" : "hidden", transition: place?.glide ? GLIDE : undefined }}
      >
        <div className="flex items-start gap-3">
          <span key={i} className="hnx-hop -mt-1 shrink-0"><Mascot mood={step?.mood ?? "wave"} interactive={false} className="size-16" /></span>
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="font-pixel text-[11px] uppercase tracking-wider text-brand">nexi{steps ? ` · ${i + 1}/${total}` : ""}</p>
            <h2 id="tour-title" className="text-base font-extrabold leading-tight">{step?.title ?? "Hi, I'm Nexi!"}</h2>
            <p id="tour-text" className="mt-1 text-[13.5px] leading-snug text-ink-2">{step ? fill(step) : TOURS[tour.kind].hello}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-end gap-2">
          {!end && <Button size="sm" variant="ghost" className="mr-auto" onClick={() => close()}>Skip</Button>}
          {steps && i > 0 && <Button size="sm" variant="outline" onClick={() => setI(i - 1)}>Back</Button>}
          <Button data-next="" size="sm" variant="brand" loading={opening} onClick={forward}>{!steps ? "Show me" : end ? "Done" : "Next"}</Button>
        </div>
      </div>
    </div>
  );
}
