import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { forbidden } from "@/lib/errors";
import { attendanceSchema } from "@/lib/validations/operations";
import { lookupAttendee, recordAttendance } from "@/services/attendance";
import { canActAs } from "@/services/hackathons";

type Ctx = { params: Promise<{ id: string }> };

async function staff(id: string) {
  const user = await apiUser();
  if (!(await canActAs(user, id, "VOLUNTEER"))) throw forbidden("Only this event's volunteers and admins can check people in.");
  return user;
}

export const GET = route<Ctx>(async (req, { params }) => {
  const { id } = await params;
  await staff(id);
  const code = new URL(req.url).searchParams.get("code") ?? "";
  return ok(await lookupAttendee(id, code.slice(0, 200)));
});

export const POST = route<Ctx>(async (req, { params }) => {
  const { id } = await params;
  const user = await staff(id);
  const { code, type, note, scannedAt } = await parseBody(req, attendanceSchema);
  return ok(await recordAttendance(user, id, code, type, note, scannedAt));
});
