import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { trackSchema } from "@/lib/validations/hackathon";
import { addTrack } from "@/services/hackathons";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ track: await addTrack(admin, id, await parseBody(req, trackSchema)) }, 201);
});
