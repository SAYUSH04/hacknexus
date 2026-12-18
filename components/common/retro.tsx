import * as React from "react";
import { cn } from "@/lib/utils";

const BAR = {
  periwinkle: "bg-brand-pastel",
  lime: "bg-lime",
  peach: "bg-peach",
  pink: "bg-pink",
  mint: "bg-mint",
  butter: "bg-butter",
  sky: "bg-sky",
  lilac: "bg-lilac",
} as const;
export type Pastel = keyof typeof BAR;

/** A small desktop-style window: pixel title bar, three bevelled buttons, content. */
export function Window({
  title,
  tone = "periwinkle",
  className,
  bodyClassName,
  children,
}: {
  title: string;
  tone?: Pastel;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("overflow-hidden rounded-lg border-[1.5px] border-frame bg-surface shadow-pop", className)}>
      <div className={cn("flex items-center justify-between gap-3 border-b-[1.5px] border-frame px-3 py-1.5", BAR[tone])}>
        <span className="truncate font-pixel text-[13px] text-ink">{title}</span>
        <span className="flex shrink-0 gap-1" aria-hidden>
          <span className="bevel grid size-[18px] place-items-end justify-center rounded-[3px] border border-frame bg-surface pb-[3px]"><span className="h-[2px] w-2 bg-ink" /></span>
          <span className="bevel grid size-[18px] place-items-center rounded-[3px] border border-frame bg-surface"><span className="size-2 border-[1.5px] border-ink" /></span>
          <span className="bevel grid size-[18px] place-items-center rounded-[3px] border border-frame bg-surface font-pixel text-[11px] leading-none text-ink">x</span>
        </span>
      </div>
      <div className={bodyClassName}>{children}</div>
    </div>
  );
}

/** Spiky starburst badge, like a sale sticker. */
export function Starburst({
  children,
  tone = "lime",
  points = 14,
  className,
}: {
  children?: React.ReactNode;
  tone?: Pastel;
  points?: number;
  className?: string;
}) {
  const fill = {
    periwinkle: "var(--color-brand-pastel)", lime: "var(--color-lime)", peach: "var(--color-peach)", pink: "var(--color-pink)",
    mint: "var(--color-mint)", butter: "var(--color-butter)", sky: "var(--color-sky)", lilac: "var(--color-lilac)",
  }[tone];
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 50 : 38;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`);
  }
  const path = pts.join(" ");
  return (
    <span className={cn("relative inline-grid place-items-center", className)}>
      <svg viewBox="-2 -2 104 104" className="absolute inset-0 size-full" aria-hidden>
        <polygon points={path} fill={fill} stroke="var(--color-frame)" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      {children != null && <span className="relative text-center font-display font-extrabold leading-none text-ink">{children}</span>}
    </span>
  );
}

/** A tilted label, like a sticker slapped on a laptop. */
export function Sticker({
  children,
  tone = "lime",
  tilt = -4,
  className,
}: {
  children: React.ReactNode;
  tone?: Pastel;
  tilt?: number;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-frame px-3 py-1 font-pixel text-[13px] text-ink shadow-[2px_2px_0_var(--color-shade)]", BAR[tone], className)}
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      {children}
    </span>
  );
}

/** Pixel-font eyebrow above headings, with a blinking block caret. */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("inline-flex items-center gap-1.5 font-pixel text-[13px] text-brand", className)}>
      <span aria-hidden>&gt;</span>
      {children}
      <span className="animate-blink inline-block h-3.5 w-2 bg-brand/70" aria-hidden />
    </p>
  );
}

/** Pixel-art 8-bit icons drawn on a grid, for decoration. */
export function PixelIcon({ name, className }: { name: "heart" | "star" | "check" | "folder" | "cursor"; className?: string }) {
  const art: Record<string, { rows: string[]; fill: string }> = {
    heart: { fill: "var(--color-pink)", rows: [".BB.BB.", "BWWBWWB", "BWWWWWB", ".BWWWB.", "..BWB..", "...B..."] },
    star: { fill: "var(--color-butter)", rows: ["....B....", "...BWB...", "BBBWWWBBB", "BWWWWWWWB", ".BWWWWWB.", "..BWWWB..", ".BWWBWWB.", "BBB...BBB"] },
    check: { fill: "var(--color-mint)", rows: [".......BB", "......BWB", "B....BWB.", "BB..BWB..", "BWBBWB...", ".BWWB....", "..BB....."] },
    folder: { fill: "var(--color-butter)", rows: ["BBB....", "BWWBBBB", "BWWWWWB", "BWWWWWB", "BWWWWWB", "BBBBBBB"] },
    cursor: { fill: "#fff", rows: ["B....", "BB...", "BWB..", "BWWB.", "BWWWB", "BWBBB", "BB..."] },
  };
  const { rows, fill } = art[name];
  const w = Math.max(...rows.map((r) => r.length));
  return (
    <svg viewBox={`0 0 ${w} ${rows.length}`} className={cn("size-6", className)} shapeRendering="crispEdges" aria-hidden>
      {rows.flatMap((r, y) =>
        [...r].map((c, x) =>
          c === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={c === "B" ? "var(--color-frame)" : fill} />,
        ),
      )}
    </svg>
  );
}
