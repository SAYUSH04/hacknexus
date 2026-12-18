import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { criterionSchema } from "@/lib/validations/hackathon";
import { addCriterion } from "@/services/hackathons";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ criterion: await addCriterion(admin, id, await parseBody(req, criterionSchema)) }, 201);
});
