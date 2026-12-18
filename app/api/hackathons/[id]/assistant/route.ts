import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { askSchema } from "@/lib/validations/extras";
import { askAssistant } from "@/services/assistant";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const { question } = await parseBody(req, askSchema);
  return ok(await askAssistant(user, id, question));
});
