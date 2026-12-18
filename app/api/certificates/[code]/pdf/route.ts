import { route } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { forbidden, notFound, unauthorized } from "@/lib/errors";
import { appUrl } from "@/lib/email";
import { renderCertificatePdf } from "@/services/certificates";

// Only the recipient (or an admin) can download the PDF. Anyone can verify it at /verify/[code].
export const GET = route<{ params: Promise<{ code: string }> }>(async (req, { params }) => {
  const user = await getCurrentUser();
  if (!user) throw unauthorized();
  const { code } = await params;
  const cert = await prisma.certificate.findUnique({ where: { code }, select: { userId: true } });
  if (!cert) throw notFound("Certificate not found.");
  if (cert.userId !== user.id && user.role !== "ADMIN") throw forbidden();
  const { bytes, filename } = await renderCertificatePdf(code, appUrl(req));
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename}"`, "Cache-Control": "private, no-store" },
  });
});
