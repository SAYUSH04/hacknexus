import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { decisionSchema } from "@/lib/validations/registration";
import { decideRegistrations } from "@/services/registrations";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { ids, status, note } = await parseBody(req, decisionSchema);
  return ok({ updated: await decideRegistrations(admin, id, ids, status, note) });
});
