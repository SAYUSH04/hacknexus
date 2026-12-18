import { z } from "zod";
import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { transferLeadership } from "@/services/teams";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  const { userId } = await parseBody(req, z.object({ userId: z.string() }));
  await transferLeadership(user, id, userId);
  return ok();
});
