import { route, parseBody, ok } from "@/lib/api";
import { redeemSchema } from "@/lib/validations/staff";
import { redeemPerk } from "@/services/perks";
import { deskUser } from "../../desk/_auth";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { id } = await params;
  const user = await deskUser(id);
  const { perkId, code } = await parseBody(req, redeemSchema);
  return ok(await redeemPerk(user, id, perkId, code), 201);
});
