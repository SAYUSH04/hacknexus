"use client";

import { useSyncExternalStore } from "react";

// A clock shared by every relative timestamp, ticking once a minute.
let nowSnapshot = Date.now();
function subscribe(cb: () => void) {
  nowSnapshot = Date.now();
  queueMicrotask(cb);
  const t = setInterval(() => {
    nowSnapshot = Date.now();
    cb();
  }, 60_000);
  return () => clearInterval(t);
}
const getNow = () => nowSnapshot;

const formats = {
  date: { day: "numeric", month: "short", year: "numeric" },
  short: { day: "numeric", month: "short" },
  datetime: { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" },
  time: { hour: "numeric", minute: "2-digit" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/** Renders a date in the viewer's own time zone. */
export function DateTime({ value, format = "datetime" }: { value: Date | string | null | undefined; format?: keyof typeof formats }) {
  if (!value) return <span className="text-faint">—</span>;
  const d = new Date(value);
  return (
    <time dateTime={d.toISOString()} suppressHydrationWarning>
      {d.toLocaleString(undefined, formats[format])}
    </time>
  );
}

export function RelativeTime({ value }: { value: Date | string }) {
  const now = useSyncExternalStore(subscribe, getNow, getNow);
  const d = new Date(value);
  const diff = (d.getTime() - now) / 1000;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const abs = Math.abs(diff);
  const [n, unit]: [number, Intl.RelativeTimeFormatUnit] =
    abs < 60 ? [diff, "second"] : abs < 3600 ? [diff / 60, "minute"] : abs < 86400 ? [diff / 3600, "hour"] : abs < 86400 * 30 ? [diff / 86400, "day"] : [diff / (86400 * 30), "month"];
  return (
    <time dateTime={d.toISOString()} suppressHydrationWarning title={d.toLocaleString()}>
      {abs < 60 ? "just now" : rtf.format(Math.round(n), unit)}
    </time>
  );
}
