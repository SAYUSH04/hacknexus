import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { adminMemberSchema } from "@/lib/validations/team-import";
import { adminUpdateMember } from "@/services/team-import";

export const PATCH = route<{ params: Promise<{ id: string; userId: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, userId } = await params;
  await adminUpdateMember(admin, id, userId, await parseBody(req, adminMemberSchema));
  return ok();
});
