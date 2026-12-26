import { requireRole } from "@/lib/auth/session";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { DateTime } from "@/components/common/date-time";
import { CertificateTemplates } from "@/components/admin/CertificateTemplates";
import { listTemplates } from "@/services/certificate-templates";
import { IssueCertificates, RevokeCertificate } from "@/components/admin/CertificateActions";

export default async function AdminCertificatesPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [h, certs, templates] = await Promise.all([
    prisma.hackathon.findUniqueOrThrow({ where: { id } }),
    prisma.certificate.findMany({ where: { hackathonId: id }, orderBy: [{ type: "desc" }, { issuedAt: "asc" }], include: { user: { select: { name: true, email: true } } } }),
    listTemplates(id),
  ]);
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Issue certificates</CardTitle>
            <CardDescription>
              Participation certificates go to approved participants who checked in (or, if you didn&apos;t track attendance, everyone on a submitting team). Finalist and winner certificates follow the published results. Running it again only adds missing ones.
            </CardDescription>
          </div>
          <IssueCertificates hackathonId={id} disabled={!h.resultsPublishedAt} />
        </CardHeader>
        <CardContent className="text-[13px] text-muted">
          {!h.resultsPublishedAt ? "Publish results first, under Judging & results." : <>HackNexus&apos; own design is signed by <b className="text-ink">{h.certificateSignatory ?? "Organising Committee"}</b>, accent <span className="inline-block size-3 rounded-sm align-middle" style={{ background: h.certificateAccent ?? "#4B58C8" }} />. Change it under <Link className="underline" href={`/admin/hackathons/${id}/edit`}>Details</Link>.</>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Your own certificate design</CardTitle>
            <CardDescription>
              Upload a finished design with the space for the name left empty: a PDF (its first page), PNG or JPG. Certificates already issued change too, the next time they&apos;re downloaded.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent><CertificateTemplates hackathonId={id} templates={templates} /></CardContent>
      </Card>
      {certs.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <Table>
            <THead><tr><TH>Recipient</TH><TH>Type</TH><TH>ID</TH><TH>Issued</TH><TH className="text-right" /></tr></THead>
            <TBody>
              {certs.map((c) => (
                <TR key={c.id} className={c.revokedAt ? "opacity-50" : ""}>
                  <TD><p className="font-medium">{c.user.name}</p><p className="text-xs text-muted">{c.user.email}</p></TD>
                  <TD><Badge tone={c.type === "WINNER" ? "dark" : c.type === "FINALIST" ? "brand" : "neutral"}>{c.title}</Badge></TD>
                  <TD><Link href={`/verify/${c.code}`} className="font-mono text-xs hover:underline">{c.code}</Link></TD>
                  <TD className="text-[13px] text-muted"><DateTime value={c.issuedAt} format="date" /></TD>
                  <TD className="text-right">{c.revokedAt ? <Badge tone="danger">Revoked</Badge> : <><a href={`/api/certificates/${c.code}/pdf`} className="mr-2 text-[13px] text-muted hover:text-ink">PDF</a><RevokeCertificate id={c.id} /></>}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
