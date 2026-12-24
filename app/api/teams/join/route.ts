import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { joinTeamSchema } from "@/lib/validations/registration";
import { joinByCode } from "@/services/teams";

/** Joins the team a join link belongs to, registering for its event first if needed. */
export const POST = route(async (req) => {
  const user = await apiUser();
  await rateLimit(`join-link:${user.id}`, 20, 60 * 60 * 1000);
  const { code, ...signUp } = await parseBody(req, joinTeamSchema);
  return ok(await joinByCode(user, code, signUp), 201);
});
