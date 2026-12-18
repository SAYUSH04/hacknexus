import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { hackathonSchema } from "@/lib/validations/hackathon";
import { deleteHackathon, updateHackathon } from "@/services/hackathons";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const input = await parseBody(req, hackathonSchema);
  return ok({ hackathon: await updateHackathon(admin, id, input) });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  await deleteHackathon(admin, id);
  return ok();
});
