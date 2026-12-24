import { route, parseBody, ok } from "@/lib/api";
import { deskCheckInSchema } from "@/lib/validations/staff";
import { deskCheckIn } from "@/services/desk";
import { deskUser } from "../_auth";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { id } = await params;
  const user = await deskUser(id);
  const { registrationId, type, scannedAt } = await parseBody(req, deskCheckInSchema);
  return ok(await deskCheckIn(user, id, registrationId, type, scannedAt));
});
