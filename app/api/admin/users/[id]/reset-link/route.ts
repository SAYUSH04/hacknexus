import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { appUrl } from "@/lib/email";
import { createPasswordReset } from "@/services/users";

/** Lets an admin hand someone a reset link when email isn't configured. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const token = await createPasswordReset(id);
  await audit(admin.id, "user.reset_link", "User", id);
  return ok({ url: `${appUrl(req)}/reset-password?token=${token}` });
});
