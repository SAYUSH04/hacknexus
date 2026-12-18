import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { problemSchema } from "@/lib/validations/hackathon";
import { addProblem } from "@/services/hackathons";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ problem: await addProblem(admin, id, await parseBody(req, problemSchema)) }, 201);
});
