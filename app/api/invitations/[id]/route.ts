import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { respondInviteSchema } from "@/lib/validations/team";
import { cancelInvite, respondToInvite } from "@/services/teams";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const { accept } = await parseBody(req, respondInviteSchema);
  await respondToInvite(user, id, accept);
  return ok();
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  await cancelInvite(user, id);
  return ok();
});
