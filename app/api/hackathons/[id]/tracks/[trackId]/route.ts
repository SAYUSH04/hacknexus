import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { removeTrack } from "@/services/hackathons";

export const DELETE = route<{ params: Promise<{ id: string; trackId: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, trackId } = await params;
  await removeTrack(admin, id, trackId);
  return ok();
});
