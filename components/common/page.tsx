import * as React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Mascot } from "@/components/common/mascot";

export function PageHeader({
  title,
  description,
  actions,
  back,
  eyebrow,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  eyebrow?: React.ReactNode;
}) {
  return (
    <div className="mb-7">
      {back && (
        <Link href={back.href} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink">
          <ChevronLeft className="size-3.5" /> {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
          <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-surface/60 px-6 py-12 text-center", className)}>
      <div className="relative mb-3">
        <Mascot mood="think" className="size-20" />
        {Icon && (
          <span className="absolute -bottom-1 -right-2 flex size-7 items-center justify-center rounded-md border-[1.5px] border-frame/70 bg-lilac text-ink-2 shadow-[2px_2px_0_var(--color-shade)]">
            <Icon className="size-3.5" />
          </span>
        )}
      </div>
      <p className="text-sm font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const STAT_TILES = ["bg-brand-pastel", "bg-pink", "bg-mint", "bg-butter", "bg-peach", "bg-lime", "bg-sky", "bg-lilac"];
function tileOf(label: string) {
  let n = 0;
  for (const c of label) n = (n * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(n) % STAT_TILES.length;
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  href?: string;
}) {
  const body = (
    <div className="flex h-full flex-col rounded-lg border-[1.5px] border-frame/85 bg-surface p-4 shadow-card transition-transform hover:-translate-y-0.5">
      <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-muted">
        <span>{label}</span>
        {Icon && (
          <span className={cn("grid size-7 place-items-center rounded-md border border-frame/50 text-ink-2", STAT_TILES[tileOf(label)])}>
            <Icon className="size-3.5" />
          </span>
        )}
      </div>
      <div className="mt-3 font-display text-[30px] font-extrabold leading-none tracking-tight text-ink tabular">{value}</div>
      {hint && <div className="mt-2 text-xs text-muted">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Section({ title, description, actions, children, className, "data-tour": tour }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; "data-tour"?: string }) {
  return (
    <section data-tour={tour} className={cn("mb-8", className)}>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-bold text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function SubNav({ items, active }: { items: { href: string; label: string; count?: number }[]; active: string }) {
  return (
    <nav className="-mx-1 mb-6 flex gap-1 overflow-x-auto border-b-[1.5px] border-frame/25 px-1">
      {items.map((i) => {
        const on = i.href === active;
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              "relative -mb-[1.5px] whitespace-nowrap rounded-t-md border-[1.5px] px-3 py-2 text-[13px] font-medium transition-colors",
              on ? "border-frame/60 border-b-canvas bg-canvas font-semibold text-ink" : "border-transparent text-muted hover:bg-sunken hover:text-ink",
            )}
          >
            {i.label}
            {i.count != null && <span className="ml-1.5 rounded-full bg-sunken px-1.5 py-px text-[11px] text-muted tabular">{i.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function DefinitionList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[160px_1fr]">
      {items.map((i) => (
        <React.Fragment key={i.label}>
          <dt className="text-muted">{i.label}</dt>
          <dd className="text-ink">{i.value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
