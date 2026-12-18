import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { publishSchema } from "@/lib/validations/judging";
import { computeLeaderboard, publishResults, unpublishResults } from "@/services/judging";

type Ctx = { params: Promise<{ id: string }> };

// Live (unpublished) leaderboard: admins only.
export const GET = route<Ctx>(async (_req, { params }) => {
  await apiRole("ADMIN");
  const { id } = await params;
  return ok({ leaderboard: await computeLeaderboard(id) });
});

export const POST = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const input = await parseBody(req, publishSchema);
  if (input.publish) await publishResults(admin, id, input);
  else await unpublishResults(admin, id);
  return ok();
});
