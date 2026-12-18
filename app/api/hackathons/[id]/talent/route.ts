import { route } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/utils";
import { sponsorTalent } from "@/services/sponsors";

/** CSV of participants who opted in to share their profile with sponsors. */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await apiRole("ADMIN", "SPONSOR");
  const { id } = await params;
  const rows = await sponsorTalent(user, id);
  await audit(user.id, "sponsor.talent_export", "Hackathon", id, { rows: rows.length });
  const csv = toCsv(rows.map((r) => ({ ...r, skills: r.skills.join("; "), interests: r.interests.join("; ") })));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="talent-${id}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
