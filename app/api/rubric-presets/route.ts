import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { listRubrics } from "@/services/rubrics";

export const GET = route(async () => {
  await apiRole("ADMIN");
  return ok({ presets: await listRubrics() });
});
