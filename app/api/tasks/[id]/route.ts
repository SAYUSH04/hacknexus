import { route, parseBody, ok } from "@/lib/api";
import { apiRole, apiUser } from "@/lib/auth/session";
import { taskUpdateSchema } from "@/lib/validations/operations";
import { deleteTask, updateTask } from "@/services/operations";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await apiUser();
  const { id } = await params;
  return ok({ task: await updateTask(user, id, await parseBody(req, taskUpdateSchema)) });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  await deleteTask(admin, id);
  return ok();
});
