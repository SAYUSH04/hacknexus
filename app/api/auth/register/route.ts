import { route, parseBody, ok, clientIp } from "@/lib/api";
import { registerSchema } from "@/lib/validations/auth";
import { rateLimit } from "@/lib/rate-limit";
import { registerUser } from "@/services/users";

export const POST = route(async (req) => {
  // Generous on purpose: a whole venue shares one address on the same Wi-Fi.
  await rateLimit(`register:${clientIp(req)}`, 100, 60 * 60 * 1000);
  const input = await parseBody(req, registerSchema);
  const user = await registerUser(input);
  return ok({ user }, 201);
});
