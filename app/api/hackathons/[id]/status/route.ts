import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { statusSchema } from "@/lib/validations/hackathon";
import { setHackathonStatus } from "@/services/hackathons";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { status } = await parseBody(req, statusSchema);
  return ok({ hackathon: await setHackathonStatus(admin, id, status) });
});
