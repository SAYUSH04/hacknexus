import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { judgeClaimSchema } from "@/lib/validations/staff";
import { claimSubmission } from "@/services/judge-portal";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const { submissionId } = await parseBody(req, judgeClaimSchema);
  const a = await claimSubmission(user, id, submissionId);
  return ok({ assignmentId: a.id });
});
