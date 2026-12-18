import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <path d="M9 23V9h3.2l7.6 9.2V9H23v14h-3.2L12.2 13.8V23z" fill="var(--logo-fg, #fff)" />
      <circle cx="24.5" cy="7.5" r="3" fill="#2bd4a4" />
    </svg>
  );
}

export function Logo({ href = "/", invert = false, className }: { href?: string; invert?: boolean; className?: string }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", invert ? "text-white" : "text-ink", className)}
      style={invert ? ({ ["--logo-fg" as string]: "#15171a" } as React.CSSProperties) : undefined}
    >
      <LogoMark className={invert ? "text-white" : "text-ink"} />
      <span className="text-[15px]">HackNexus</span>
    </Link>
  );
}
