import { route, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { requestToJoin } from "@/services/teams";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  await rateLimit(`join:${user.id}:${id}`, 2, 24 * 60 * 60 * 1000);
  await requestToJoin(user, id);
  return ok();
});
