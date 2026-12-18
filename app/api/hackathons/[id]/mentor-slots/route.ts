import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { mentorSlotsSchema } from "@/lib/validations/extras";
import { createSlots } from "@/services/mentors";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  return ok(await createSlots(user, id, await parseBody(req, mentorSlotsSchema)), 201);
});
