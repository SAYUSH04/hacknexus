import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { hackathonSponsorSchema } from "@/lib/validations/extras";
import { attachSponsor } from "@/services/sponsors";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ sponsorship: await attachSponsor(admin, id, await parseBody(req, hackathonSponsorSchema)) }, 201);
});
