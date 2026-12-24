import Link from "next/link";
import { ScanLine } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/session";
import { attendanceSummary } from "@/services/attendance";
import { listHelpRequests, listTasks } from "@/services/operations";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Section, StatCard } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { RelativeTime } from "@/components/common/date-time";
import { Badge } from "@/components/ui/badge";
import { AnnouncementComposer, DeleteAnnouncement } from "@/components/ops/AnnouncementComposer";
import { LiveRefresh } from "@/components/ops/LiveRefresh";
import { TaskBoard } from "@/components/ops/TaskBoard";
import { HelpQueue } from "@/components/ops/HelpQueue";
import { DUTY_LABEL } from "@/lib/duties";
import { humanize } from "@/lib/utils";

export default async function OperationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireRole("ADMIN");
  const [announcements, summary, tasks, help, volunteers] = await Promise.all([
    prisma.announcement.findMany({ where: { hackathonId: id }, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }] }),
    attendanceSummary(id),
    listTasks(id),
    listHelpRequests(id),
    prisma.eventStaff.findMany({ where: { hackathonId: id, role: "VOLUNTEER" }, include: { user: { select: { id: true, name: true } } } }),
  ]);
  return (
    <div className="space-y-8">
      <div className="-mt-3 -mb-5 flex justify-end"><LiveRefresh seconds={20} /></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Inside now" value={summary.inside} />
        <StatCard label="Checked in" value={summary.attended} hint={`of ${summary.approved} approved`} />
        <StatCard label="Attendance rate" value={`${summary.rate}%`} />
        <div className="flex items-center justify-center rounded-lg border border-dashed border-line-strong p-4">
          <Button asChild><Link href={`/volunteer/${id}`}><ScanLine /> Open check-in desk</Link></Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>Post an announcement</CardTitle><CardDescription>&quot;Everyone&quot; announcements also appear on the public event page.</CardDescription></div></CardHeader>
          <CardContent><AnnouncementComposer hackathonId={id} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Announcements</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {announcements.length === 0 && <p className="text-sm text-muted">Nothing posted yet.</p>}
            {announcements.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-3 border-b border-line pb-3 last:border-0">
                <div>
                  <p className="text-sm font-medium">{a.title} {a.pinned && <Badge tone="brand">Pinned</Badge>}</p>
                  <p className="line-clamp-2 text-[13px] text-muted">{a.body}</p>
                  <p className="mt-1 text-xs text-faint">{humanize(a.audience)} · <RelativeTime value={a.createdAt} /></p>
                </div>
                <DeleteAnnouncement id={a.id} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Section title="Volunteer tasks"><TaskBoard hackathonId={id} tasks={tasks} volunteers={volunteers.map((v) => ({ ...v.user, name: v.duty ? `${v.user.name} (${DUTY_LABEL[v.duty]})` : v.user.name }))} meId={user.id} isAdmin /></Section>
      <div id="help" className="scroll-mt-20"><Section title="Help requests"><HelpQueue requests={help} meId={user.id} isAdmin /></Section></div>
      <Section title="Attendance report" description="Full check-in and check-out history.">
        <Button asChild variant="outline" size="sm"><a href={`/api/hackathons/${id}/export?type=attendance`}>Download attendance CSV</a></Button>
      </Section>
    </div>
  );
}
