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
import { DeskOffline } from "./DeskOffline";
import { DUTY_LABEL, HELP_GOES_TO, type Duty } from "@/lib/duties";
import { listPerks } from "@/services/perks";

const DUTY_NOTE: Record<Duty, string> = {
  REGISTRATION: "Check teams in, register walk-ins, and hand out meals and swag.",
  TECHNICAL: "Technical requests from teams alert you. Tap \u201cI\u2019ll help\u201d so two people don\u2019t go to the same table.",
  SUPPORT: "Every help request alerts you, and you can step in on any desk.",
};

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
  const duty = volunteers.find((v) => v.user.id === user.id)?.duty ?? null;
  const open = help.filter((h) => h.status !== "RESOLVED");
  // Requests for this duty first; the sort keeps each group's own order.
  const forMe = (h: (typeof help)[number]) => !duty || HELP_GOES_TO[h.kind].includes(duty);
  const queue = [...open.filter(forMe), ...open.filter((h) => !forMe(h)), ...help.filter((h) => h.status === "RESOLVED")];

  const desk = (
    <DeskOffline hackathonId={hackathonId}>
      <div className="space-y-8">
      <Card data-tour="scan">
        <CardHeader><div><CardTitle>Check-in</CardTitle><CardDescription>Scan the QR pass from the participant&apos;s event page. A team lead can show the whole team&apos;s passes. Duplicate check-ins are blocked and re-entries are counted. If the Wi-Fi drops, keep going: names stay on this phone and check-ins are sent later.</CardDescription></div></CardHeader>
        <CardContent><CheckInScanner hackathonId={hackathonId} /></CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card data-tour="lookup">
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
      </div>
    </DeskOffline>
  );
  const helpQueue = <Section title="Help requests" data-tour="requests"><HelpQueue requests={queue} meId={user.id} isAdmin={user.role === "ADMIN"} /></Section>;
  const taskBoard = <Section title="Tasks" data-tour="tasks"><TaskBoard hackathonId={hackathonId} tasks={tasks} volunteers={volunteers.map((v) => v.user)} meId={user.id} isAdmin={user.role === "ADMIN"} /></Section>;
  const log = (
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
  );

  return (
    <div className="space-y-8">
      {duty && <p data-tour="duty" className="rounded-md border-[1.5px] border-frame/40 bg-butter/60 px-4 py-2.5 text-sm">Your duty: <b>{DUTY_LABEL[duty]}</b>. {DUTY_NOTE[duty]}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Inside now" value={summary.inside} />
        <StatCard label="Checked in" value={summary.attended} hint={`of ${summary.approved} approved`} />
        <StatCard label="Attendance rate" value={`${summary.rate}%`} />
        <StatCard label="Open help requests" value={open.length} />
      </div>
      {duty === "REGISTRATION" ? (
        <>{desk}{taskBoard}{log}<OtherTools label={`Help requests (${open.length} open)`}>{helpQueue}</OtherTools></>
      ) : duty === "TECHNICAL" ? (
        <>{helpQueue}{taskBoard}<OtherTools label="Check-in, walk-ins and meals">{desk}{log}</OtherTools></>
      ) : duty === "SUPPORT" ? (
        <>{helpQueue}{taskBoard}{desk}{log}</>
      ) : (
        <>{desk}{helpQueue}{taskBoard}{log}</>
      )}
    </div>
  );
}

/** Tools of the other duties: out of the way, but there when someone has to step in. */
function OtherTools({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-lg border-[1.5px] border-dashed border-line-strong">
      <summary data-tour="other" className="cursor-pointer px-4 py-3 text-sm font-semibold">{label} <span className="font-normal text-muted">· open if you&apos;re stepping in</span></summary>
      <div className="space-y-8 p-4 pt-2">{children}</div>
    </details>
  );
}
