import { route } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { audit, auditHourly } from "@/lib/audit";
import { buildXlsx } from "@/lib/xlsx";
import { buildEventBackup } from "@/services/backup";

/** One-click backup: the whole event as a multi-sheet Excel workbook. */
export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { slug, sheets } = await buildEventBackup(id);
  const file = buildXlsx(sheets);
  // The Backups page fetches this every few minutes.
  const log = new URL(req.url).searchParams.has("auto") ? auditHourly : audit;
  await log(admin.id, "export.backup", "Hackathon", id, { sheets: sheets.length, bytes: file.length });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${slug}-backup-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
