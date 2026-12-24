import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { teamDeadline } from "@/lib/phase";
import { notify } from "@/services/notifications";

const HOUR = 60 * 60 * 1000;

/** Reminder kinds, checked from the latest to the earliest. */
const KINDS = [
  { kind: "1h", within: HOUR, title: (t: string) => `1 hour left to submit for ${t}` },
  { kind: "24h", within: 24 * HOUR, title: (t: string) => `24 hours left to submit for ${t}` },
] as const;

/**
 * Sends submission-deadline reminders to every team that hasn't made a final
 * submission yet: one 24 hours before and one 1 hour before.
 *
 * Safe to call as often as you like: a unique row per team and kind means
 * each reminder goes out once, even if two servers run this at the same time.
 * Returns how many teams were reminded.
 */
export async function sendDueReminders(now = new Date()) {
  const window = { gt: now, lte: new Date(now.getTime() + 24 * HOUR) };
  const candidates = await prisma.team.findMany({
    where: {
      hackathon: { status: "PUBLISHED" },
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
    const due = left > 0 ? KINDS.find((k) => left <= k.within) : undefined;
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
      link: `/my/events/${h.slug}`,
      email: true,
    });
    reminded++;
  }
  return reminded;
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
