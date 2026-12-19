import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { inviteSchema } from "@/lib/validations/team";
import { inviteToTeam } from "@/services/teams";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  await rateLimit(`invite:${user.id}`, 30, 60 * 60 * 1000);
  const { id } = await params;
  const { email, userId, message } = await parseBody(req, inviteSchema);
  const invite = await inviteToTeam(user, id, { email, userId }, message);
  return ok({ invitation: { id: invite.id } }, 201);
});
