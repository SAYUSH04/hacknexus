import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { scheduleItemSchema } from "@/lib/validations/extras";
import { addScheduleItem } from "@/services/schedule";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ item: await addScheduleItem(admin, id, await parseBody(req, scheduleItemSchema)) }, 201);
});
