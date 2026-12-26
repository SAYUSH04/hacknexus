import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/session";
import { computeLeaderboard, scoreSpread } from "@/services/judging";
import { PrintButton } from "@/components/common/PrintButton";
import { DateTime } from "@/components/common/date-time";

export const metadata = { title: "Score sheet" };

/** One printable page with every judge's score per project, for sign-off. */
export default async function AdminScoreSheet({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("ADMIN");
  const { id } = await params;
  const [h, board, spread, judges, conflicts] = await Promise.all([
    prisma.hackathon.findUniqueOrThrow({ where: { id }, include: { criteria: { orderBy: { order: "asc" } } } }),
    computeLeaderboard(id),
    scoreSpread(id),
    prisma.eventStaff.findMany({ where: { hackathonId: id, role: "JUDGE" }, include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.judgeConflict.findMany({ where: { hackathonId: id }, include: { judge: { select: { name: true } }, submission: { select: { title: true } } } }),
  ]);
  const scoreOf = new Map(spread.rows.map((r) => [r.submissionId, new Map(r.scores.map((s) => [s.judgeId, s.score]))]));
  // Staff judges plus anyone who scored and was later removed from the event.
  const cols = [...judges.map((j) => ({ id: j.userId, name: j.user.name })), ...spread.judges.filter((x) => !judges.some((j) => j.userId === x.judgeId)).map((x) => ({ id: x.judgeId, name: x.name }))];
  const adjusted = h.fairScoring && board.some((r) => r.fair !== r.average);
  const coi = new Set(conflicts.map((c) => `${c.submissionId}:${c.judgeId}`));

  return (
    <div className="bg-surface p-6 text-ink print:p-0">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Official score sheet</p>
          <h1 className="text-2xl font-extrabold">{h.title}</h1>
          <p className="text-sm text-muted">Hackathon ID {h.slug} · printed <DateTime value={new Date()} /> · {h.resultsPublishedAt ? "results published" : "provisional, results not published"}</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Link href={`/admin/hackathons/${id}/judging`} className="self-center text-sm underline">Back</Link>
          <PrintButton />
        </div>
      </div>
      <p className="mb-3 text-[13px]">
        Criteria: {h.criteria.map((c) => `${c.name} (weight ${c.weight}, /${c.maxScore})`).join(" · ")}. Each judge&apos;s score is their weighted total out of 100; the final score is the average of submitted evaluations{h.fairScoring ? ", adjusted for how strict or generous each judge is" : ""}.
      </p>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-y-2 border-ink text-left">
            <th className="py-1.5 pr-2">#</th><th className="pr-2">Project / team</th>
            {cols.map((j) => <th key={j.id} className="px-1 text-right">{j.name}</th>)}
            <th className="px-1 text-right">Spread</th>{adjusted && <th className="px-1 text-right">Average</th>}<th className="pl-2 text-right">Final</th>
          </tr>
        </thead>
        <tbody>
          {board.map((r) => {
            const s = spread.rows.find((x) => x.submissionId === r.submissionId);
            return (
              <tr key={r.submissionId} className="border-b border-line">
                <td className="py-1.5 pr-2 font-mono">{r.rank}{r.tied ? "=" : ""}</td>
                <td className="pr-2"><b>{r.title}</b> <span className="text-muted">· {r.teamName}</span></td>
                {cols.map((j) => (
                  <td key={j.id} className="px-1 text-right tabular">{coi.has(`${r.submissionId}:${j.id}`) ? "COI" : scoreOf.get(r.submissionId)?.get(j.id) ?? "·"}</td>
                ))}
                <td className="px-1 text-right tabular">{s && s.scores.length > 1 ? s.spread : "—"}</td>
                {adjusted && <td className="px-1 text-right tabular">{r.evaluations ? r.average.toFixed(1) : "—"}</td>}
                <td className="pl-2 text-right font-bold tabular">{r.evaluations ? r.score.toFixed(1) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-muted">· = not scored by this judge · COI = judge declared a conflict of interest</p>
      {conflicts.length > 0 && (
        <div className="mt-4 text-[12px]">
          <p className="font-semibold">Declared conflicts of interest</p>
          <ul className="list-disc pl-5">{conflicts.map((c) => <li key={c.id}>{c.judge.name}: {c.submission.title}{c.reason ? ` (${c.reason})` : ""}</li>)}</ul>
        </div>
      )}
      <div className="mt-12 grid grid-cols-2 gap-10 text-[12px] sm:grid-cols-3">
        {["Chief judge", "Organiser", "Witness"].map((r) => <div key={r} className="border-t border-ink pt-1">{r}: name, signature, date</div>)}
      </div>
    </div>
  );
}
