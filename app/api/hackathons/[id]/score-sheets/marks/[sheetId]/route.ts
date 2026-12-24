import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { saveMarksSchema } from "@/lib/validations/score-sheets";
import { removeSheetMarks, saveSheetMarks } from "@/services/score-sheets";

type Ctx = { params: Promise<{ id: string; sheetId: string }> };

/** Save (or correct) the marks an admin confirmed from one paper sheet. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, sheetId } = await params;
  return ok(await saveSheetMarks(admin, id, sheetId, await parseBody(req, saveMarksSchema)));
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, sheetId } = await params;
  await removeSheetMarks(admin, id, sheetId);
  return ok();
});
