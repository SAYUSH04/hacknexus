import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { mentorRequestSchema } from "@/lib/validations/extras";
import { createRequest } from "@/services/mentors";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  await rateLimit(`mentor-req:${user.id}`, 10, 60 * 60_000);
  const { id } = await params;
  const r = await createRequest(user, id, await parseBody(req, mentorRequestSchema));
  return ok({ request: { id: r.id } }, 201);
});
