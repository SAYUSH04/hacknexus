import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { PageHeader, Section } from "@/components/common/page";
import { DateTime } from "@/components/common/date-time";
import { Window } from "@/components/common/retro";
import { BackupStation } from "@/components/backup/BackupStation";

export const metadata = { title: "Backups" };

const PLANS = [
  { broken: "The website won't open", fix: "Send everyone the backup site's link. It uses the same data, so teams, logins and scores are all there." },
  { broken: "The database is down (the backup site fails too)", fix: "Open the spare site's /restore page, load the newest copy from the backup folder, then send everyone the spare site's link. Stay there until the event ends." },
  { broken: "The venue internet is down", fix: "Use a phone hotspot. Volunteers can keep scanning passes offline if the desk page is already open. The Excel file in the backup folder has every team and check-in code." },
  { broken: "Judges can't use their phones", fix: "Print paper score sheets the day before, and upload photos of them later." },
  { broken: "Something was deleted by mistake", fix: "Stop making changes. Neon can take the database back to any moment in the last 6 hours, and the backup folder has older copies." },
];

export default async function BackupsPage() {
  const admin = await requireRole("ADMIN");
  const last = await prisma.auditLog.findFirst({ where: { action: "export.full_backup" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Backups"
        description={<>A full copy of HackNexus on your own computer: accounts, teams, projects, uploads, scores and check-ins. {last ? <>Last logged copy: <DateTime value={last.createdAt} />.</> : null}</>}
      />
      <Window title="backups.exe" tone="mint" className="mb-8">
        <BackupStation email={admin.email} />
      </Window>
      <Section title="If something breaks">
        <dl className="divide-y divide-line rounded-lg border border-line bg-surface">
          {PLANS.map((p) => (
            <div key={p.broken} className="px-4 py-3 text-sm">
              <dt className="font-semibold text-ink">{p.broken}</dt>
              <dd className="mt-0.5 text-muted">{p.fix}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
