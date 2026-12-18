import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { staffSchema } from "@/lib/validations/hackathon";
import { assignStaff } from "@/services/hackathons";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ staff: await assignStaff(admin, id, await parseBody(req, staffSchema)) }, 201);
});
