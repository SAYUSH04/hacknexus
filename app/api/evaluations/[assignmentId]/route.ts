import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { evaluationSchema } from "@/lib/validations/judging";
import { saveEvaluation } from "@/services/judging";

export const PUT = route<{ params: Promise<{ assignmentId: string }> }>(async (req, { params }) => {
  // Role check here, and the service checks the assignment belongs to this judge.
  const judge = await apiRole("JUDGE", "ADMIN");
  const { assignmentId } = await params;
  await saveEvaluation(judge, assignmentId, await parseBody(req, evaluationSchema));
  return ok();
});
