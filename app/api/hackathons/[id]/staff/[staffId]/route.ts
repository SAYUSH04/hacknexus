import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { staffDutySchema } from "@/lib/validations/staff";
import { removeStaff, setVolunteerDuty } from "@/services/hackathons";

export const PATCH = route<{ params: Promise<{ id: string; staffId: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, staffId } = await params;
  await setVolunteerDuty(admin, id, staffId, (await parseBody(req, staffDutySchema)).duty);
  return ok();
});

export const DELETE = route<{ params: Promise<{ id: string; staffId: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, staffId } = await params;
  await removeStaff(admin, id, staffId);
  return ok();
});
