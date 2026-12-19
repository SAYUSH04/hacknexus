import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { registrationSchema } from "@/lib/validations/registration";
import { cancelRegistration, registerForHackathon } from "@/services/registrations";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser();
  await rateLimit(`reg:${user.id}`, 20, 60 * 60 * 1000);
  const { id } = await params;
  const registration = await registerForHackathon(user, id, await parseBody(req, registrationSchema));
  return ok({ registration: { id: registration.id, status: registration.status } }, 201);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  await cancelRegistration(user, id);
  return ok();
});
