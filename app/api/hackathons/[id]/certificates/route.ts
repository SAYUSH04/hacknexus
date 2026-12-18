import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { issueCertificates } from "@/services/certificates";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ issued: await issueCertificates(admin, id) });
});
