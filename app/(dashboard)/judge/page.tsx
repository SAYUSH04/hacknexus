import Link from "next/link";
import { Gavel } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { listJudgeQueue } from "@/services/judging";
import { PageHeader, EmptyState } from "@/components/common/page";
import { StatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { percent } from "@/lib/utils";

export const metadata = { title: "Judging queue" };

export default async function JudgeQueuePage() {
  const user = await requireRole("JUDGE", "ADMIN");
  const queue = await listJudgeQueue(user.id);
  const done = queue.filter((a) => a.evaluation?.status === "SUBMITTED").length;
  const byEvent = Map.groupBy(queue, (a) => a.hackathon.id);
  return (
    <>
      <PageHeader title="Judging queue" description={queue.length ? `${done} of ${queue.length} evaluations submitted` : "Projects assigned to you appear here."} />
      {queue.length > 0 && <Progress value={percent(done, queue.length)} className="mb-8" />}
      {queue.length === 0 ? (
        <EmptyState icon={Gavel} title="Nothing assigned yet" description="Organisers assign projects after the submission deadline." />
      ) : (
        [...byEvent.values()].map((items) => (
          <section key={items[0]!.hackathon.id} className="mb-8">
            <h2 className="mb-3 text-[15px] font-semibold">{items[0]!.hackathon.title}</h2>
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
    </>
  );
}
