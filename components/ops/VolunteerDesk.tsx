import { prisma } from "@/lib/prisma";
import type { CurrentUser } from "@/lib/auth/session";
import { attendanceSummary, recentAttendance } from "@/services/attendance";
import { listHelpRequests, listTasks } from "@/services/operations";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard, Section } from "@/components/common/page";
import { RelativeTime } from "@/components/common/date-time";
import { Badge } from "@/components/ui/badge";
import { CheckInScanner } from "./CheckInScanner";
import { TaskBoard } from "./TaskBoard";
import { HelpQueue } from "./HelpQueue";
import { AttendeeLookup, WalkInForm } from "./DeskTools";
import { PerkScanner } from "./PerkScanner";
import { listPerks } from "@/services/perks";

/** Check-in, tasks, help queue and attendance log for one event. Shared by volunteers and admins. */
export async function VolunteerDesk({ hackathonId, user }: { hackathonId: string; user: CurrentUser }) {
  const [summary, recent, tasks, help, volunteers, perks] = await Promise.all([
    attendanceSummary(hackathonId),
    recentAttendance(hackathonId, 15),
    listTasks(hackathonId),
    listHelpRequests(hackathonId),
    prisma.eventStaff.findMany({ where: { hackathonId, role: "VOLUNTEER" }, include: { user: { select: { id: true, name: true } } } }),
    listPerks(hackathonId),
  ]);
  const openHelp = help.filter((h) => h.status !== "RESOLVED").length;
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Inside now" value={summary.inside} />
        <StatCard label="Checked in" value={summary.attended} hint={`of ${summary.approved} approved`} />
        <StatCard label="Attendance rate" value={`${summary.rate}%`} />
        <StatCard label="Open help requests" value={openHelp} />
      </div>
      <Card>
        <CardHeader><div><CardTitle>Check-in</CardTitle><CardDescription>Scan the QR pass from the participant&apos;s event page. Duplicate check-ins are blocked and re-entries are counted.</CardDescription></div></CardHeader>
        <CardContent><CheckInScanner hackathonId={hackathonId} /></CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>Find a participant</CardTitle><CardDescription>No phone or QR pass? Search by name, email or team and check them in by hand.</CardDescription></div></CardHeader>
          <CardContent><AttendeeLookup hackathonId={hackathonId} /></CardContent>
        </Card>
        <Card>
          <CardHeader><div><CardTitle>Walk-in registration</CardTitle><CardDescription>Register someone at the desk. Their registration is approved on the spot, within the seat limit.</CardDescription></div></CardHeader>
          <CardContent><WalkInForm hackathonId={hackathonId} /></CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><div><CardTitle>Meals &amp; swag</CardTitle><CardDescription>Pick what you&apos;re handing out and scan each pass. Everyone gets each item once.</CardDescription></div></CardHeader>
        <CardContent><PerkScanner hackathonId={hackathonId} perks={perks.perks} approved={perks.approved} isAdmin={user.role === "ADMIN"} /></CardContent>
      </Card>
      <Section title="Help requests"><HelpQueue requests={help} meId={user.id} /></Section>
      <Section title="Tasks"><TaskBoard hackathonId={hackathonId} tasks={tasks} volunteers={volunteers.map((v) => v.user)} meId={user.id} isAdmin={user.role === "ADMIN"} /></Section>
      <Section title="Recent attendance">
        {recent.length === 0 ? <p className="text-sm text-muted">No check-ins yet.</p> : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface text-sm">
            {recent.map((a) => (
              <li key={a.id} className="flex items-center justify-between px-4 py-2.5">
                <span><span className="font-medium">{a.user.name}</span> <Badge tone={a.type === "CHECK_IN" ? "success" : "neutral"}>{a.type === "CHECK_IN" ? "in" : "out"}</Badge></span>
                <span className="text-xs text-muted">by {a.recordedBy.name} · <RelativeTime value={a.createdAt} /></span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
