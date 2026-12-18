import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { similarityReviewSchema } from "@/lib/validations/extras";
import { reviewFlag } from "@/services/similarity";

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  await reviewFlag(admin, id, await parseBody(req, similarityReviewSchema));
  return ok();
});
