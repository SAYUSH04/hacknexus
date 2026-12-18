import { route, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { listNotifications } from "@/services/notifications";

export const GET = route(async (req) => {
  const user = await apiUser();
  const take = Math.min(Number(new URL(req.url).searchParams.get("take") ?? 30) || 30, 100);
  return ok(await listNotifications(user.id, take));
});
