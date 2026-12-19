import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { bookSessionSchema } from "@/lib/validations/extras";
import { bookSlot, cancelBooking } from "@/services/mentors";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser();
  await rateLimit(`mentor-book:${user.id}`, 20, 60 * 60_000);
  const { id } = await params;
  const { teamId } = await parseBody(req, bookSessionSchema);
  await bookSlot(user, id, teamId);
  return ok();
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  await cancelBooking(user, id);
  return ok();
});
