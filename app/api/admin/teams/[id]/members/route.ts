import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { adminMemberSchema } from "@/lib/validations/team-import";
import { adminAddMember } from "@/services/team-import";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok(await adminAddMember(admin, id, await parseBody(req, adminMemberSchema)), 201);
});
