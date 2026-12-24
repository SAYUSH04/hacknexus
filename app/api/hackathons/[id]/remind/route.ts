import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { remindUnsubmitted } from "@/services/reminders";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ teams: await remindUnsubmitted(user, id) });
});
