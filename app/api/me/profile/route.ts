import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { profileSchema } from "@/lib/validations/user";
import { updateProfile } from "@/services/users";

export const PATCH = route(async (req) => {
  const user = await apiUser();
  const input = await parseBody(req, profileSchema);
  return ok({ user: await updateProfile(user.id, input) });
});
