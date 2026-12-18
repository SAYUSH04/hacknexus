import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { sponsorMemberSchema } from "@/lib/validations/extras";
import { addSponsorMember } from "@/services/sponsors";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { email } = await parseBody(req, sponsorMemberSchema);
  await addSponsorMember(admin, id, email);
  return ok(undefined, 201);
});
