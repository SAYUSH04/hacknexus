import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { hackathonSponsorUpdateSchema } from "@/lib/validations/extras";
import { detachSponsor, updateSponsorship } from "@/services/sponsors";

type Ctx = { params: Promise<{ id: string; hsId: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, hsId } = await params;
  return ok({ sponsorship: await updateSponsorship(admin, id, hsId, await parseBody(req, hackathonSponsorUpdateSchema)) });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, hsId } = await params;
  await detachSponsor(admin, id, hsId);
  return ok();
});
