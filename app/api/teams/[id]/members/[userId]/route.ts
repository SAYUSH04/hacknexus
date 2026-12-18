import { route, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { removeMember } from "@/services/teams";

export const DELETE = route<{ params: Promise<{ id: string; userId: string }> }>(async (_req, { params }) => {
  const user = await apiUser();
  const { id, userId } = await params;
  await removeMember(user, id, userId);
  return ok();
});
