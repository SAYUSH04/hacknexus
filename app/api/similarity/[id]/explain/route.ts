import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { explainFlag } from "@/services/similarity";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const flag = await explainFlag(admin, id);
  return ok({ summary: flag.aiSummary });
});
