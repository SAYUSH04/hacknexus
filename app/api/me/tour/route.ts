import { route, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { markTourSeen } from "@/services/users";

/** Nexi's first-time tour was shown, so it won't start by itself for this account again. */
export const POST = route(async () => {
  const user = await apiUser();
  await markTourSeen(user.id);
  return ok({ seen: true });
});
