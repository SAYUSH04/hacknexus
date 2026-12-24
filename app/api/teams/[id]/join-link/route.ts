import { route, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { createJoinLink, removeJoinLink } from "@/services/teams";

type Ctx = { params: Promise<{ id: string }> };

/** Makes a new join link for the team (leader only). Any earlier link stops working. */
export const POST = route<Ctx>(async (_req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  return ok({ code: await createJoinLink(user, id) }, 201);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  await removeJoinLink(user, id);
  return ok();
});
