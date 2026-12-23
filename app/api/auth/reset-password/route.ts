import { route, parseBody, ok, clientIp } from "@/lib/api";
import { resetPasswordSchema } from "@/lib/validations/auth";
import { rateLimit } from "@/lib/rate-limit";
import { resetPassword } from "@/services/users";

export const POST = route(async (req) => {
  await rateLimit(`reset:${clientIp(req)}`, 60, 15 * 60 * 1000);
  const { token, password } = await parseBody(req, resetPasswordSchema);
  await resetPassword(token, password);
  return ok();
});
