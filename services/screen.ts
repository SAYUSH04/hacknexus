import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { computeLeaderboard, getPublishedResults } from "./judging";

export type ScreenMode = "auto" | "message" | "problems" | "results";
export type ScreenState = {
  mode: ScreenMode;
  message: string | null;
  revealLimit: number;
  revealCount: number;
  updatedAt: string;
  /** Which published problem statements to show. Empty means all of them. */
  problemIds: string[];
  /** Alerts sent with problem statements: they never take over the screen, which shows the full text instead. */
  quietAnnouncementIds: string[];
};

const DEFAULT_STATE: ScreenState = { mode: "auto", message: null, revealLimit: 3, revealCount: 0, updatedAt: new Date(0).toISOString(), problemIds: [], quietAnnouncementIds: [] };

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function readState(json: Prisma.JsonValue | null): ScreenState {
  const o = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
  const mode = o.mode === "message" || o.mode === "problems" || o.mode === "results" ? o.mode : "auto";
  const limit = typeof o.revealLimit === "number" ? Math.min(20, Math.max(1, Math.floor(o.revealLimit))) : DEFAULT_STATE.revealLimit;
  // Can be more than the limit: teams tied for the last place are all revealed.
  const count = typeof o.revealCount === "number" ? Math.max(0, Math.floor(o.revealCount)) : 0;
  return {
    mode,
    message: typeof o.message === "string" ? o.message : null,
    revealLimit: limit,
    revealCount: count,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : DEFAULT_STATE.updatedAt,
    problemIds: strings(o.problemIds),
    quietAnnouncementIds: strings(o.quietAnnouncementIds),
  };
}

const newKey = () => randomBytes(18).toString("base64url");

function keyMatches(expected: string | null, given: string | null) {
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The projector link's secret, created on first use. */
export async function ensureDisplayKey(hackathonId: string) {
  const h = await prisma.hackathon.findUniqueOrThrow({ where: { id: hackathonId }, select: { displayKey: true } });
  if (h.displayKey) return h.displayKey;
  const key = newKey();
  await prisma.hackathon.update({ where: { id: hackathonId }, data: { displayKey: key } });
  return key;
}

/** The places to reveal. A tie for the last one keeps every team in it, so nobody is dropped without a word. */
export const topPlaces = <T extends { place: number }>(ranked: T[], limit: number) => ranked.filter((r) => r.place <= limit);

type Ranked = { place: number; title: string; team: string; track: string | null; score: number; award: string | null };

async function ranking(hackathonId: string, published: boolean): Promise<Ranked[]> {
  if (published) {
    const res = await getPublishedResults(hackathonId);
    return res.map((r) => ({ place: r.rank, title: r.submission.title, team: r.submission.team.name, track: r.submission.track?.name ?? null, score: r.score, award: r.award }));
  }
  const board = await computeLeaderboard(hackathonId);
  return board.filter((r) => r.evaluations > 0).map((r) => ({ place: r.rank, title: r.title, team: r.teamName, track: r.track, score: r.score, award: null }));
}

/** Admin controls. Returns the new state. */
export async function updateScreen(
  actor: CurrentUser,
  hackathonId: string,
  input: { action: "set-mode"; mode: "auto" | "message" | "results"; message?: string | null } | { action: "show-problems"; problemId: string | null } | { action: "reveal"; step: "next" | "prev" | "reset"; revealLimit?: number } | { action: "rotate-key" },
) {
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { screenState: true, resultsPublishedAt: true } });
  if (!h) throw notFound("Hackathon not found.");
  const state = readState(h.screenState);
  if (input.action === "rotate-key") {
    await prisma.hackathon.update({ where: { id: hackathonId }, data: { displayKey: newKey() } });
    await audit(actor.id, "screen.rotate-key", "Hackathon", hackathonId);
    return state;
  }
  if (input.action === "set-mode") {
    if (input.mode === "message" && !input.message?.trim()) throw badRequest("Write the message to show.");
    state.mode = input.mode;
    if (input.message !== undefined) state.message = input.message?.trim() || null;
  } else if (input.action === "show-problems") {
    const found = await prisma.problemStatement.count({ where: { hackathonId, ...(input.problemId ? { id: input.problemId } : {}) } });
    if (!found) throw badRequest("Publish the problem statement first.");
    state.mode = "problems";
    state.problemIds = input.problemId ? [input.problemId] : [];
  } else {
    if (input.revealLimit) state.revealLimit = Math.min(20, Math.max(1, input.revealLimit));
    const total = topPlaces(await ranking(hackathonId, !!h.resultsPublishedAt), state.revealLimit).length;
    if (input.step === "reset") state.revealCount = 0;
    else if (input.step === "prev") state.revealCount = Math.max(0, state.revealCount - 1);
    else {
      if (total === 0) throw badRequest("No scored projects to reveal yet.");
      state.revealCount = Math.min(total, state.revealCount + 1);
    }
    state.revealCount = Math.min(state.revealCount, total);
    state.mode = "results";
  }
  state.updatedAt = new Date().toISOString();
  await prisma.hackathon.update({ where: { id: hackathonId }, data: { screenState: state } });
  await audit(actor.id, "screen.update", "Hackathon", hackathonId, { ...input });
  return state;
}

