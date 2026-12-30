import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { problemSchema } from "@/lib/validations/hackathon";
import { createProblemDraft } from "@/services/problems";

/** Saves a draft. Nobody but organisers sees it until it is published. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ draft: await createProblemDraft(admin, id, await parseBody(req, problemSchema)) }, 201);
});
