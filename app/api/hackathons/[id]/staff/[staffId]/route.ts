import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { removeStaff } from "@/services/hackathons";

export const DELETE = route<{ params: Promise<{ id: string; staffId: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, staffId } = await params;
  await removeStaff(admin, id, staffId);
  return ok();
});
