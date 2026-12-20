import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { screenUpdateSchema } from "@/lib/validations/hackathon";
import { updateScreen } from "@/services/screen";

export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ state: await updateScreen(admin, id, await parseBody(req, screenUpdateSchema)) });
});
