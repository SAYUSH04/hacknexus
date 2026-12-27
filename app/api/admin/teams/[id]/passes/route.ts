import { route } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { passesPdf } from "@/services/team-emails";

/** A team's entry passes as a PDF, to send to a lead who has no email. */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  await apiRole("ADMIN");
  const { bytes, filename } = await passesPdf((await params).id);
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" },
  });
});
