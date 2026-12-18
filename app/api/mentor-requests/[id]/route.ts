import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { mentorRequestUpdateSchema } from "@/lib/validations/extras";
import { updateRequest } from "@/services/mentors";

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  await updateRequest(user, id, await parseBody(req, mentorRequestUpdateSchema));
  return ok();
});
