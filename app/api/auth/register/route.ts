import { route, parseBody, ok, clientIp } from "@/lib/api";
import { registerSchema } from "@/lib/validations/auth";
import { rateLimit } from "@/lib/rate-limit";
import { registerUser } from "@/services/users";

export const POST = route(async (req) => {
  await rateLimit(`register:${clientIp(req)}`, 10, 60 * 60 * 1000);
  const input = await parseBody(req, registerSchema);
  const user = await registerUser(input);
  return ok({ user }, 201);
});
