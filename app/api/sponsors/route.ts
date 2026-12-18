import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { sponsorSchema } from "@/lib/validations/extras";
import { createSponsor } from "@/services/sponsors";

export const POST = route(async (req) => {
  const admin = await apiRole("ADMIN");
  return ok({ sponsor: await createSponsor(admin, await parseBody(req, sponsorSchema)) }, 201);
});
