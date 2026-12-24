import { requireRole } from "@/lib/auth/session";
import { LiveRefresh } from "@/components/ops/LiveRefresh";
import Link from "next/link";
import { Download } from "lucide-react";
import { hackathonStats } from "@/services/analytics";
import { eventTodos } from "@/services/event-day";
import { EventTodos } from "@/components/admin/EventTodos";
import { prisma } from "@/lib/prisma";
import { StatCard, Section } from "@/components/common/page";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { SignupChart } from "@/components/admin/SignupChart";
import { percent } from "@/lib/utils";

export default async function EventOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [s, h, todos] = await Promise.all([hackathonStats(id), prisma.hackathon.findUniqueOrThrow({ where: { id } }), eventTodos(id)]);
  const r = s.registrations;
  const funnel = [
    { label: "Registered", n: r.total },
    { label: "Approved", n: r.approved },
    { label: "Checked in", n: s.attendance.attended },
    { label: "On a submitting team", n: s.submissions.submitted },
  ];

  return (
    <>
      <div className="-mt-3 mb-3 flex justify-end"><LiveRefresh seconds={20} /></div>
      {h.status !== "ARCHIVED" && <EventTodos hackathonId={id} todos={todos} />}
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Registrations" value={r.total} hint={h.maxParticipants ? `${percent(r.approved + r.pending, h.maxParticipants)}% of ${h.maxParticipants} seats` : "No limit"} href={`/admin/hackathons/${id}/registrations`} />
        <StatCard label="Pending" value={r.pending} hint={`${r.waitlisted} waitlisted`} href={`/admin/hackathons/${id}/registrations?status=PENDING`} />
        <StatCard label="Teams" value={s.teams} hint={`${s.soloApproved} approved without a team`} href={`/admin/hackathons/${id}/teams`} />
        <StatCard label="Submissions" value={s.submissions.submitted} hint={`${s.submissions.drafts} drafts in progress`} href={`/admin/hackathons/${id}/submissions`} />
        <StatCard label="Attendance" value={`${s.attendance.rate}%`} hint={`${s.attendance.attended} of ${s.attendance.approved} · ${s.attendance.inside} inside now`} href={`/admin/hackathons/${id}/operations`} />
        <StatCard label="Judging" value={`${percent(s.judging.submitted, s.judging.assigned)}%`} hint={`${s.judging.submitted}/${s.judging.assigned} evaluations`} href={`/admin/hackathons/${id}/judging`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>Sign-ups over time</CardTitle><CardDescription>New registrations per day (UTC).</CardDescription></div></CardHeader>
          <CardContent><SignupChart data={s.signups} /></CardContent>
        </Card>
        <Card>
          <CardHeader><div><CardTitle>Participant funnel</CardTitle><CardDescription>Share of all registrations at each stage. The last row counts submitting teams.</CardDescription></div></CardHeader>
          <CardContent className="space-y-4">
            {funnel.map((f) => (
              <div key={f.label}>
                <div className="mb-1 flex justify-between text-[13px]"><span className="text-ink-2">{f.label}</span><span className="tabular font-medium">{f.n}</span></div>
                <Progress value={percent(f.n, Math.max(r.total, 1))} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Section title="Judge progress" className="mt-8">
        {s.judging.perJudge.length === 0 ? (
          <p className="text-sm text-muted">No judges assigned yet. Add them under <Link className="underline" href={`/admin/hackathons/${id}/people`}>Judges & volunteers</Link>.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {s.judging.perJudge.map((j) => (
              <Card key={j.id} className="p-4">
                <div className="mb-2 flex justify-between text-sm"><span className="font-medium">{j.name}</span><span className="tabular text-muted">{j.done}/{j.total}</span></div>
                <Progress value={percent(j.done, j.total)} />
              </Card>
            ))}
          </div>
        )}
      </Section>

      <Section title="Backup & exports" description="Take a backup before the event and again before judging, so you can keep going from a laptop if the internet drops.">
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border-[1.5px] border-frame bg-mint/60 px-4 py-3 shadow-[3px_3px_0_var(--color-shade)]">
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-ink">Full event backup</p>
            <p className="text-[13px] text-muted">One Excel file: registrations with check-in codes, teams, submissions, every judge&apos;s scores, the ranking, check-ins, meals, staff and the schedule. To save copies automatically, use <Link href="/admin/backups" className="underline">Backups</Link>.</p>
          </div>
          <Button asChild variant="brand"><a href={`/api/hackathons/${id}/backup`} download><Download /> Download backup (.xlsx)</a></Button>
        </div>
        <p className="mb-2 text-xs text-muted">Single CSV files. Values starting with = + - @ are escaped.</p>
        <div className="flex flex-wrap gap-2">
          {["registrations", "teams", "submissions", "attendance", "results"].map((t) => (
            <Button key={t} asChild variant="outline" size="sm"><a href={`/api/hackathons/${id}/export?type=${t}`}><Download /> {t[0]!.toUpperCase() + t.slice(1)}</a></Button>
          ))}
        </div>
      </Section>
    </>
  );
}
