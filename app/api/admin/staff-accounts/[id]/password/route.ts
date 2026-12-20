import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { resetStaffPassword } from "@/services/staff-accounts";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  await rateLimit(`staff-password:${admin.id}`, 60, 60 * 60_000);
  const { id } = await params;
  const res = ok({ credential: await resetStaffPassword(admin, id) });
  res.headers.set("Cache-Control", "no-store");
  return res;
});
