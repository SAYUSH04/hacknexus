import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { applyRubricSchema, saveRubricSchema } from "@/lib/validations/hackathon";
import { applyRubric, saveRubricFromEvent } from "@/services/rubrics";

type Ctx = { params: Promise<{ id: string }> };

/** Apply a preset: replaces this event's criteria. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { presetId } = await parseBody(req, applyRubricSchema);
  const rubric = await applyRubric(admin, id, presetId);
  return ok({ applied: rubric.name });
});

/** Save this event's criteria as a new preset. */
export const POST = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ preset: await saveRubricFromEvent(admin, id, await parseBody(req, saveRubricSchema)) }, 201);
});
