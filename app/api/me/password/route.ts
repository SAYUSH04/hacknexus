import { route, parseBody, ok } from "@/lib/api";
import { apiUserAllowingTempPassword } from "@/lib/auth/session";
import { changePasswordSchema } from "@/lib/validations/auth";
import { rateLimit } from "@/lib/rate-limit";
import { changePassword } from "@/services/users";

export const POST = route(async (req) => {
  const user = await apiUserAllowingTempPassword();
  await rateLimit(`pw:${user.id}`, 5, 15 * 60 * 1000);
  const { currentPassword, newPassword } = await parseBody(req, changePasswordSchema);
  await changePassword(user.id, currentPassword, newPassword);
  return ok();
});
