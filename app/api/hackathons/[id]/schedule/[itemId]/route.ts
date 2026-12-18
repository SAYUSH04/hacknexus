import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { scheduleItemSchema } from "@/lib/validations/extras";
import { removeScheduleItem, updateScheduleItem } from "@/services/schedule";

type Ctx = { params: Promise<{ id: string; itemId: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, itemId } = await params;
  return ok({ item: await updateScheduleItem(admin, id, itemId, await parseBody(req, scheduleItemSchema)) });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, itemId } = await params;
  await removeScheduleItem(admin, id, itemId);
  return ok();
});
