import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { removeSponsorMember } from "@/services/sponsors";

export const DELETE = route<{ params: Promise<{ id: string; userId: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, userId } = await params;
  await removeSponsorMember(admin, id, userId);
  return ok();
});
