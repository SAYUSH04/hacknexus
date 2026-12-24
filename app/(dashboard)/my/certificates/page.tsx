import Link from "next/link";
import { Award, Download, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { listMyCertificates } from "@/services/certificates";
import { PageHeader, EmptyState } from "@/components/common/page";
import { DateTime } from "@/components/common/date-time";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Certificates" };

export default async function CertificatesPage() {
  const user = await requireUser();
  const { mine, team } = await listMyCertificates(user.id);
  return (
    <>
      <PageHeader title="Certificates" description={team.length > 0 ? "Yours and your teammates' certificates. Download each one and pass it on, or share its verification link." : "Download your certificates or share the verification link."} />
      {mine.length + team.length === 0 ? (
        <EmptyState icon={Award} title="No certificates yet" description="Organisers issue certificates after results are published." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {mine.map((c) => <CertificateCard key={c.id} c={c} showName={team.length > 0} />)}
          {team.map((c) => <CertificateCard key={c.id} c={c} showName />)}
        </div>
      )}
    </>
  );
}

type Certificate = Awaited<ReturnType<typeof listMyCertificates>>["mine"][number];

function CertificateCard({ c, showName }: { c: Certificate; showName: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-surface p-5 shadow-card">
      <div className="absolute inset-x-0 top-0 h-1 bg-brand" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <Badge tone={c.type === "WINNER" ? "dark" : c.type === "FINALIST" ? "brand" : "neutral"}>{c.type === "PARTICIPATION" ? "Participation" : c.type === "FINALIST" ? "Finalist" : "Winner"}</Badge>
          <p className="mt-3 text-lg font-semibold leading-snug">{c.title}</p>
          <p className="text-sm text-muted">{showName && <><b className="text-ink">{c.user.name}</b> · </>}{c.hackathon.title}</p>
        </div>
        <Award className="size-8 text-brand" />
      </div>
      <p className="mt-4 font-mono text-xs text-muted">{c.code} · issued <DateTime value={c.issuedAt} format="date" /></p>
      <div className="mt-4 flex gap-2">
        <Button asChild size="sm"><a href={`/api/certificates/${c.code}/pdf`}><Download /> Download PDF</a></Button>
        <Button asChild size="sm" variant="outline"><Link href={`/verify/${c.code}`}><ShieldCheck /> Verification page</Link></Button>
      </div>
    </div>
  );
}
