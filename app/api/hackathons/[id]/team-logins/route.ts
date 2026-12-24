import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { createTeamLoginsSchema } from "@/lib/validations/team-import";
import { createTeamLogins } from "@/services/team-logins";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  await rateLimit(`team-logins-new:${admin.id}`, 20, 60 * 60_000);
  const { id } = await params;
  return ok(await createTeamLogins(admin, id, await parseBody(req, createTeamLoginsSchema)), 201);
});
