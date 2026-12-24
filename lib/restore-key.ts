import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { clientIp } from "@/lib/api";
import { notFound, unauthorized } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Restoring replaces the whole database, and a new site has no admin to sign
 * in as yet. So it's guarded by RESTORE_KEY, a secret in the server's own
 * settings, and doesn't exist at all on a site where that isn't set.
 */
export const restoreEnabled = () => (process.env.RESTORE_KEY?.length ?? 0) >= 16;

export async function assertRestoreKey(req: Request) {
  if (!restoreEnabled()) throw notFound();
  const hash = (s: string) => createHash("sha256").update(s).digest();
  if (timingSafeEqual(hash(req.headers.get("x-restore-key") ?? ""), hash(process.env.RESTORE_KEY!))) return;
  await rateLimit(`restore-key:${clientIp(req)}`, 10, 10 * 60 * 1000);
  throw unauthorized("That restore key is wrong.");
}
