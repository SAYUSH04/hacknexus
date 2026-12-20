import { route, ok } from "@/lib/api";
import { undoRedemption } from "@/services/perks";
import { deskUser } from "../../../desk/_auth";

export const DELETE = route<{ params: Promise<{ id: string; redemptionId: string }> }>(async (_req, { params }) => {
  const { id, redemptionId } = await params;
  const user = await deskUser(id);
  await undoRedemption(user, id, redemptionId);
  return ok();
});
