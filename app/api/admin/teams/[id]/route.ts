import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { adminTeamSchema } from "@/lib/validations/team-import";
import { adminUpdateTeam } from "@/services/team-import";

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ team: await adminUpdateTeam(admin, id, await parseBody(req, adminTeamSchema)) });
});
