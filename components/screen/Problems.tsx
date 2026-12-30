"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Window } from "@/components/common/retro";
import { cn } from "@/lib/utils";

type Problem = { id: string; number: number; title: string; description: string; track: string | null };

/** Largest and smallest text size, in vw. Below the smallest, the back row can't read it, so the text continues on another page. */
const BIGGEST = 3.4;
const SMALLEST = 1.8;
const GAP = 64;

/** Reading time for one page: about 15 characters a second, between 15 and 60 seconds. */
const pageTime = (chars: number, pages: number) => Math.min(60, Math.max(15, chars / pages / 15)) * 1000;

/**
 * Problem statements on the projector, one at a time. The text is as large as
 * fits. Long ones are split into pages, and pages and statements turn by
 * themselves. The arrow keys turn them by hand.
 */
export function Problems({ problems }: { problems: Problem[] }) {
  const [at, setAt] = useState({ problem: 0, page: 0 });
  const [pages, setPages] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const current = problems[at.problem] ?? problems[0]!;

  useLayoutEffect(() => {
    const el = text.current;
    const frame = box.current;
    if (!el || !frame) return;
    const fit = () => {
      // Columns as wide as the box: text that doesn't fit flows into the next one, which is the next page.
      const count = () => Math.max(1, Math.round((el.scrollWidth + GAP) / (el.clientWidth + GAP)));
      let size = BIGGEST;
      el.style.fontSize = `${size}vw`;
      while (count() > 1 && size > SMALLEST) {
        size = Math.max(SMALLEST, size - 0.1);
        el.style.fontSize = `${size}vw`;
      }
      const n = count();
      setPages(n);
      setAt((a) => (a.page >= n ? { ...a, page: n - 1 } : a));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(frame);
    // The web font may arrive after the first measurement and take more room.
    let on = true;
    void document.fonts.ready.then(() => on && fit());
    return () => {
      on = false;
      watch.disconnect();
    };
  }, [current.id, current.title, current.description]);

  const several = pages > 1 || problems.length > 1;
  useEffect(() => {
    if (!several) return;
    const turn = (by: 1 | -1) =>
      setAt((a) => {
        const page = a.page + by;
        if (page >= 0 && page < pages) return { ...a, page };
        return { problem: (a.problem + by + problems.length) % problems.length, page: 0 };
      });
    const t = setTimeout(() => turn(1), pageTime(current.description.length, pages));
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown") turn(1);
      if (e.key === "ArrowLeft" || e.key === "PageUp") turn(-1);
    };
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", key);
    };
  }, [at, several, pages, problems.length, current.description.length]);

  return (
    <Window
      title={problems.length > 1 ? `problem_${String(current.number).padStart(2, "0")}.txt` : "problem_statement.txt"}
      tone="sky"
      className="flex h-full flex-col shadow-[0.5vw_0.5vw_0_var(--color-frame)]"
      bodyClassName="flex min-h-0 flex-1 flex-col px-[3vw] py-[1.8vw]"
    >
      <div className="flex shrink-0 items-start justify-between gap-[2vw]">
        <h1 className="font-display text-[clamp(28px,3.6vw,96px)] font-extrabold leading-[1.05] tracking-tight [overflow-wrap:anywhere]">{current.title}</h1>
        {current.track && <span className="shrink-0 rounded-full border-[1.5px] border-frame bg-butter px-[1vw] py-[0.3vw] font-pixel text-[clamp(12px,1.1vw,24px)]">{current.track}</span>}
      </div>
      <div ref={box} className="mt-[1.4vw] min-h-0 flex-1 overflow-hidden">
        <div
          ref={text}
          data-testid="problem-text"
          className="h-full whitespace-pre-wrap leading-[1.4] text-ink-2 [overflow-wrap:anywhere]"
          style={{ columnWidth: "100vw", columnGap: GAP, columnFill: "auto", transform: `translateX(calc(${-at.page} * (100% + ${GAP}px)))` }}
        >
          {current.description}
        </div>
      </div>
      {several && (
        <div className="mt-[1vw] flex shrink-0 items-center justify-between font-pixel text-[clamp(12px,1.1vw,24px)] text-muted">
          <span>{problems.length > 1 && `Problem ${at.problem + 1} of ${problems.length}`}</span>
          {pages > 1 && (
            <span className="flex items-center gap-[0.6vw]">
              Page {at.page + 1} of {pages}
              {Array.from({ length: pages }, (_, i) => <span key={i} className={cn("size-[0.7vw] rounded-full border border-frame", i === at.page ? "bg-brand" : "bg-surface")} />)}
            </span>
          )}
        </div>
      )}
    </Window>
  );
}
