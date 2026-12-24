import Link from "next/link";
import { ChevronLeft, FileText, Printer } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { listSheets } from "@/services/score-sheets";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/page";
import { PaperMarks } from "@/components/score-sheets/PaperMarks";

export const metadata = { title: "Paper score sheets" };

export default async function PaperJudgingPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("ADMIN");
  const { id } = await params;
  const [h, batches] = await Promise.all([
    prisma.hackathon.findUniqueOrThrow({ where: { id }, select: { slug: true, resultsPublishedAt: true } }),
    listSheets(id),
  ]);
  const make = <Button asChild variant="outline"><Link href={`/admin/score-sheets?event=${h.slug}`}><Printer /> Make score sheets</Link></Button>;
  return (
    <div className="space-y-6">
      <div className="-mt-3 flex flex-wrap items-center justify-between gap-2">
        <Link href={`/admin/hackathons/${id}/judging`} className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink"><ChevronLeft className="size-3.5" /> Judging & results</Link>
        {batches.length > 0 && make}
      </div>
      {batches.length ? (
        <PaperMarks hackathonId={id} batches={batches} published={!!h.resultsPublishedAt} />
      ) : (
        <EmptyState icon={FileText} title="No score sheets yet" description="Make the sheets here first. Only sheets printed from HackNexus can be read, because each one carries its own code." action={make} />
      )}
    </div>
  );
}
