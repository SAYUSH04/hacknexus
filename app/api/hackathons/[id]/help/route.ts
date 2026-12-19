import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { helpRequestSchema } from "@/lib/validations/operations";
import { createHelpRequest } from "@/services/operations";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  await rateLimit(`help:${user.id}`, 10, 60 * 60 * 1000);
  const { id } = await params;
  return ok({ request: await createHelpRequest(user, id, await parseBody(req, helpRequestSchema)) }, 201);
});
