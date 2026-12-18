import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { revokeCertificate } from "@/services/certificates";

// [code] here is the certificate's database id (admin revoke).
export const DELETE = route<{ params: Promise<{ code: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { code } = await params;
  await revokeCertificate(admin, code);
  return ok();
});
