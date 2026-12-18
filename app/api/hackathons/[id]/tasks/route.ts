import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { taskSchema } from "@/lib/validations/operations";
import { createTask } from "@/services/operations";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ task: await createTask(admin, id, await parseBody(req, taskSchema)) }, 201);
});
