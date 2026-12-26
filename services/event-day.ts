import "server-only";
import { prisma } from "@/lib/prisma";
import { teamDeadline } from "@/lib/phase";
import { sheetProgress } from "./score-sheets";

/**
 * "What needs me now" for the organiser: one short list that changes with the
 * event, from setting up to handing out certificates. Each entry names who or
 * what is missing and links to where it's fixed.
 */
export type Todo = {
  key: string;
  /** now: someone is waiting. soon: do it before the next step. info: good to know. done: nothing left, go ahead. */
  tone: "now" | "soon" | "info" | "done";
  title: string;
  detail?: string;
  href: string;
  /** What the link does, e.g. "Open help requests". */
  action: string;
  /** Shows the button that reminds every team that hasn't submitted. */
  remind?: boolean;
};

const HOUR = 3_600_000;
const HELP_WAIT_MS = 5 * 60_000;
/** Drafts and missing submissions turn from "good to know" to urgent this long before the deadline. */
const CLOSE_MS = 2 * HOUR;

const names = (list: string[], max = 6) => (list.length > max ? `${list.slice(0, max).join(", ")} and ${list.length - max} more` : list.join(", "));
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export async function eventTodos(hackathonId: string, now = new Date()): Promise<Todo[]> {
  const base = `/admin/hackathons/${hackathonId}`;
  const h = await prisma.hackathon.findUnique({
    where: { id: hackathonId },
    select: {
      status: true, startsAt: true, submissionDeadline: true, resultsPublishedAt: true, minTeamSize: true,
      _count: { select: { criteria: true, certificates: true, scoreSheetBatches: true, registrations: { where: { status: "PENDING" } } } },
      staff: { where: { role: { in: ["JUDGE", "VOLUNTEER"] } }, select: { role: true, user: { select: { name: true, mustChangePassword: true } } } },
      helpRequests: { where: { status: "OPEN" }, orderBy: { createdAt: "asc" }, select: { title: true, location: true, createdAt: true } },
      teams: {
        orderBy: { name: "asc" },
        select: {
          name: true, oneLogin: true, extendedUntil: true,
          leader: { select: { mustChangePassword: true } },
          _count: { select: { members: true } },
          submission: {
            select: {
              title: true, status: true, submittedAt: true,
              evaluations: { select: { status: true, judge: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  if (!h || h.status === "ARCHIVED") return [];
  const list: Todo[] = [];
  const add = (t: Todo) => list.push(t);

  if (h.resultsPublishedAt) {
    if (!h._count.certificates) add({ key: "certificates", tone: "soon", title: "Issue certificates", detail: "Results are out. Certificates go to everyone who was checked in.", href: `${base}/certificates`, action: "Open Certificates" });
    else add({ key: "finished", tone: "done", title: "Results and certificates are out", detail: "Download one last backup below and keep it somewhere safe.", href: `${base}/certificates`, action: "See certificates" });
    return list;
  }

  // ── People waiting right now ─────────────────────────────────────────
  const waiting = h.helpRequests.filter((r) => now.getTime() - r.createdAt.getTime() >= HELP_WAIT_MS);
  if (waiting.length) {
    add({
      key: "help", tone: "now", title: `${n(waiting.length, "help request")} nobody has taken for 5 minutes or more`,
      detail: names(waiting.map((r) => r.title + (r.location ? ` (${r.location})` : "")), 3), href: `${base}/operations#help`, action: "Open help requests",
    });
  }
  if (h._count.registrations) add({ key: "pending", tone: "now", title: `${n(h._count.registrations, "registration")} waiting for your answer`, href: `${base}/registrations?status=PENDING`, action: "Review them" });

  // ── Setting up ───────────────────────────────────────────────────────
  const judges = h.staff.filter((s) => s.role === "JUDGE");
  const volunteers = h.staff.filter((s) => s.role === "VOLUNTEER");
  const setUp = h.status !== "COMPLETED"; // too late to prepare an event that is over
  if (h.status === "DRAFT") add({ key: "publish", tone: "soon", title: "Publish the event", detail: "It's a draft, so nobody else can see it or sign up yet. The Publish button is at the top of this page.", href: `${base}/edit`, action: "Check the details first" });
  if (setUp && !h._count.criteria) add({ key: "criteria", tone: "soon", title: "Add judging criteria", detail: "Judges have nothing to score without them.", href: `${base}/setup`, action: "Add criteria" });
  if (setUp && !h.teams.length) add({ key: "teams", tone: "soon", title: "Add your teams", detail: "Make one login per team, or import a Google Form.", href: `${base}/teams`, action: "Open Teams" });
  if (setUp && !volunteers.length) add({ key: "volunteers", tone: "soon", title: "Add volunteers", detail: "Until then nobody hears about help requests.", href: `${base}/people`, action: "Open People" });
  if (setUp && !judges.length && !h._count.scoreSheetBatches) add({ key: "judges", tone: "soon", title: "Add judges", detail: "Make accounts for judging on screen, or print score sheets for paper.", href: `${base}/people`, action: "Open People" });

  // ── Teams, until their deadline ──────────────────────────────────────
  const open = h.status === "PUBLISHED" ? h.teams.filter((t) => teamDeadline(h, t) > now) : [];
  const small = open.filter((t) => t._count.members < h.minTeamSize && t.submission?.status !== "SUBMITTED");
  const started = now >= h.startsAt;
  if (small.length) {
    add({
      key: "small", tone: started ? "now" : "info", title: `${n(small.length, "team")} can't submit yet: too few teammates`,
      detail: `${names(small.map((t) => t.name))}. Teams need at least ${h.minTeamSize} people. The lead adds them, or lower the minimum in Details.`, href: `${base}/teams`, action: "Open Teams",
    });
  }
  const missing = started ? open.filter((t) => t.submission?.status !== "SUBMITTED") : [];
  if (missing.length) {
    const drafts = missing.filter((t) => t.submission).map((t) => t.name);
    const nothing = missing.filter((t) => !t.submission).map((t) => t.name);
    const nearest = Math.min(...missing.map((t) => teamDeadline(h, t).getTime()));
    add({
      key: "missing", tone: nearest - now.getTime() <= CLOSE_MS ? "now" : "info",
      title: `${missing.length} of ${n(h.teams.length, "team")} ${missing.length === 1 ? "hasn't" : "haven't"} submitted`,
      detail: [drafts.length && `Only a draft: ${names(drafts)}`, nothing.length && `Nothing yet: ${names(nothing)}`].filter(Boolean).join(". "),
      href: `${base}/submissions`, action: "Open Submissions", remind: true,
    });
  }
  const notIn = (h.status === "PUBLISHED" ? [
    ...h.teams.filter((t) => t.oneLogin && t.leader.mustChangePassword).map((t) => t.name),
    ...h.staff.filter((s) => s.user.mustChangePassword && (s.role === "VOLUNTEER" || !h._count.scoreSheetBatches)).map((s) => s.user.name),
  ] : []);
  if (notIn.length && now < h.submissionDeadline) add({ key: "signin", tone: started ? "soon" : "info", title: `${n(notIn.length, "login")} not used yet`, detail: names(notIn, 12), href: `${base}/teams`, action: "Open Teams" });

  // ── Judging, once nobody can submit any more ─────────────────────────
  if ((h.status === "PUBLISHED" || h.status === "COMPLETED") && h.teams.length && !open.length) {
    const projects = h.teams.filter((t) => t.submission?.status === "SUBMITTED");
    const late = h.teams.filter((t) => t.submission?.status !== "SUBMITTED").map((t) => t.name);
    const before = list.length;
    if (late.length) add({ key: "late", tone: "soon", title: `${n(late.length, "team")} never submitted`, detail: `${names(late)}. Give extra time, or judge them on paper.`, href: `${base}/teams`, action: "Give extra time" });
    const unscored = projects.filter((t) => !t.submission!.evaluations.some((e) => e.status === "SUBMITTED")).map((t) => t.name);
    if (unscored.length) add({ key: "unscored", tone: "soon", title: `${n(unscored.length, "project")} without a score`, detail: names(unscored), href: `${base}/judging`, action: "Open judging" });
    const drafts = projects.flatMap((t) => t.submission!.evaluations.filter((e) => e.status === "DRAFT").map((e) => `${e.judge.name} for ${t.name}`));
    if (drafts.length) add({ key: "drafts", tone: "soon", title: `${n(drafts.length, "scorecard")} started but not submitted`, detail: `${names(drafts, 4)}. They don't count until the judge presses Submit evaluation.`, href: `${base}/judging`, action: "Open judging" });
    const paper = h._count.scoreSheetBatches ? await sheetProgress(hackathonId) : { saved: 0, expected: 0 };
    if (paper.expected > paper.saved) add({ key: "paper", tone: "soon", title: `${n(paper.expected - paper.saved, "paper score sheet")} still to upload`, href: `${base}/judging/paper`, action: "Upload sheets" });
    const counts = projects.map((t) => t.submission!.evaluations.filter((e) => e.status === "SUBMITTED").length);
    if (projects.length && list.length === before) {
      const uneven = Math.min(...counts) !== Math.max(...counts);
      add({
        key: "ready", tone: "done", title: "Every project is scored",
        detail: uneven ? `Some have ${Math.min(...counts)} and others ${Math.max(...counts)} scores. If that's expected, check the ranking and publish.` : `${n(counts[0]!, "score")} each. Check the ranking, then publish.`,
        href: `${base}/judging`, action: "Review and publish",
      });
    }
  }
  const order = { now: 0, soon: 1, done: 2, info: 3 };
  return list.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** Teams without a final submission, for the Submissions page. */
export async function unsubmittedTeams(hackathonId: string, now = new Date()) {
  const h = await prisma.hackathon.findUniqueOrThrow({ where: { id: hackathonId }, select: { status: true, startsAt: true, submissionDeadline: true, resultsPublishedAt: true } });
  const teams = await prisma.team.findMany({
    where: { hackathonId, OR: [{ submission: null }, { submission: { status: "DRAFT" } }] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, extendedUntil: true, submission: { select: { id: true } } },
  });
  const list = teams.map((t) => ({ id: t.id, name: t.name, draft: !!t.submission, open: teamDeadline(h, t) > now }));
  return { teams: list, canRemind: h.status === "PUBLISHED" && now >= h.startsAt && list.some((t) => t.open) };
}
