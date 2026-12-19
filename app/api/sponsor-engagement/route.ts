import { route, parseBody, ok } from "@/lib/api";
import { clientIp } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { sponsorEngagementSchema } from "@/lib/validations/extras";
import { recordEngagement } from "@/services/sponsors";

/** Counts a sponsor section being seen. At most once per visitor per 30 minutes per event page. */
export const POST = route(async (req) => {
  const { ids } = await parseBody(req, sponsorEngagementSchema);
  const key = `sponsor-view:${clientIp(req)}:${[...ids].sort().join(",")}`;
  try {
    await rateLimit(key, 1, 30 * 60_000);
  } catch {
    return ok({ counted: false });
  }
  await recordEngagement(ids, "view");
  return ok({ counted: true });
});
