"use client";

import { useEffect, useRef, useState } from "react";
import { PixelIcon } from "@/components/common/retro";
import type { NexiMood } from "@/lib/nexi-tips";

const DRAG_START = 8; // px before a press counts as picking Nexi up, so taps stay taps
const RUB_AREA = 70; // px: small strokes back and forth are a pat, not a lift
const FLIGHT_MS = 2600; // no more bouncing after this
const GET_UP_MS = 650; // back on its feet, and a moment to look around
const WALK_SPEED = 170; // px a second; long trips are hurried to fit WALK_MAX_MS
const WALK_MAX_MS = 4200;
const EDGE = 6;

const THROWN = ["Wheeee! Again!", "Best flight ever!", "I can see the finish line from up here!", "Five stars. Bumpy landing."];
const DROPPED = ["Thanks for the lift!", "Home sweet corner."];
const PATTED = ["Aww, thank you!", "That's nice. Keep building!", "Beep! Happy robot."];
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Pages with a save bar are where people do the work that counts: no playing there. */
const workPage = () => !!document.querySelector("[data-bottom-bar]");

/** Counts changes of direction: rubbing is several of them within a second. */
class Rub {
  private dir = 0; private x = 0; private turns: number[] = [];
  start(x: number) { this.dir = 0; this.x = x; this.turns = []; }
  move(x: number, t: number) {
    const d = x - this.x;
    if (Math.abs(d) < 5) return false;
    const dir = Math.sign(d);
    if (this.dir && dir !== this.dir) this.turns = [...this.turns.filter((u) => t - u < 1000), t];
    this.dir = dir; this.x = x;
    if (this.turns.length < 3) return false;
    this.turns = [];
    return true;
  }
}

/**
 * Lets people pat Nexi, or pick it up and throw it. It bounces off the edges of
 * the screen, gets up, and walks or rolls back to its corner. Until it's home,
 * taps go straight through it to the page.
 */
