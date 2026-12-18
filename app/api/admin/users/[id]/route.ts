import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { adminUserUpdateSchema } from "@/lib/validations/user";
import { adminUpdateUser } from "@/services/users";

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ user: await adminUpdateUser(admin.id, id, await parseBody(req, adminUserUpdateSchema)) });
});
