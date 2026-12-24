import Link from "next/link";
import { Gavel } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { listJudgeQueue } from "@/services/judging";
import { listStaffHackathons } from "@/services/hackathons";
import { prisma } from "@/lib/prisma";
import { Window } from "@/components/common/retro";
import { HackathonCodeForm } from "@/components/judge/HackathonCodeForm";
import { PageHeader, EmptyState } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { extras } from "@/lib/features";
import { percent } from "@/lib/utils";

export const metadata = { title: "Judging" };

export default async function JudgeQueuePage({ searchParams }: { searchParams: Promise<{ code?: string; missing?: string }> }) {
  const user = await requireRole("JUDGE", "ADMIN");
  const sp = await searchParams;
  const [queue, events] = await Promise.all([
    extras.judgeQueue ? listJudgeQueue(user.id) : [],
    user.role === "ADMIN"
      ? prisma.hackathon.findMany({ where: { status: "PUBLISHED" }, orderBy: { startsAt: "desc" }, take: 8 })
      : listStaffHackathons(user.id, "JUDGE"),
  ]);
  const done = queue.filter((a) => a.evaluation?.status === "SUBMITTED").length;
  const byEvent = Map.groupBy(queue, (a) => a.hackathon.id);
  return (
    <>
      <PageHeader title="Judging" description={`Enter the hackathon ID to see every team${extras.judgeQueue ? ", or work through the projects an organiser assigned to you" : ". Projects assigned to you are marked there"}.`} />
      <Window title="open_hackathon.exe" tone="butter" className="mb-8" bodyClassName="grid gap-6 p-5 md:grid-cols-[1fr_auto] md:items-start">
        <HackathonCodeForm defaultValue={sp.code} error={sp.missing ? "No hackathon with that ID is assigned to you. Check the ID with the organiser." : undefined} />
        {events.length > 0 && (
          <div className="md:max-w-sm">
            <p className="mb-1.5 text-[13px] font-medium text-ink-2">Your events</p>
            <div className="flex flex-wrap gap-2">
              {events.map((h) => (
                <Link key={h.id} href={`/judge/h/${encodeURIComponent(h.slug)}`} className="rounded-md border-[1.5px] border-line-strong bg-surface px-2.5 py-1.5 text-sm hover:border-frame">
                  <span className="font-medium">{h.title}</span> <span className="font-mono text-xs text-muted">{h.slug}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </Window>
      {extras.judgeQueue && <>
      <h2 className="mb-2 text-lg font-bold">Assigned to you</h2>
      <p className="mb-4 text-sm text-muted">{queue.length ? `${done} of ${queue.length} evaluations submitted` : "Projects an organiser assigns to you appear here."}</p>
      {queue.length > 0 && <Progress value={percent(done, queue.length)} className="mb-8" />}
      {queue.length === 0 ? (
        <EmptyState icon={Gavel} title="Nothing assigned yet" description="You can still open a hackathon by its ID above and choose teams to evaluate." />
      ) : (
        [...byEvent.values()].map((items) => (
          <section key={items[0]!.hackathon.id} className="mb-8">
            <h2 className="mb-3 text-[15px] font-bold">{items[0]!.hackathon.title}</h2>
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              <Table>
                <THead><tr><TH>Project</TH><TH>Track</TH><TH>Tech</TH><TH>Status</TH><TH /></tr></THead>
                <TBody>
                  {items.map((a) => {
                    const locked = !!a.hackathon.resultsPublishedAt;
                    const status = a.evaluation?.status ?? "TODO";
                    return (
                      <TR key={a.id}>
                        <TD><p className="font-medium">{a.submission.title}</p><p className="text-xs text-muted">{a.submission.team.name}{a.submission.tagline ? ` · ${a.submission.tagline}` : ""}</p></TD>
                        <TD className="text-[13px] text-muted">{a.submission.track?.name ?? "—"}</TD>
                        <TD><div className="flex max-w-xs flex-wrap gap-1">{a.submission.technologies.slice(0, 4).map((t) => <Badge key={t}>{t}</Badge>)}</div></TD>
                        <TD><StatusBadge status={status} label={status === "TODO" ? "Not started" : status === "DRAFT" ? "Draft" : "Submitted"} /></TD>
                        <TD className="text-right"><Button asChild size="sm" variant={status === "SUBMITTED" || locked ? "ghost" : "outline"}><Link href={`/judge/${a.id}`}>{status === "SUBMITTED" || locked ? "View" : "Score"}</Link></Button></TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>
          </section>
        ))
      )}
      </>}
    </>
  );
}
