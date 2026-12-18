import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { assignSchema } from "@/lib/validations/judging";
import { autoAssign, setAssignments } from "@/services/judging";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const input = await parseBody(req, assignSchema);
  if (input.mode === "auto") return ok({ created: await autoAssign(admin, id, input.judgesPerProject) });
  await setAssignments(admin, id, input.submissionId, input.judgeIds);
  return ok();
});
