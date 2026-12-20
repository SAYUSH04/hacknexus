import { route, ok, clientIp } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { screenData } from "@/services/screen";

/** Polled every few seconds by the projector. Opens with the display key or an admin session. */
export const GET = route<{ params: Promise<{ slug: string }> }>(async (req, { params }) => {
  const { slug } = await params;
  const key = new URL(req.url).searchParams.get("k");
  const user = await getCurrentUser();
  const data = await screenData(slug, { key, admin: user?.role === "ADMIN" });
  if (!data) {
    // Slow down anyone guessing keys.
    await rateLimit(`screen-miss:${clientIp(req)}`, 20, 10 * 60_000);
    throw new AppError(404, "This screen link isn't valid. Ask an organiser for a new one.");
  }
  return ok(data);
});
