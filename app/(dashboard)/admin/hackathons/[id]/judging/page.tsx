import { requireRole } from "@/lib/auth/session";
import { LiveRefresh } from "@/components/ops/LiveRefresh";
import Link from "next/link";
import { Gavel } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { computeLeaderboard, judgingProgress, scoreSpread } from "@/services/judging";
import { Printer, ScanLine } from "lucide-react";
import { sheetProgress } from "@/services/score-sheets";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/misc";
import { EmptyState } from "@/components/common/page";
import { AssignJudges, AutoAssign, PublishResults, ReopenScores } from "@/components/admin/JudgingControls";
import { percent } from "@/lib/utils";

export default async function JudgingAdminPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [h, judgesStaff, submissions, board, progress, spread, paper] = await Promise.all([
    prisma.hackathon.findUniqueOrThrow({ where: { id }, include: { criteria: { orderBy: { order: "asc" } } } }),
    prisma.eventStaff.findMany({ where: { hackathonId: id, role: "JUDGE" }, include: { user: { select: { id: true, name: true } } } }),
    prisma.submission.findMany({ where: { hackathonId: id, status: "SUBMITTED" }, include: { team: { select: { name: true } }, assignments: { include: { evaluation: { select: { status: true } } } }, judgeConflicts: { select: { judgeId: true, reason: true } } }, orderBy: { submittedAt: "asc" } }),
    computeLeaderboard(id),
    judgingProgress(id),
    scoreSpread(id),
    sheetProgress(id),
  ]);
  const conflictCount = submissions.reduce((n, s) => n + s.judgeConflicts.length, 0);
  const judges = judgesStaff.map((j) => ({ id: j.user.id, name: j.user.name }));

  if (submissions.length === 0) {
    return (
      <div className="space-y-6">
        <PaperJudging id={id} slug={h.slug} paper={paper} />
        <EmptyState icon={Gavel} title="No submitted projects yet" description="Assign judges once teams submit online, or judge on paper: teams join the ranking when you upload their sheets." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="-mt-3 flex items-center justify-end gap-2">
        <Button asChild variant="outline" size="sm"><Link href={`/admin/hackathons/${id}/judging/sheet`}><Printer /> Print results sheet</Link></Button>
        <LiveRefresh seconds={20} />
      </div>
      <PaperJudging id={id} slug={h.slug} paper={paper} />
      <Card>
        <CardHeader>
          <div><CardTitle>Assignments</CardTitle><CardDescription>{judges.length} judges · {progress.submitted}/{progress.assigned} evaluations submitted{conflictCount ? ` · ${conflictCount} conflict${conflictCount === 1 ? "" : "s"} of interest (struck through)` : ""}</CardDescription></div>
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
                    <TD><AssignJudges hackathonId={id} submissionId={s.id} judges={judges} assigned={s.assignments.map((a) => a.judgeId)} conflicts={s.judgeConflicts} /></TD>
                    <TD className="text-right tabular text-[13px]">{s.assignments.filter((a) => a.evaluation?.status === "SUBMITTED").length}/{s.assignments.length}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {spread.rows.length > 0 && (
        <Card>
          <CardHeader><div><CardTitle>Score spread</CardTitle><CardDescription>How much judges agree, out of 100. A gap of 20+ points is worth a second look before you publish. Event average: {spread.overall}.{!h.resultsPublishedAt && " Wrong score? Press the pencil beside it, and that judge can correct it."}</CardDescription></div></CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-[1fr_300px]">
            <div className="overflow-x-auto rounded-md border border-line">
              <Table>
                <THead><tr><TH>Project</TH><TH>Each judge&apos;s score</TH><TH className="text-right">Range</TH><TH className="text-right">Spread</TH></tr></THead>
                <TBody>
                  {spread.rows.map((r) => (
                    <TR key={r.submissionId}>
                      <TD><p className="font-medium">{r.title}</p><p className="text-xs text-muted">{r.teamName}</p></TD>
                      <TD><div className="flex flex-wrap gap-1">{r.scores.map((x) => <span key={x.judgeId} className="rounded border border-line px-1.5 py-0.5 text-[12px] tabular"><span className="text-muted">{x.judgeName}</span> {x.score}{!h.resultsPublishedAt && !x.paper && <ReopenScores hackathonId={id} assignmentId={x.assignmentId} judge={x.judgeName} team={r.teamName} />}</span>)}</div></TD>
                      <TD className="text-right text-[13px] tabular text-muted">{r.scores.length > 1 ? `${r.min}–${r.max}` : "1 judge"}</TD>
                      <TD className="text-right">{r.scores.length > 1 ? <Badge tone={r.spread >= 20 ? "danger" : r.spread >= 10 ? "warning" : "success"}>{r.spread}</Badge> : "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
            <div>
              <p className="mb-2 text-[13px] font-semibold">Judge averages</p>
              <ul className="divide-y divide-line rounded-md border border-line text-sm">
                {spread.judges.map((j) => (
                  <li key={j.judgeId} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span>{j.name} <span className="text-xs text-muted">· {j.evaluations} scored</span></span>
                    <span className="tabular">{j.average} <span className={`text-xs ${Math.abs(j.vsEvent) >= 10 ? "font-semibold text-danger" : "text-muted"}`}>{j.vsEvent > 0 ? "+" : ""}{j.vsEvent}</span></span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">The second number is the gap from the event average. ±10 or more suggests a harsh or generous judge.</p>
            </div>
          </CardContent>
        </Card>
      )}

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
                    <TD><p className="font-medium">{r.title}</p><p className="text-xs text-muted">{r.teamName}{r.track ? ` · ${r.track}` : ""}</p>{r.tieBreak && <p className="mt-0.5 text-[11.5px] text-brand-ink">⚖ {r.tieBreak}</p>}</TD>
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
          <CardContent><PublishResults hackathonId={id} published={!!h.resultsPublishedAt} rows={board} /></CardContent>
        </Card>
      </div>
    </div>
  );
}

function PaperJudging({ id, slug, paper }: { id: string; slug: string; paper: { saved: number; expected: number } }) {
  const left = paper.expected - paper.saved;
  return (
    <Card>
      <CardHeader className="flex-wrap pb-5">
        <div>
          <CardTitle>Judging on paper</CardTitle>
          <CardDescription>
            {paper.expected === 0
              ? "Judges without a laptop or phone? Print score sheets, then upload the filled ones and the marks are read for you."
              : left > 0
                ? `${paper.saved} of ${paper.expected} sheets saved. ${left} still to upload before the ranking is complete. If a judge didn't come, remove them under People and their sheets stop counting.`
                : `All ${paper.expected} sheets are saved and in the ranking.`}
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href={`/admin/score-sheets?event=${slug}`}><Printer /> Make score sheets</Link></Button>
          <Button asChild variant={left > 0 ? "brand" : "outline"}><Link href={`/admin/hackathons/${id}/judging/paper`}><ScanLine /> Upload filled sheets</Link></Button>
        </div>
      </CardHeader>
    </Card>
  );
}