export function NexiPlay({ onReact, children }: { onReact: (mood: NexiMood, text: string) => void; children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [hearts, setHearts] = useState(0);
  const react = useRef(onReact);
  useEffect(() => { react.current = onReact; });

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let held: { id: number; x: number; y: number; far: number; lifted: boolean; patted: boolean } | null = null;
    let trail: { x: number; y: number; t: number }[] = [];
    let flying = false, swallowClick = false, frame = 0, lastPat = 0;
    let pos = { x: 0, y: 0 }, home = { left: 0, top: 0, width: 0, height: 0 };
    let homeTimer: ReturnType<typeof setTimeout> | undefined;
    const rub = new Rub();

    const place = (turn = 0) => { el.style.transform = `translate(${pos.x}px, ${pos.y}px) rotate(${turn}deg)`; };
    const limits = () => ({
      minX: EDGE - home.left, maxX: document.documentElement.clientWidth - EDGE - home.width - home.left,
      minY: EDGE - home.top, maxY: window.innerHeight - EDGE - home.height - home.top,
    });
    const goHome = (text?: string) => {
      flying = true;
      pos = { x: 0, y: 0 };
      el.style.pointerEvents = "none";
      el.style.transition = reducedMotion() ? "" : "transform 600ms cubic-bezier(0.3, 1.2, 0.5, 1)";
      place();
      clearTimeout(homeTimer);
      homeTimer = setTimeout(() => {
        flying = false;
        el.style.transition = ""; el.style.transform = ""; el.style.pointerEvents = "";
        delete el.dataset.playing;
        if (text) react.current("cheer", text);
      }, reducedMotion() ? 0 : 620);
    };
    /** Gets up from where it landed, then walks (or rolls) along the bottom of the screen to its corner. */
    const comeBack = (turn: number, text: string) => {
      const from = { ...pos };
      const upright = Math.round(turn / 360) * 360;
      const far = Math.hypot(from.x, from.y);
      const time = clamp((far / WALK_SPEED) * 1000, 500, WALK_MAX_MS);
      const way = Math.sign(-from.x) || 1;
      const rolls = far > 120 && Math.random() < 0.5;
      // Whole turns only, so it ends on its feet.
      const spin = way * 360 * Math.max(1, Math.round(far / (Math.PI * home.width)));
      const steps = Math.max(2, Math.round(time / 210));
      const began = performance.now();
      const tick = (now: number) => {
        // Moved on to a page with a save bar: no strolling across that.
        if (workPage()) return goHome();
        const t = now - began;
        if (t < GET_UP_MS) {
          const k = Math.min(1, t / (GET_UP_MS * 0.55));
          const wobble = k === 1 ? Math.sin((t - GET_UP_MS * 0.55) / 45) * 5 : 0;
          place(turn + (upright - turn) * (1 - (1 - k) ** 3) + wobble);
        } else {
          const k = Math.min(1, (t - GET_UP_MS) / time);
          const eased = rolls ? (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2) : k;
          const stride = Math.sin(k * steps * Math.PI);
          pos = { x: from.x * (1 - eased), y: from.y * (1 - eased) - (rolls ? 0 : Math.abs(stride) * 7) };
          place(rolls ? spin * eased : stride * 9 + way * 3 * (1 - k));
          if (k === 1) return goHome(text);
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const fly = (vx: number, vy: number, text: string) => {
      flying = true;
      el.style.pointerEvents = "none";
      const began = performance.now();
      let last = began, turn = 0;
      const tick = (now: number) => {
        const dt = Math.min(32, now - last) / 1000;
        last = now;
        const l = limits();
        vy += 2200 * dt;
        pos.x += vx * dt; pos.y += vy * dt;
        if (pos.x < l.minX || pos.x > l.maxX) { pos.x = clamp(pos.x, l.minX, l.maxX); vx *= -0.75; }
        if (pos.y < l.minY) { pos.y = l.minY; vy *= -0.6; }
        if (pos.y > l.maxY) { pos.y = l.maxY; vy = now - began > FLIGHT_MS ? 0 : vy * -0.62; vx *= 0.8; }
        turn += vx * dt * 0.6;
        place(turn);
        const landed = pos.y >= l.maxY - 2 && Math.abs(vy) < 90;
        if (landed && (Math.abs(vx) < 60 || now - began > FLIGHT_MS)) return comeBack(turn, text);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const pat = () => {
      if (Date.now() - lastPat < 2500) return;
      lastPat = Date.now();
      setHearts(Date.now());
      react.current("cheer", pick(PATTED));
    };

    const down = (e: PointerEvent) => {
      swallowClick = false;
      if (flying || held || !e.isPrimary || e.button !== 0 || workPage()) return;
      const r = el.getBoundingClientRect();
      home = { left: r.left, top: r.top, width: r.width, height: r.height };
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, lifted: false, patted: false };
      trail = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
      rub.start(e.clientX);
    };
    const move = (e: PointerEvent) => {
      if (!held) {
        // A mouse stroking over Nexi, no button pressed.
        if (e.pointerType === "mouse" && !flying && el.contains(e.target as Node) && !workPage() && rub.move(e.clientX, e.timeStamp)) pat();
        return;
      }
      if (e.pointerId !== held.id) return;
      const dx = e.clientX - held.x, dy = e.clientY - held.y;
      held.far = Math.max(held.far, Math.hypot(dx, dy));
      if (!held.lifted && held.far > DRAG_START) {
        held.lifted = true;
        el.dataset.playing = "";
        try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      }
      if (rub.move(e.clientX, e.timeStamp) && held.far < RUB_AREA) { held.patted = true; pat(); }
      if (!held.lifted) return;
      trail = [...trail.filter((p) => e.timeStamp - p.t < 90), { x: e.clientX, y: e.clientY, t: e.timeStamp }];
      const l = limits();
      pos = { x: clamp(dx, l.minX, l.maxX), y: clamp(dy, l.minY, l.maxY) };
      place();
    };
    const up = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.id) return;
      const h = held;
      held = null;
      if (!h.lifted) return;
      swallowClick = true;
      if (e.type === "pointercancel" || h.patted) return goHome();
      const a = trail.find((p) => e.timeStamp - p.t < 90);
      const dt = a ? Math.max(16, e.timeStamp - a.t) / 1000 : 1;
      const vx = a ? clamp((e.clientX - a.x) / dt, -2400, 2400) : 0, vy = a ? clamp((e.clientY - a.y) / dt, -2400, 2400) : 0;
      const thrown = Math.hypot(vx, vy) > 350;
      if (!reducedMotion() && (thrown || Math.hypot(pos.x, pos.y) > 60)) fly(vx, vy, pick(thrown ? THROWN : DROPPED));
      else goHome(h.far > 60 ? pick(DROPPED) : undefined);
    };
    // Letting go after a throw is not a tap.
    const click = (e: MouseEvent) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } };

    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(homeTimer);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
    };
  }, []);

  return (
    <div ref={root} data-nexi-play="" className="relative cursor-grab touch-none select-none data-[playing]:cursor-grabbing" onDragStart={(e) => e.preventDefault()}>
      {children}
      {hearts > 0 && (
        <span key={hearts} aria-hidden className="pointer-events-none absolute inset-x-0 -top-1 flex justify-center gap-1">
          {[0, 1, 2].map((n) => <span key={n} className="hnx-heart opacity-0" style={{ animationDelay: `${n * 120}ms` }}><PixelIcon name="heart" className="size-4" /></span>)}
        </span>
      )}
    </div>
  );
}
