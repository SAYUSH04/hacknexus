"use client";

import { useSyncExternalStore } from "react";
import { MapPin } from "lucide-react";
import { cn, humanize } from "@/lib/utils";
import { stableDayLabel, stableFormat } from "@/components/common/date-time";

export type ScheduleEntry = {
  id: string;
  title: string;
  description: string | null;
  kind: string;
  location: string | null;
  startsAt: string | Date;
  endsAt: string | Date | null;
};

const KIND_STYLE: Record<string, string> = {
  CEREMONY: "bg-lilac text-ink",
  WORKSHOP: "bg-info-soft text-info",
  MEAL: "bg-warning-soft text-warning",
  MENTORING: "bg-brand-soft text-brand-ink",
  DEADLINE: "bg-danger-soft text-danger",
  JUDGING: "bg-info-soft text-info",
  SOCIAL: "bg-success-soft text-success",
  OTHER: "bg-sunken text-ink-2",
};

let now = Date.now();
const sub = (cb: () => void) => {
  const t = setInterval(() => {
    now = Date.now();
    cb();
  }, 60_000);
  return () => clearInterval(t);
};

// Before hydration (no clock yet) use a fixed format so server and browser HTML match.
const time = (d: Date, hydrated: boolean) => (hydrated ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : stableFormat(d, "time"));

/** The agenda grouped by day, in the viewer's own time zone. Marks what's on now. */
export function ScheduleTimeline({ items, compact = false, actions }: { items: ScheduleEntry[]; compact?: boolean; actions?: (item: ScheduleEntry) => React.ReactNode }) {
  const current = useSyncExternalStore(sub, () => now, () => 0);
  const days = new Map<string, ScheduleEntry[]>();
  for (const i of items) {
    const key = current ? new Date(i.startsAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) : stableDayLabel(new Date(i.startsAt));
    days.set(key, [...(days.get(key) ?? []), i]);
  }
  return (
    <div className="space-y-6">
      {[...days].map(([day, list]) => (
        <div key={day}>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted" suppressHydrationWarning>{day}</p>
          <ol className="relative space-y-0 border-l border-line pl-5">
            {list.map((i) => {
              const s = new Date(i.startsAt);
              const e = i.endsAt ? new Date(i.endsAt) : null;
              const live = current > 0 && s.getTime() <= current && (e ? e.getTime() > current : current - s.getTime() < 15 * 60_000);
              const past = current > 0 && !live && (e ?? s).getTime() < current;
              return (
                <li key={i.id} className={cn("relative pb-4 last:pb-0", past && "opacity-55")}>
                  <span className={cn("absolute -left-[25px] top-1.5 size-2.5 rounded-full border-2 border-canvas", live ? "bg-danger" : "bg-line-strong")} />
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
                      <span className="shrink-0 whitespace-nowrap text-[13px] tabular text-muted sm:w-[136px]" suppressHydrationWarning>
                        {time(s, current !== 0)}{e ? `–${time(e, current !== 0)}` : ""}
                      </span>
                      <span className="font-medium">{i.title}</span>
                      {live && <span className="rounded bg-danger px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-white">Now</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", KIND_STYLE[i.kind] ?? KIND_STYLE.OTHER)}>{humanize(i.kind)}</span>
                      {actions?.(i)}
                    </div>
                  </div>
                  {!compact && (i.location || i.description) && (
                    <div className="mt-0.5 text-[13px] text-muted sm:ml-[146px]">
                      {i.location && <span className="mr-3 inline-flex items-center gap-1"><MapPin className="size-3" />{i.location}</span>}
                      {i.description}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}
