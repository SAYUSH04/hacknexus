import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { badRequest } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { fetchSheet, readTable } from "@/lib/spreadsheet";
import { sheetLinkSchema } from "@/lib/validations/team-import";
import { describeSheet } from "@/services/team-import";

/** Reads an uploaded sheet or a Google Sheets link. Nothing is saved yet. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  await rateLimit(`team-import:${admin.id}`, 60, 60 * 60_000);
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  if (!form) throw badRequest("Upload a sheet or paste its link.");
  const file = form.get("file");
  if (file instanceof File) {
    if (file.size > 4 * 1024 * 1024) throw badRequest("Sheets must be under 4 MB.");
    return ok(await describeSheet(id, readTable(Buffer.from(await file.arrayBuffer()))));
  }
  const { sheetUrl } = sheetLinkSchema.parse({ sheetUrl: form.get("sheetUrl") ?? "" });
  return ok(await describeSheet(id, await fetchSheet(sheetUrl)));
});
