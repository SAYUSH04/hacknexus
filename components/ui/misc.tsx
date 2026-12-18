import * as React from "react";
import { cn, initials } from "@/lib/utils";

export function Avatar({ name, className, size = "md" }: { name: string; className?: string; size?: "sm" | "md" | "lg" }) {
  // Stable hue from the name so each person keeps their colour.
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  const sizes = { sm: "size-6 text-[10px]", md: "size-8 text-xs", lg: "size-12 text-base" };
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full border font-semibold", sizes[size], className)}
      style={{ background: `hsl(${hue} 70% 89%)`, color: `hsl(${hue} 40% 26%)`, borderColor: `hsl(${hue} 30% 70%)` }}
    >
      {initials(name) || "?"}
    </span>
  );
}

export function Progress({ value, className, tone = "brand" }: { value: number; className?: string; tone?: "brand" | "ink" | "warning" }) {
  const v = Math.max(0, Math.min(100, value));
  // A retro "loading bar": chunky blocks inside an outlined track.
  const colors = { brand: "#8e9bf0", ink: "#6d7094", warning: "#e7b45a" };
  return (
    <div className={cn("h-2.5 w-full overflow-hidden rounded-[3px] border border-frame/40 bg-surface p-px", className)} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div
        className="h-full rounded-[1px] transition-all"
        style={{ width: `${v}%`, backgroundImage: `repeating-linear-gradient(90deg, ${colors[tone]} 0 6px, transparent 6px 8px)` }}
      />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-sunken", className)} />;
}

export function Separator({ className }: { className?: string }) {
  return <hr className={cn("border-line", className)} />;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line-strong bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted">{children}</kbd>;
}
