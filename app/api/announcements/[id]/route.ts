import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { deleteAnnouncement } from "@/services/operations";

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  await deleteAnnouncement(admin, id);
  return ok();
});
