import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { tieBreakSchema } from "@/lib/validations/hackathon";
import { setAutoTieBreak } from "@/services/rubrics";

export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { autoTieBreak } = await parseBody(req, tieBreakSchema);
  await setAutoTieBreak(admin, id, autoTieBreak);
  return ok();
});
