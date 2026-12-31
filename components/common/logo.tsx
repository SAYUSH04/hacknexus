import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Nexi's head with the HackNexus N as its eyes and the lime "live" dot on its
 * antenna. The tab, home screen and notification icons are drawn by
 * scripts/make-icons.mjs; keep the two in step.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 34" className={cn("size-8", className)} aria-hidden>
      <path d="M17 9V6" stroke="var(--color-frame)" strokeWidth="2.2" />
      {/* The dot keeps its bright lime in dark mode, so it still looks switched on. */}
      <circle cx="17" cy="4.2" r="3.3" fill="#dcf3a6" stroke="var(--color-frame)" strokeWidth="1.6" />
      <rect x="1.5" y="8.5" width="31" height="24.5" rx="7.5" fill="var(--color-brand-pastel)" stroke="var(--color-frame)" strokeWidth="1.8" />
      <rect x="5" y="12" width="24" height="17.5" rx="4.5" fill="var(--color-surface)" />
      <path d="M10.5 23V13.8h3.2l6.6 5.6v-5.6h3.2V23h-3.2l-6.6-5.6V23z" fill="var(--color-ink)" />
      <path d="M13.6 25.3q3.4 2.6 6.8 0" fill="none" stroke="var(--color-ink)" strokeWidth="1.7" strokeLinecap="round" />
      <ellipse cx="7.9" cy="24" rx="1.5" ry="1.1" fill="var(--color-pink)" />
      <ellipse cx="26.1" cy="24" rx="1.5" ry="1.1" fill="var(--color-pink)" />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; invert?: boolean; className?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 text-ink", className)}>
      <LogoMark />
      <span className="font-display text-[17px] font-extrabold tracking-tight">HackNexus</span>
    </Link>
  );
}
