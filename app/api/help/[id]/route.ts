import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { helpUpdateSchema } from "@/lib/validations/operations";
import { updateHelpRequest } from "@/services/operations";

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const r = await updateHelpRequest(user, id, await parseBody(req, helpUpdateSchema));
  return ok({ request: { id: r.id, status: r.status } });
});
