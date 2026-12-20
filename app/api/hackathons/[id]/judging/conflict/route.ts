import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { badRequest } from "@/lib/errors";
import { conflictSchema } from "@/lib/validations/staff";
import { declareConflict, withdrawConflict } from "@/services/judge-portal";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const { submissionId, reason } = await parseBody(req, conflictSchema);
  await declareConflict(user, id, submissionId, reason);
  return ok();
});

export const DELETE = route<Ctx>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const submissionId = new URL(req.url).searchParams.get("submissionId")?.slice(0, 40);
  if (!submissionId) throw badRequest("submissionId is required.");
  await withdrawConflict(user, id, submissionId);
  return ok();
});
