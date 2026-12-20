import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { deletePerk } from "@/services/perks";

export const DELETE = route<{ params: Promise<{ id: string; perkId: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, perkId } = await params;
  await deletePerk(admin, id, perkId);
  return ok();
});
