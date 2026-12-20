import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { bulkStaffAccountsSchema } from "@/lib/validations/staff";
import { createStaffAccounts } from "@/services/staff-accounts";

export const POST = route(async (req) => {
  const admin = await apiRole("ADMIN");
  await rateLimit(`staff-accounts:${admin.id}`, 20, 60 * 60_000);
  const result = await createStaffAccounts(admin, await parseBody(req, bulkStaffAccountsSchema));
  const res = ok(result, 201);
  res.headers.set("Cache-Control", "no-store");
  return res;
});
