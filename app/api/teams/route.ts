import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { createTeamSchema } from "@/lib/validations/team";
import { createTeam, listMyTeams } from "@/services/teams";

export const GET = route(async () => {
  const user = await apiUser();
  return ok({ teams: await listMyTeams(user.id) });
});

export const POST = route(async (req) => {
  const user = await apiUser();
  return ok({ team: await createTeam(user, await parseBody(req, createTeamSchema)) }, 201);
});
