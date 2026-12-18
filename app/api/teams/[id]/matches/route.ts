import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { matchQuerySchema } from "@/lib/validations/extras";
import { suggestTeammates } from "@/services/matching";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const { ai } = await parseBody(req, matchQuerySchema);
  return ok(await suggestTeammates(user, id, ai));
});
