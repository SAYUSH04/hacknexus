/**
 * What an entry ticket says and which colours it uses, shared by the ticket on
 * the website and the one in the PDF, so both always show the same thing.
 */

export type TicketEvent = { title: string; startsAt: Date; endsAt: Date; location: string | null; mode: "ONLINE" | "IN_PERSON" | "HYBRID" };
export type TicketInfo = { event: string; date: string; time: string; venue: string | null };

/** A ticket is a printed thing: the same light colours in dark mode, so the code always scans. */
export const TICKET = {
  ink: "#23263f",
  frame: "#3a3d5c",
  muted: "#646884",
  line: "#c3c1d6",
  paper: "#ffffff",
  header: "#cdd4ff",
  accent: "#dcf3a6",
  /** The band of colour blocks under the event name. */
  band: ["#ffdcc8", "#fad6ea", "#fff0b8", "#cdeedd", "#d3e8ff", "#e5dcfb"],
  shade: "#d9dcf6",
  canvas: "#f7f6fb",
} as const;

/** What the desk's scanner reads. Changing this breaks every ticket already handed out. */
export const ticketQr = (code: string) => `hnx:${code}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** India time (UTC+05:30, no daylight saving), read with the getUTC… methods. */
const ist = (d: Date) => new Date(d.getTime() + 330 * 60_000);

/** "Thu, 31 Dec 2026" and "31 Dec", in India time. */
function stableDate(d: Date) {
  const t = ist(d), short = `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`, year = t.getUTCFullYear();
  return { short, year, full: `${DAYS[t.getUTCDay()]}, ${short} ${year}` };
}

/** "8:30 am", in India time. */
function stableTime(d: Date) {
  const t = ist(d), h = t.getUTCHours();
  return `${h % 12 || 12}:${String(t.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Dates and times are the venue's (India time), whatever phone the ticket is opened on. */
export function ticketInfo(h: TicketEvent): TicketInfo {
  const from = stableDate(h.startsAt), to = stableDate(h.endsAt);
  const oneDay = from.full === to.full;
  return {
    event: h.title,
    date: oneDay ? from.full : `${from.short} to ${to.short} ${to.year}`,
    time: oneDay ? `${stableTime(h.startsAt)} to ${stableTime(h.endsAt)}` : `Starts ${stableTime(h.startsAt)}`,
    venue: h.location?.replace(/\s+/g, " ").trim() || (h.mode === "ONLINE" ? "Online" : null),
  };
}
