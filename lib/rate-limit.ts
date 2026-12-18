import { AppError } from "@/lib/errors";

/**
 * Small fixed-window rate limiter kept in memory.
 * Good enough for a single server or a hackathon-sized deployment; for many
 * serverless instances, swap the Map for Redis (e.g. Upstash) with the same API.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (b.resetAt < now) buckets.delete(k);
    }
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    const seconds = Math.ceil((bucket.resetAt - now) / 1000);
    throw new AppError(429, `Too many attempts. Try again in ${seconds}s.`);
  }
}
