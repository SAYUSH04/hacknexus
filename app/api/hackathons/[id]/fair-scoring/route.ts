import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { fairScoringSchema } from "@/lib/validations/judging";
import { setFairScoring } from "@/services/judging";

export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { on } = await parseBody(req, fairScoringSchema);
  await setFairScoring(admin, id, on);
  return ok();
});
