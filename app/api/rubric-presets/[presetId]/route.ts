import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { deleteRubric } from "@/services/rubrics";

export const DELETE = route<{ params: Promise<{ presetId: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { presetId } = await params;
  await deleteRubric(admin, presetId);
  return ok();
});
