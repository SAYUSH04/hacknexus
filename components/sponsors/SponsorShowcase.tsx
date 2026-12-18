"use client";

import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn, humanize, initials } from "@/lib/utils";

export type ShowcaseSponsor = {
  id: string;
  tier: string;
  prize: string | null;
  challenge: string | null;
  perks: string | null;
  sponsor: { name: string; description: string | null; websiteUrl: string | null; logoUrl: string | null; brandColor: string | null };
};

const BIG = new Set(["TITLE", "PLATINUM"]);

function Logo({ s, size }: { s: ShowcaseSponsor["sponsor"]; size: "lg" | "sm" }) {
  const box = size === "lg" ? "h-14 w-14 text-base" : "h-9 w-9 text-xs";
  if (s.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={s.logoUrl} alt="" className={cn(box, "shrink-0 rounded-md border border-line bg-white object-contain p-1")} />;
  }
  return (
    <span className={cn(box, "flex shrink-0 items-center justify-center rounded-md font-semibold text-white")} style={{ background: s.brandColor ?? "#4b58c8" }}>
      {initials(s.name)}
    </span>
  );
}

/** Sponsors on the public event page, biggest tier first. Counts an anonymous view once it scrolls into sight. */
export function SponsorShowcase({ sponsors }: { sponsors: ShowcaseSponsor[] }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !sponsors.length) return;
    const ids = sponsors.map((s) => s.id);
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        fetch("/api/sponsor-engagement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }), keepalive: true }).catch(() => {});
      }
    }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [sponsors]);

  if (!sponsors.length) return null;
  const big = sponsors.filter((s) => BIG.has(s.tier));
  const rest = sponsors.filter((s) => !BIG.has(s.tier));
  const link = (s: ShowcaseSponsor) => (s.sponsor.websiteUrl ? `/api/sponsor-visit/${s.id}` : null);

  return (
    <section ref={ref}>
      <h2 className="mb-3 text-lg font-bold">Sponsors</h2>
      <div className="space-y-3">
        {big.map((s) => (
          <div key={s.id} className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="h-1" style={{ background: s.sponsor.brandColor ?? "var(--color-brand)" }} />
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
              <Logo s={s.sponsor} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[17px] font-semibold">{s.sponsor.name}</p>
                  <span className="rounded border border-frame/50 bg-butter px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-ink">{humanize(s.tier)} sponsor</span>
                </div>
                {s.sponsor.description && <p className="mt-1 text-sm text-muted">{s.sponsor.description}</p>}
                {(s.challenge || s.prize || s.perks) && (
                  <dl className="mt-3 grid gap-2 text-[13px] sm:grid-cols-[110px_1fr]">
                    {s.challenge && <><dt className="text-muted">Challenge</dt><dd className="prose-plain">{s.challenge}</dd></>}
                    {s.prize && <><dt className="text-muted">Prize</dt><dd className="font-medium">{s.prize}</dd></>}
                    {s.perks && <><dt className="text-muted">Perks</dt><dd>{s.perks}</dd></>}
                  </dl>
                )}
              </div>
              {link(s) && <a href={link(s)!} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand hover:underline">Visit <ArrowUpRight className="size-3.5" /></a>}
            </div>
          </div>
        ))}
        {rest.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {rest.map((s) => {
              const href = link(s);
              const body = (
                <>
                  <Logo s={s.sponsor} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{s.sponsor.name}</p>
                    <p className="truncate text-xs text-muted">{humanize(s.tier)}{s.prize ? ` · ${s.prize}` : ""}</p>
                  </div>
                </>
              );
              return href ? (
                <a key={s.id} href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 transition-colors hover:border-line-strong">{body}</a>
              ) : (
                <div key={s.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">{body}</div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
