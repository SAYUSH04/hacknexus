import Link from "next/link";
import { BadgeCheck, ShieldAlert, ShieldX } from "lucide-react";
import { verifyCertificate } from "@/services/certificates";
import { DateTime } from "@/components/common/date-time";

export const metadata = { title: "Certificate verification", robots: { index: false } };

export default async function VerifyCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const cleaned = decodeURIComponent(code).slice(0, 40);
  const c = /^HNX-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(cleaned) ? await verifyCertificate(cleaned) : null;

  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      {!c ? (
        <div className="rounded-xl border border-danger/20 bg-surface p-8 text-center">
          <ShieldX className="mx-auto size-10 text-danger" />
          <h1 className="mt-4 text-xl font-extrabold">No certificate found</h1>
          <p className="mt-2 text-sm text-muted">There is no certificate with ID <span className="font-mono">{cleaned}</span>. Check the ID and try again.</p>
        </div>
      ) : c.revokedAt ? (
        <div className="rounded-xl border border-warning/30 bg-surface p-8 text-center">
          <ShieldAlert className="mx-auto size-10 text-warning" />
          <h1 className="mt-4 text-xl font-extrabold">This certificate was revoked</h1>
          <p className="mt-2 text-sm text-muted">Certificate <span className="font-mono">{c.code}</span> is no longer valid.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <div className="flex items-center gap-3 bg-success-soft px-6 py-4 text-success">
            <BadgeCheck className="size-6" />
            <p className="font-medium">Verified HackNexus certificate</p>
          </div>
          <dl className="divide-y divide-line text-sm">
            {[
              ["Awarded to", c.user.name],
              ["Recognition", c.title],
              ["Event", <Link key="e" href={`/hackathons/${c.hackathon.slug}`} className="hover:underline">{c.hackathon.title}</Link>],
              ["Event dates", <span key="d"><DateTime value={c.hackathon.startsAt} format="date" /> – <DateTime value={c.hackathon.endsAt} format="date" /></span>],
              ["Issued", <DateTime key="i" value={c.issuedAt} format="date" />],
              ["Certificate ID", <span key="c" className="font-mono">{c.code}</span>],
            ].map(([k, v]) => (
              <div key={String(k)} className="grid grid-cols-[140px_1fr] gap-4 px-6 py-3">
                <dt className="text-muted">{k}</dt>
                <dd className="font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
