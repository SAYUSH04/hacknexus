import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { sponsorSchema } from "@/lib/validations/extras";
import { deleteSponsor, updateSponsor } from "@/services/sponsors";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await apiRole("ADMIN", "SPONSOR");
  const { id } = await params;
  return ok({ sponsor: await updateSponsor(user, id, await parseBody(req, sponsorSchema)) });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  await deleteSponsor(admin, id);
  return ok();
});
