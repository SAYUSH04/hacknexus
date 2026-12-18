import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { submissionSchema } from "@/lib/validations/submission";
import { saveSubmission } from "@/services/submissions";

export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const s = await saveSubmission(user, id, await parseBody(req, submissionSchema));
  return ok({ submission: { id: s.id, status: s.status, version: s.version } });
});
