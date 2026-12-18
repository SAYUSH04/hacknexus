import { LiveRefresh } from "@/components/ops/LiveRefresh";
import Link from "next/link";
import { Gavel } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { computeLeaderboard, judgingProgress } from "@/services/judging";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/misc";
import { EmptyState } from "@/components/common/page";
import { AssignJudges, AutoAssign, PublishResults } from "@/components/admin/JudgingControls";
import { percent } from "@/lib/utils";

export default async function JudgingAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [h, judgesStaff, submissions, board, progress] = await Promise.all([
    prisma.hackathon.findUniqueOrThrow({ where: { id }, include: { criteria: { orderBy: { order: "asc" } } } }),
    prisma.eventStaff.findMany({ where: { hackathonId: id, role: "JUDGE" }, include: { user: { select: { id: true, name: true } } } }),
    prisma.submission.findMany({ where: { hackathonId: id, status: "SUBMITTED" }, include: { team: { select: { name: true } }, assignments: { include: { evaluation: { select: { status: true } } } } }, orderBy: { submittedAt: "asc" } }),
    computeLeaderboard(id),
    judgingProgress(id),
  ]);
  const judges = judgesStaff.map((j) => ({ id: j.user.id, name: j.user.name }));

  if (submissions.length === 0) {
    return <EmptyState icon={Gavel} title="No submitted projects yet" description="Assign judges and publish results once teams submit." />;
  }

  return (
    <div className="space-y-6">
      <div className="-mt-3 flex justify-end"><LiveRefresh seconds={20} /></div>
      <Card>
        <CardHeader>
          <div><CardTitle>Assignments</CardTitle><CardDescription>{judges.length} judges · {progress.submitted}/{progress.assigned} evaluations submitted</CardDescription></div>
          <AutoAssign hackathonId={id} judges={judges.length} />
        </CardHeader>
        <CardContent>
          {judges.length === 0 && <p className="mb-3 rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">Add judges under <Link href={`/admin/hackathons/${id}/people`} className="underline">Judges & volunteers</Link> first.</p>}
          <Progress value={percent(progress.submitted, progress.assigned)} className="mb-4" />
          <div className="overflow-hidden rounded-md border border-line">
            <Table>
              <THead><tr><TH>Project</TH><TH>Judges (click to toggle)</TH><TH className="text-right">Scored</TH></tr></THead>
              <TBody>
                {submissions.map((s) => (
                  <TR key={s.id}>
                    <TD><p className="font-medium">{s.title}</p><p className="text-xs text-muted">{s.team.name}</p></TD>
                    <TD><AssignJudges hackathonId={id} submissionId={s.id} judges={judges} assigned={s.assignments.map((a) => a.judgeId)} /></TD>
                    <TD className="text-right tabular text-[13px]">{s.assignments.filter((a) => a.evaluation?.status === "SUBMITTED").length}/{s.assignments.length}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader><div><CardTitle>Live leaderboard</CardTitle><CardDescription>Weighted average of submitted evaluations, out of 100. Visible to admins only until published.</CardDescription></div></CardHeader>
          <CardContent className="p-0">
            <Table>
              <THead><tr><TH>#</TH><TH>Project</TH>{h.criteria.map((c) => <TH key={c.id} className="text-right" title={c.name}>{c.name.split(" ")[0]}</TH>)}<TH className="text-right">Evals</TH><TH className="text-right">Score</TH></tr></THead>
              <TBody>
                {board.map((r) => (
                  <TR key={r.submissionId}>
                    <TD className="font-mono tabular">{r.rank}{r.tied && <Badge tone="warning" className="ml-1">tie</Badge>}</TD>
                    <TD><p className="font-medium">{r.title}</p><p className="text-xs text-muted">{r.teamName}{r.track ? ` · ${r.track}` : ""}</p></TD>
                    {h.criteria.map((c) => <TD key={c.id} className="text-right tabular text-[13px] text-muted">{r.evaluations ? r.criteria[c.name]?.toFixed(1) : "—"}</TD>)}
                    <TD className="text-right tabular text-[13px]">{r.evaluations}/{r.assigned}</TD>
                    <TD className="text-right font-semibold tabular">{r.evaluations ? r.score.toFixed(1) : "—"}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader><div><CardTitle>Publish results</CardTitle><CardDescription>Freezes the ranking, notifies every team and posts an announcement.</CardDescription></div></CardHeader>
          <CardContent><PublishResults hackathonId={id} published={!!h.resultsPublishedAt} rows={board.filter((r) => r.evaluations > 0)} /></CardContent>
        </Card>
      </div>
    </div>
  );
}
