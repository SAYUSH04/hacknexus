import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 34" className={cn("size-7", className)} aria-hidden>
      <rect x="3" y="3" width="30" height="30" rx="7" fill="var(--color-shade)" />
      <rect x="1" y="1" width="30" height="30" rx="7" fill="var(--color-brand-pastel)" stroke="var(--color-frame)" strokeWidth="1.6" />
      <path d="M9 23V9h3.2l7.6 9.2V9H23v14h-3.2L12.2 13.8V23z" fill="var(--color-ink)" />
      <circle cx="26" cy="6.5" r="3.6" fill="var(--color-lime)" stroke="var(--color-frame)" strokeWidth="1.4" />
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
