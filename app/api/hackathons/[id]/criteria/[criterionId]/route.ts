import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { criterionSchema } from "@/lib/validations/hackathon";
import { removeCriterion, updateCriterion } from "@/services/hackathons";

type Ctx = { params: Promise<{ id: string; criterionId: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, criterionId } = await params;
  return ok({ criterion: await updateCriterion(admin, id, criterionId, await parseBody(req, criterionSchema)) });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, criterionId } = await params;
  await removeCriterion(admin, id, criterionId);
  return ok();
});
