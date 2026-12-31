import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { publishProblemsSchema } from "@/lib/validations/hackathon";
import { publishProblems } from "@/services/problems";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ problems: await publishProblems(admin, id, await parseBody(req, publishProblemsSchema)) });
});
