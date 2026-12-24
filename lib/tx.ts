import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Runs a transaction that waits its turn for `key`. Everyone changing the same
 * thing (an event's seats and teams, one scorecard, one submission) queues here,
 * so two requests at the same moment can't both act on what they read before
 * the other one saved. Do the checks inside `fn`, using `tx`, or they can be stale.
 *
 * This replaces Serializable transactions, which kept the data right but failed
 * most requests when a room full of people registered at once.
 */
export function locked<T>(key: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      // Released automatically when the transaction ends.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      return fn(tx);
    },
    { maxWait: 15_000, timeout: 20_000 },
  );
}

/** Seats, registrations, teams and invites of one event. */
export const eventLock = (hackathonId: string) => `event:${hackathonId}`;
