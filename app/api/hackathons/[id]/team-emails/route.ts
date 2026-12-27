import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { appUrl } from "@/lib/email";
import { rateLimit } from "@/lib/rate-limit";
import { emailLeadsSchema } from "@/lib/validations/team-import";
import { emailTeamLeads } from "@/services/team-emails";

/** Emails up to 5 team leads their login and passes; the page asks in batches. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  await rateLimit(`team-emails:${admin.id}`, 60, 60 * 60_000);
  const { id } = await params;
  const { teamIds } = await parseBody(req, emailLeadsSchema);
  return ok({ results: await emailTeamLeads(admin, id, teamIds, appUrl(req)) });
});
