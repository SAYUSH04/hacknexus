import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { importPlanSchema } from "@/lib/validations/team-import";
import { previewImport } from "@/services/team-import";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  await apiRole("ADMIN");
  const { id } = await params;
  return ok(await previewImport(id, await parseBody(req, importPlanSchema)));
});
