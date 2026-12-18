import { orNotFound } from "@/lib/page";
import { getHackathonForAdmin } from "@/services/hackathons";
import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CriteriaEditor, ProblemEditor, TrackEditor } from "@/components/admin/SetupEditors";

export default async function SetupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await orNotFound(getHackathonForAdmin(id));
  const locked = (await prisma.evaluation.count({ where: { status: "SUBMITTED", submission: { hackathonId: id } } })) > 0;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader><div><CardTitle>Themes and tracks</CardTitle><CardDescription>Teams pick a track; results can be filtered by it.</CardDescription></div></CardHeader>
        <CardContent><TrackEditor hackathonId={id} tracks={h.tracks} /></CardContent>
      </Card>
      <Card className="xl:row-span-2">
        <CardHeader><div><CardTitle>Judging criteria</CardTitle><CardDescription>Each judge scores every criterion. The final score is the weighted average across judges, out of 100.</CardDescription></div></CardHeader>
        <CardContent><CriteriaEditor hackathonId={id} criteria={h.criteria} locked={locked} /></CardContent>
      </Card>
      <Card>
        <CardHeader><div><CardTitle>Problem statements</CardTitle><CardDescription>Optional challenges teams can choose from.</CardDescription></div></CardHeader>
        <CardContent><ProblemEditor hackathonId={id} problems={h.problemStatements} tracks={h.tracks} /></CardContent>
      </Card>
    </div>
  );
}
