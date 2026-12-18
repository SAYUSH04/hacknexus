import { route, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { deleteSlot } from "@/services/mentors";

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  await deleteSlot(user, id);
  return ok();
});
