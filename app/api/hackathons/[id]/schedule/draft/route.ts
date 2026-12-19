import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { scheduleDraftSchema } from "@/lib/validations/extras";
import { draftSchedule } from "@/services/schedule";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  await rateLimit(`schedule-draft:${admin.id}`, 10, 10 * 60_000);
  const { id } = await params;
  const { notes, useAi } = await parseBody(req, scheduleDraftSchema);
  return ok(await draftSchedule(admin, id, { notes, useAi }));
});
