import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { updateTeamSchema } from "@/lib/validations/team";
import { updateTeam } from "@/services/teams";

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  return ok({ team: await updateTeam(user, id, await parseBody(req, updateTeamSchema)) });
});
