import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { teammateSchema } from "@/lib/validations/team-import";
import { addTeammate } from "@/services/team-logins";

/** A one-login team's leader adds a teammate by name. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  await rateLimit(`teammate:${user.id}`, 30, 60 * 60_000);
  const { id } = await params;
  return ok(await addTeammate(user, id, (await parseBody(req, teammateSchema)).name), 201);
});
