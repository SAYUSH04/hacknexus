import Link from "next/link";
import { CheckCircle2, ClipboardList, Gavel, Trophy } from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { listJudgeQueue } from "@/services/judging";
import { listStaffHackathons } from "@/services/hackathons";
import { announcementsFor } from "@/services/operations";
import { PageHeader, Section, StatCard, EmptyState } from "@/components/common/page";
import { PhaseBadge, StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/misc";
import { AnnouncementList } from "./Announcements";
import { extras } from "@/lib/features";
import { percent } from "@/lib/utils";

export async function JudgeDashboard({ user }: { user: CurrentUser }) {
  const [queue, events, announcements] = await Promise.all([
    listJudgeQueue(user.id),
    listStaffHackathons(user.id, "JUDGE"),
    announcementsFor(user, { take: 5 }),
  ]);
  const done = queue.filter((a) => a.evaluation?.status === "SUBMITTED").length;
  const pending = queue.filter((a) => a.evaluation?.status !== "SUBMITTED" && !a.hackathon.resultsPublishedAt);

  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} description="Your judging assignments across events." actions={<Button asChild><Link href="/judge"><Gavel /> {extras.judgeQueue ? "Open judging queue" : "Start judging"}</Link></Button>} />
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Assigned events" value={events.length} icon={Trophy} />
        <StatCard label="Assigned projects" value={queue.length} icon={ClipboardList} />
        <StatCard label="To evaluate" value={pending.length} icon={Gavel} href="/judge" />
        <StatCard label="Completed" value={done} hint={<Progress value={percent(done, queue.length)} className="mt-1" />} icon={CheckCircle2} />
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_340px]">
        <Section title="Next up">
          {pending.length === 0 ? (
            <EmptyState icon={CheckCircle2} title={queue.length ? "All caught up" : "No projects assigned yet"} description={queue.length ? "Every project assigned to you has been scored." : "Open an event with its hackathon ID to choose teams, or wait for an organiser to assign some."} />
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {pending.slice(0, 6).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{a.submission.title}</p>
                    <p className="text-xs text-muted">{a.submission.team.name} · {a.hackathon.title}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={a.evaluation?.status ?? "TODO"} label={a.evaluation ? "Draft saved" : "Not started"} />
                    <Button asChild size="sm" variant="outline"><Link href={extras.judgeQueue ? `/judge/${a.id}` : `/judge/h/${encodeURIComponent(a.hackathon.slug)}/${a.submission.teamId}`}>Score</Link></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {events.length > 0 && (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {events.map((h) => (
                <Link key={h.id} href={`/judge/h/${encodeURIComponent(h.slug)}`} className="rounded-lg border border-line bg-surface p-4 hover:border-line-strong">
                  <PhaseBadge hackathon={h} />
                  <p className="mt-2 font-medium">{h.title}</p>
                  <p className="mt-1 text-xs text-muted">See the teams and score them</p>
                </Link>
              ))}
            </div>
          )}
        </Section>
        <Section title="Announcements"><AnnouncementList items={announcements} /></Section>
      </div>
    </>
  );
}
