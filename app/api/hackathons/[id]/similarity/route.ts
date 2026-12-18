import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { scanSimilarity } from "@/services/similarity";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok(await scanSimilarity(admin, id));
});
