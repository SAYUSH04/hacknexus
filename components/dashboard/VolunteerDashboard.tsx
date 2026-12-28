import Link from "next/link";
import { HandHelping, ListTodo, ScanLine, Trophy } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { CurrentUser } from "@/lib/auth/session";
import { listStaffHackathons } from "@/services/hackathons";
import { DUTY_LABEL } from "@/lib/duties";
import { announcementsFor } from "@/services/operations";
import { PageHeader, Section, StatCard, EmptyState } from "@/components/common/page";
import { PhaseBadge, StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { DateTime } from "@/components/common/date-time";
import { TourStart } from "@/components/nexi/TourStart";
import { AnnouncementList } from "./Announcements";

export async function VolunteerDashboard({ user }: { user: CurrentUser }) {
  const events = await listStaffHackathons(user.id, "VOLUNTEER");
  const ids = events.map((e) => e.id);
  const [tasks, openHelp, announcements, staff] = await Promise.all([
    prisma.volunteerTask.findMany({ where: { assigneeId: user.id, status: { not: "DONE" } }, include: { hackathon: { select: { title: true, id: true } } }, orderBy: { dueAt: "asc" } }),
    prisma.helpRequest.count({ where: { hackathonId: { in: ids }, status: { not: "RESOLVED" } } }),
    announcementsFor(user, { take: 5 }),
    prisma.eventStaff.findMany({ where: { userId: user.id, role: "VOLUNTEER" }, select: { hackathonId: true, responsibilities: true, duty: true } }),
  ]);
  // Listed latest first, so the last one still to come is the nearest.
  const now = new Date();
  const toured = events.filter((e) => e.endsAt > now).at(-1);
  return (
    <>
      {toured && <TourStart kind="volunteer" href={`/volunteer/${toured.id}`} />}
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} description="Your volunteer assignments, tasks and the help queue." actions={<Button asChild><Link href="/volunteer"><ScanLine /> Open volunteer desk</Link></Button>} />
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Assigned events" value={events.length} icon={Trophy} />
        <StatCard label="My open tasks" value={tasks.length} icon={ListTodo} href="/volunteer" />
        <StatCard label="Open help requests" value={openHelp} icon={HandHelping} href="/volunteer" />
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_340px]">
        <div>
          <Section title="Your events">
            {events.length === 0 ? (
              <EmptyState icon={Trophy} title="No events assigned yet" description="An organiser will add you to an event's volunteer team." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {events.map((h) => {
                  const mine = staff.find((s) => s.hackathonId === h.id);
                  return (
                  <Link key={h.id} href={`/volunteer/${h.id}`} className="rounded-lg border border-line bg-surface p-4 hover:border-line-strong">
                    <PhaseBadge hackathon={h} />
                    <p className="mt-2 font-medium">{h.title}</p>
                    <p className="mt-1 text-xs text-muted">{[mine?.duty && DUTY_LABEL[mine.duty], mine?.responsibilities].filter(Boolean).join(" · ") || "General support"}</p>
                  </Link>
                  );
                })}
              </div>
            )}
          </Section>
          <Section title="My tasks">
            {tasks.length === 0 ? (
              <EmptyState icon={ListTodo} title="No open tasks" />
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                {tasks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium">{t.title}</p>
                      <p className="text-xs text-muted">{t.hackathon.title}{t.dueAt && <> · due <DateTime value={t.dueAt} /></>}</p>
                    </div>
                    <StatusBadge status={t.status} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
        <Section title="Announcements"><AnnouncementList items={announcements} /></Section>
      </div>
    </>
  );
}
