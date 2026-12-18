import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { removeProblem } from "@/services/hackathons";

export const DELETE = route<{ params: Promise<{ id: string; problemId: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, problemId } = await params;
  await removeProblem(admin, id, problemId);
  return ok();
});
