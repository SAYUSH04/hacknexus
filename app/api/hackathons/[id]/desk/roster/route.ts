import { route, ok } from "@/lib/api";
import { deskRoster } from "@/services/desk";
import { deskUser } from "../_auth";

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const { id } = await params;
  await deskUser(id);
  return ok({ people: await deskRoster(id) });
});
