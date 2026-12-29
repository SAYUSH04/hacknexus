import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { teamDeadline } from "@/lib/phase";
import { audit } from "@/lib/audit";
import { AppError, badRequest, notFound } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import type { CurrentUser } from "@/lib/auth/session";
import { notify } from "@/services/notifications";

const HOUR = 60 * 60 * 1000;

/** Reminder kinds, checked from the latest to the earliest. `over`: with less time left than this, the title would be wrong. */
const KINDS = [
  { kind: "1h", within: HOUR, over: 0, title: (t: string) => `1 hour left to submit for ${t}` },
  { kind: "24h", within: 24 * HOUR, over: 20 * HOUR, title: (t: string) => `24 hours left to submit for ${t}` },
] as const;

/**
 * Sends submission-deadline reminders to every team that hasn't made a final
 * submission yet: one 24 hours before and one 1 hour before. Nothing goes out
 * before the event starts, so a one-day event only gets the 1-hour one.
 *
 * Safe to call as often as you like: a unique row per team and kind means
 * each reminder goes out once, even if two servers run this at the same time.
 * Returns how many teams were reminded.
 */
export async function sendDueReminders(now = new Date()) {
  const window = { gt: now, lte: new Date(now.getTime() + 24 * HOUR) };
  const candidates = await prisma.team.findMany({
    where: {
      hackathon: { status: "PUBLISHED", startsAt: { lte: now } },
      // Teams with extra time have their own deadline.
      AND: [
        { OR: [{ hackathon: { submissionDeadline: window } }, { extendedUntil: window }] },
        { OR: [{ submission: null }, { submission: { status: "DRAFT" } }] },
      ],
    },
    select: {
      id: true,
      extendedUntil: true,
      reminders: { select: { kind: true } },
      submission: { select: { id: true } },
      members: { select: { userId: true } },
      hackathon: { select: { title: true, slug: true, submissionDeadline: true, resultsPublishedAt: true } },
    },
  });

  let reminded = 0;
  for (const team of candidates) {
    const h = team.hackathon;
    const left = teamDeadline(h, team).getTime() - now.getTime();
    // Only the most urgent kind that applies: a team first seen 30 minutes
    // before the deadline gets the 1-hour reminder, not both.
    const due = KINDS.find((k) => left > k.over && left <= k.within);
    if (!due || team.reminders.some((r) => r.kind === due.kind)) continue;

    try {
      await prisma.submissionReminder.create({ data: { teamId: team.id, kind: due.kind } });
    } catch (e) {
      // Another server already sent this one.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
    const memberIds = team.members.map((m) => m.userId);
    if (memberIds.length === 0) continue;
    await notify(memberIds, {
      type: "SUBMISSION",
      title: due.title(h.title),
      body: team.submission
        ? "Your project is still a draft. Submit it as final before the deadline so judges can see it."
        : "Your team hasn't started a submission yet. Add your project before the deadline.",
      link: `/teams/${team.id}/submission`,
      email: true,
      push: true,
    });
    reminded++;
  }
  return reminded;
}

/** The organiser's "Remind them now": every team that can still submit and hasn't. Returns how many teams were told. */
export async function remindUnsubmitted(actor: CurrentUser, hackathonId: string, now = new Date()) {
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { status: true, title: true, startsAt: true, submissionDeadline: true, resultsPublishedAt: true } });
  if (!h) throw notFound("Hackathon not found.");
  if (h.status !== "PUBLISHED" || now < h.startsAt) throw badRequest("Teams can't submit yet, so there's nothing to remind them about.");
  const teams = (await prisma.team.findMany({
    where: { hackathonId, OR: [{ submission: null }, { submission: { status: "DRAFT" } }] },
    select: { id: true, extendedUntil: true, submission: { select: { id: true } }, members: { select: { userId: true } } },
  })).filter((t) => t.members.length && teamDeadline(h, t) > now);
  if (!teams.length) throw badRequest("No team that can still submit is missing.");
  await rateLimit(`remind:${hackathonId}`, 1, 5 * 60 * 1000).catch((e) => {
    throw e instanceof AppError ? badRequest("Teams were reminded less than 5 minutes ago. Give them a moment.") : e;
  });
  for (const t of teams) {
    const minutes = Math.max(1, Math.round((teamDeadline(h, t).getTime() - now.getTime()) / 60_000));
    const left = minutes < 90 ? `${minutes} minute${minutes === 1 ? "" : "s"}` : `${Math.round(minutes / 60)} hours`;
    await notify(t.members.map((m) => m.userId), {
      type: "SUBMISSION",
      title: `Submit your project: ${left} left`,
      body: t.submission ? "It's still a draft, and a draft doesn't count. Open it and press Submit project." : "You haven't started your submission. A title, a description and your links are enough.",
      link: `/teams/${t.id}/submission`,
      push: true,
    });
  }
  await audit(actor.id, "submissions.remind", "Hackathon", hackathonId, { teams: teams.length });
  return teams.length;
}

// Throttle for the "piggyback" trigger: at most one check per server every 5 minutes.
let lastRun = 0;

/**
 * Called from busy endpoints (the notification stream every open tab keeps
 * alive) so reminders go out on time without a frequent cron job.
 */
export function maybeSendReminders() {
  const now = Date.now();
  if (now - lastRun < 5 * 60 * 1000) return;
  lastRun = now;
  sendDueReminders().catch((e) => console.error("[reminders] failed", e));
}
