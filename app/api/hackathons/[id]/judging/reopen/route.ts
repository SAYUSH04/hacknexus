import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { reopenSchema } from "@/lib/validations/staff";
import { reopenEvaluation } from "@/services/judging";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiRole("ADMIN");
  const { id } = await params;
  const { assignmentId } = await parseBody(req, reopenSchema);
  await reopenEvaluation(user, id, assignmentId);
  return ok();
});
