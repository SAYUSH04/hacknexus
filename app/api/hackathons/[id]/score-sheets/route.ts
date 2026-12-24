import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { createSheetsSchema } from "@/lib/validations/score-sheets";
import { createSheets } from "@/services/score-sheets";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok(await createSheets(admin, id, await parseBody(req, createSheetsSchema)), 201);
});
