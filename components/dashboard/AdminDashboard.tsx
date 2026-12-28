import Link from "next/link";
import { ClipboardCheck, FileCode2, Gavel, MailWarning, Plus, ShieldAlert, Trophy, UserCheck, Users, UsersRound } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { CurrentUser } from "@/lib/auth/session";
import { platformStats } from "@/services/analytics";
import { PageHeader, Section, StatCard, EmptyState } from "@/components/common/page";
import { PhaseBadge } from "@/components/common/status";
import { DateTime, RelativeTime } from "@/components/common/date-time";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { percent } from "@/lib/utils";
import { emailSender, isRealMailbox } from "@/lib/email";
import { EmailTest } from "@/components/admin/EmailTest";
import { TourStart } from "@/components/nexi/TourStart";
import { twoStepStatus } from "@/services/two-step";

export async function AdminDashboard({ user }: { user: CurrentUser }) {
  const [stats, hackathons, recent, twoStep] = await Promise.all([
    platformStats(),
    prisma.hackathon.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { startsAt: "asc" },
      take: 8,
      include: {
        _count: {
          select: {
            registrations: { where: { status: { in: ["APPROVED", "PENDING", "WAITLISTED"] } } },
            teams: true,
            submissions: { where: { status: "SUBMITTED" } },
          },
        },
        registrations: { where: { status: "PENDING" }, select: { id: true } },
      },
    }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { name: true } } } }),
    twoStepStatus(user.id),
  ]);

  const sender = emailSender();
  const now = new Date();
  const toured = hackathons.find((h) => h.status === "PUBLISHED" && h.endsAt > now);
  return (
    <>
      {toured && <TourStart kind="organiser" href={`/admin/hackathons/${toured.id}`} />}
      <PageHeader
        title={`Good to see you, ${user.name.split(" ")[0]}`}
        description="Live numbers from every hackathon on the platform."
        actions={
          <Button asChild variant="brand">
            <Link href="/admin/hackathons/new"><Plus /> New hackathon</Link>
          </Button>
        }
      />
      {!twoStep.on && (
        <div role="status" className="mb-6 flex items-start gap-3 rounded-lg border-[1.5px] border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink-2">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            <b className="text-ink">Protect your admin account.</b> Turn on <Link href="/profile#two-step" className="underline">two-step sign-in</Link> so a stolen password isn&apos;t enough to get in.
          </p>
        </div>
      )}
      {sender ? (
        <EmailTest sender={sender} defaultTo={isRealMailbox(user.email) ? user.email : ""} />
      ) : (
        <div role="status" className="mb-6 flex items-start gap-3 rounded-lg border-[1.5px] border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink-2">
          <MailWarning className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            <b className="text-ink">Email isn&apos;t set up.</b> Notifications only appear inside HackNexus, and password reset links are written to the
            server log instead of being emailed. Add <code className="font-mono text-[12px]">GMAIL_USER</code> and{" "}
            <code className="font-mono text-[12px]">GMAIL_APP_PASSWORD</code> in your hosting settings to turn email on. Until then, you can create reset links under Users &amp; roles.
          </p>
        </div>
      )}
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Hackathons" value={stats.hackathons} hint={`${stats.published} published`} icon={Trophy} href="/admin/hackathons" />
        <StatCard label="Participants" value={stats.participants} hint={`${stats.users} accounts total`} icon={Users} href="/admin/users" />
        <StatCard label="Registrations" value={stats.registrations} hint={`${stats.approved} approved`} icon={UserCheck} />
        <StatCard label="Pending review" value={stats.pending} hint="Awaiting a decision" icon={ClipboardCheck} />
        <StatCard label="Teams" value={stats.teams} icon={UsersRound} />
        <StatCard label="Submissions" value={stats.submissions} hint={`${stats.evaluations}/${stats.assignments} evaluations`} icon={FileCode2} />
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[1fr_320px]">
        <Section title="Active hackathons" actions={<Link href="/admin/hackathons" className="text-[13px] text-muted hover:text-ink">Manage all</Link>}>
          {hackathons.length === 0 ? (
            <EmptyState icon={Trophy} title="No hackathons yet" description="Create your first event to start taking registrations." action={<Button asChild variant="brand"><Link href="/admin/hackathons/new">Create hackathon</Link></Button>} />
          ) : (
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              <Table>
                <THead>
                  <tr><TH>Event</TH><TH>Phase</TH><TH className="text-right">Registered</TH><TH className="text-right">Pending</TH><TH className="text-right">Teams</TH><TH className="text-right">Projects</TH></tr>
                </THead>
                <TBody>
                  {hackathons.map((h) => (
                    <TR key={h.id}>
                      <TD>
                        <Link href={`/admin/hackathons/${h.id}`} className="font-medium hover:underline">{h.title}</Link>
                        <p className="text-xs text-muted"><DateTime value={h.startsAt} format="date" /></p>
                      </TD>
                      <TD><PhaseBadge hackathon={h} /></TD>
                      <TD className="text-right tabular">
                        {h._count.registrations}{h.maxParticipants ? <span className="text-faint">/{h.maxParticipants}</span> : null}
                        {h.maxParticipants ? <Progress value={percent(h._count.registrations, h.maxParticipants)} className="mt-1 ml-auto w-16" /> : null}
                      </TD>
                      <TD className="text-right tabular">
                        {h.registrations.length > 0 ? (
                          <Link href={`/admin/hackathons/${h.id}/registrations?status=PENDING`} className="font-medium text-warning hover:underline">{h.registrations.length}</Link>
                        ) : <span className="text-faint">0</span>}
                      </TD>
                      <TD className="text-right tabular">{h._count.teams}</TD>
                      <TD className="text-right tabular">{h._count.submissions}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </Section>

        <Section title="Recent activity" actions={<Link href="/admin/audit" className="text-[13px] text-muted hover:text-ink">Audit log</Link>}>
          {recent.length === 0 ? (
            <EmptyState icon={Gavel} title="No admin activity yet" />
          ) : (
            <ul className="space-y-3 rounded-lg border border-line bg-surface p-4">
              {recent.map((l) => (
                <li key={l.id} className="text-[13px]">
                  <span className="font-medium">{l.actor?.name ?? "System"}</span>{" "}
                  <span className="font-mono text-xs text-ink-2">{l.action}</span>
                  <span className="block text-xs text-faint"><RelativeTime value={l.createdAt} /></span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
