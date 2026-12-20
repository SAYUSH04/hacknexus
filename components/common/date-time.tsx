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
const getNoNow = () => null;

// True only after hydration. The server and the first browser render must
// produce identical text, and Intl output differs between Node and browsers
// (time zone, locale, even the space before "PM"), so until hydration dates
// use a fixed, hand-rolled format in India time (where the events run).
const noop = () => () => {};
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "Monday, 21 December" in India time: matches on server and browser. */
export function stableDayLabel(d: Date) {
  const ist = new Date(d.getTime() + 330 * 60_000);
  return `${WEEKDAYS[ist.getUTCDay()]}, ${ist.getUTCDate()} ${MONTHS_LONG[ist.getUTCMonth()]}`;
}
export function stableFormat(d: Date, format: keyof typeof formats) {
  const ist = new Date(d.getTime() + 330 * 60_000); // UTC+05:30, no DST
  const day = ist.getUTCDate(), mon = MONTHS[ist.getUTCMonth()], year = ist.getUTCFullYear();
  const h24 = ist.getUTCHours(), min = String(ist.getUTCMinutes()).padStart(2, "0");
  const time = `${h24 % 12 || 12}:${min} ${h24 < 12 ? "am" : "pm"}`;
  if (format === "date") return `${day} ${mon} ${year}`;
  if (format === "short") return `${day} ${mon}`;
  if (format === "time") return time;
  return `${day} ${mon} ${year}, ${time}`;
}

const formats = {
  date: { day: "numeric", month: "short", year: "numeric" },
  short: { day: "numeric", month: "short" },
  datetime: { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" },
  time: { hour: "numeric", minute: "2-digit" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/** Renders a date in the viewer's own time zone. */
export function DateTime({ value, format = "datetime" }: { value: Date | string | null | undefined; format?: keyof typeof formats }) {
  const hydrated = useHydrated();
  if (!value) return <span className="text-faint">—</span>;
  const d = new Date(value);
  return <time dateTime={d.toISOString()}>{hydrated ? d.toLocaleString(undefined, formats[format]) : stableFormat(d, format)}</time>;
}

export function RelativeTime({ value }: { value: Date | string }) {
  // No "now" on the server: it would differ from the browser's by the time the page arrives.
  const now = useSyncExternalStore(subscribe, getNow, getNoNow);
  const d = new Date(value);
  if (now === null) return <time dateTime={d.toISOString()}>{stableFormat(d, "datetime")}</time>;
  const diff = (d.getTime() - now) / 1000;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const abs = Math.abs(diff);
  const [n, unit]: [number, Intl.RelativeTimeFormatUnit] =
    abs < 60 ? [diff, "second"] : abs < 3600 ? [diff / 60, "minute"] : abs < 86400 ? [diff / 3600, "hour"] : abs < 86400 * 30 ? [diff / 86400, "day"] : [diff / (86400 * 30), "month"];
  return (
    <time dateTime={d.toISOString()} title={d.toLocaleString()}>
      {abs < 60 ? "just now" : rtf.format(Math.round(n), unit)}
    </time>
  );
}
