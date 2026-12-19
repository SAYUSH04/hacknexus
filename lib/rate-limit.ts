import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";

/**
 * Fixed-window rate limiter stored in PostgreSQL, so every server instance
 * (Vercel runs many) shares the same counters. One atomic upsert per call:
 * a window that has expired starts again at 1.
 */
export async function rateLimit(key: string, limit: number, windowMs: number) {
  const resetAt = new Date(Date.now() + windowMs);
  const rows = await prisma.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimit"."resetAt" < NOW() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < NOW() THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
    RETURNING "count", "resetAt"`;
  const row = rows[0];

  // Now and then, clear out windows that ended more than a day ago.
  if (Math.random() < 0.01) {
    prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date(Date.now() - 86_400_000) } } }).catch(() => {});
  }

  if (row && row.count > limit) {
    const seconds = Math.max(1, Math.ceil((row.resetAt.getTime() - Date.now()) / 1000));
    throw new AppError(429, `Too many attempts. Try again in ${seconds}s.`);
  }
}
