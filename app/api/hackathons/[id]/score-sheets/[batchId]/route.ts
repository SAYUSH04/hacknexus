import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { renderSheetsPdf } from "@/lib/score-sheets/pdf";
import { deleteBatch, getBatchForPrint } from "@/services/score-sheets";

type Ctx = { params: Promise<{ id: string; batchId: string }> };

/** The printable PDF: every sheet, or one judge's pack with ?judge=. */
export const GET = route<Ctx>(async (req, { params }) => {
  await apiRole("ADMIN");
  const { id, batchId } = await params;
  const batch = await getBatchForPrint(id, batchId, new URL(req.url).searchParams.get("judge") ?? undefined);
  const bytes = await renderSheetsPdf({
    title: batch.hackathon.title,
    slug: batch.hackathon.slug,
    dateText: batch.dateText,
    criteria: batch.criteria,
    sheets: batch.sheets.map((s) => ({ code: s.code, judge: s.judge.name, team: s.team.name, leader: s.team.leader.name })),
  });
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${batch.hackathon.slug}-score-sheets.pdf"`, "Cache-Control": "private, no-store" },
  });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, batchId } = await params;
  await deleteBatch(admin, id, batchId);
  return ok();
});
