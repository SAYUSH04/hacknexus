import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { problemSchema } from "@/lib/validations/hackathon";
import { deleteProblemDraft, updateProblemDraft } from "@/services/problems";

type Ctx = { params: Promise<{ id: string; draftId: string }> };

export const PUT = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, draftId } = await params;
  await updateProblemDraft(admin, id, draftId, await parseBody(req, problemSchema));
  return ok();
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, draftId } = await params;
  await deleteProblemDraft(admin, id, draftId);
  return ok();
});
