import { requireRole } from "@/lib/auth/session";
import { orNotFound } from "@/lib/page";
import { getHackathonForAdmin } from "@/services/hackathons";
import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CriteriaEditor, ProblemEditor, TrackEditor } from "@/components/admin/SetupEditors";
import { RubricPresets, TieBreakToggle } from "@/components/admin/RubricPresets";
import { listRubrics } from "@/services/rubrics";
import { listProblemDrafts } from "@/services/problems";

export default async function SetupPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const h = await orNotFound(getHackathonForAdmin(id));
  const [locked, presets, drafts] = await Promise.all([
    prisma.evaluation.count({ where: { status: "SUBMITTED", submission: { hackathonId: id } } }).then((n) => n > 0),
    listRubrics(),
    listProblemDrafts(id),
  ]);
  const cascade = [...h.criteria].sort((a, b) => b.weight - a.weight || a.order - b.order).map((c) => c.name);
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader><div><CardTitle>Themes and tracks</CardTitle><CardDescription>Teams pick a track; results can be filtered by it.</CardDescription></div></CardHeader>
        <CardContent><TrackEditor hackathonId={id} tracks={h.tracks} /></CardContent>
      </Card>
      <Card className="xl:row-span-2">
        <CardHeader><div><CardTitle>Judging criteria</CardTitle><CardDescription>Each judge scores every criterion. The final score is the weighted average across judges, out of 100.</CardDescription></div></CardHeader>
        <CardContent className="space-y-5">
          <RubricPresets hackathonId={id} presets={presets} hasCriteria={h.criteria.length > 0} locked={locked} />
          <CriteriaEditor hackathonId={id} criteria={h.criteria} locked={locked} />
          <TieBreakToggle hackathonId={id} on={h.autoTieBreak} cascade={cascade} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><div><CardTitle>Problem statements</CardTitle><CardDescription>Save them as drafts now. Only organisers see a draft. Publish shows it to everyone at once.</CardDescription></div></CardHeader>
        <CardContent><ProblemEditor hackathonId={id} problems={h.problemStatements} drafts={drafts} tracks={h.tracks} /></CardContent>
      </Card>
    </div>
  );
}