/**
 * What the projector shows. Results are filtered on the server, so a place
 * that hasn't been revealed never reaches the venue screen's browser.
 * `access` is either a valid display key or an admin session.
 */
export async function screenData(slug: string, access: { key: string | null; admin: boolean }) {
  const h = await prisma.hackathon.findUnique({
    where: { slug },
    select: {
      id: true, title: true, tagline: true, slug: true, status: true, location: true, displayKey: true, screenState: true,
      registrationOpensAt: true, registrationClosesAt: true, startsAt: true, endsAt: true, submissionDeadline: true, resultsPublishedAt: true,
    },
  });
  if (!h || (!access.admin && !keyMatches(h.displayKey, access.key))) return null;
  const state = readState(h.screenState);
  const now = Date.now();

  const [announcements, teams, submitted, checkedIn, ranked, problems] = await Promise.all([
    prisma.announcement.findMany({ where: { hackathonId: h.id, audience: "EVERYONE" }, orderBy: { createdAt: "desc" }, take: 4, select: { id: true, title: true, body: true, urgent: true, createdAt: true } }),
    prisma.team.count({ where: { hackathonId: h.id } }),
    prisma.submission.count({ where: { hackathonId: h.id, status: "SUBMITTED" } }),
    prisma.attendance.groupBy({ by: ["userId"], where: { hackathonId: h.id, type: "CHECK_IN" } }).then((g) => g.length),
    state.mode === "results" ? ranking(h.id, !!h.resultsPublishedAt) : Promise.resolve([] as Ranked[]),
    state.mode === "problems"
      ? prisma.problemStatement.findMany({ where: { hackathonId: h.id }, orderBy: { order: "asc" }, select: { id: true, title: true, description: true, track: { select: { name: true } } } })
      : Promise.resolve([]),
  ]);
  // Numbered as on the event page, whichever ones are shown.
  const shown = problems
    .map((p, i) => ({ id: p.id, number: i + 1, title: p.title, description: p.description, track: p.track?.name ?? null }))
    .filter((p) => state.problemIds.length === 0 || state.problemIds.includes(p.id));

  let countdown: { label: string; target: string | null };
  if (h.resultsPublishedAt) countdown = { label: "Results are out", target: null };
  else if (now < h.startsAt.getTime()) countdown = { label: "Hacking starts in", target: h.startsAt.toISOString() };
  else if (now < h.submissionDeadline.getTime()) countdown = { label: "Submissions close in", target: h.submissionDeadline.toISOString() };
  else if (now < h.endsAt.getTime()) countdown = { label: "Event wraps up in", target: h.endsAt.toISOString() };
  else countdown = { label: "Judging in progress", target: null };

  // An urgent public notice takes over the screen for 15 minutes.
  const urgent = announcements.find((a) => a.urgent && !state.quietAnnouncementIds.includes(a.id) && now - a.createdAt.getTime() < 15 * 60_000) ?? null;

  const top = topPlaces(ranked, state.revealLimit).map((r, position) => ({ ...r, position }));
  // Reveal from the bottom of the top N up to first place.
  const revealed = top.slice(Math.max(0, top.length - state.revealCount)).reverse();

  return {
    serverTime: new Date().toISOString(),
    event: { title: h.title, tagline: h.tagline, slug: h.slug, location: h.location },
    // Deleted while it was on screen: go back to the countdown.
    mode: state.mode === "problems" && shown.length === 0 ? ("auto" as const) : state.mode,
    problems: shown,
    message: state.mode === "message" ? state.message : null,
    countdown,
    stats: { teams, submitted, checkedIn },
    announcements: announcements.map((a) => ({ id: a.id, title: a.title, body: a.body.slice(0, 280), urgent: a.urgent, createdAt: a.createdAt.toISOString() })),
    urgent: urgent ? { id: urgent.id, title: urgent.title, body: urgent.body.slice(0, 400) } : null,
    reveal: { total: top.length, revealed, provisional: !h.resultsPublishedAt, done: top.length > 0 && revealed.length === top.length },
    updatedAt: state.updatedAt,
  };
}

export type ScreenData = NonNullable<Awaited<ReturnType<typeof screenData>>>;
