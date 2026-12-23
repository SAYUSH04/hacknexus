import { requireRole } from "@/lib/auth/session";
import { ScanSearch } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { aiEnabled } from "@/lib/ai";
import { listFlags } from "@/services/similarity";
import { EmptyState } from "@/components/common/page";
import { ScanButton, SimilarityFlagCard } from "@/components/similarity/SimilarityBoard";

export default async function SimilarityPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [flags, submitted] = await Promise.all([listFlags(id), prisma.submission.count({ where: { hackathonId: id, status: "SUBMITTED" } })]);
  const pending = flags.filter((f) => f.status === "PENDING").length;
  const ai = aiEnabled();

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-2xl text-[13px] text-muted">
          <p>
            Compares every pair of the {submitted} submitted project{submitted === 1 ? "" : "s"}: wording, identical passages and shared repo or demo links.
            Teams on the same problem statement are compared without the statement&apos;s own words.
          </p>
          <p className="mt-1.5">A flag is only a prompt to look. It never changes scores, and teams don&apos;t see it. Talk to both teams before drawing conclusions.</p>
        </div>
        <ScanButton hackathonId={id} />
      </div>
      {flags.length === 0 ? (
        <EmptyState icon={ScanSearch} title="Nothing flagged" description={submitted < 2 ? "Run the check once at least two projects are submitted." : "Run the check after the deadline, or again after late edits."} />
      ) : (
        <>
          <p className="mb-3 text-sm font-medium">{pending} pair{pending === 1 ? "" : "s"} waiting for review · {flags.length} total</p>
          <div className="grid gap-4 xl:grid-cols-2">{flags.map((f) => <SimilarityFlagCard key={f.id} flag={f} aiEnabled={ai} />)}</div>
        </>
      )}
    </>
  );
}
