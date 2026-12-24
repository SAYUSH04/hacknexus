import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { teamLoginsSchema } from "@/lib/validations/team-import";
import { issueTeamLogins } from "@/services/team-import";

/** Login slips for up to 10 teams per call; the page asks in batches. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  await rateLimit(`team-logins:${admin.id}`, 200, 60 * 60_000);
  const { id } = await params;
  const { teamIds, who } = await parseBody(req, teamLoginsSchema);
  return ok(await issueTeamLogins(admin, id, teamIds, who), 201);
});
