import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/session";
import { PrintButton } from "@/components/common/PrintButton";
import { hackathonOrBack } from "../../_lookup";

export const metadata = { title: "Printable score sheet" };

/**
 * Paper backup for a judge: one block per submitted team with the criteria,
 * score boxes and room for notes. Scores already submitted are filled in.
 */
export default async function JudgeSheet({ params }: { params: Promise<{ code: string }> }) {
  const user = await requireRole("JUDGE", "ADMIN");
  const { code } = await params;
  const h = await hackathonOrBack(user, code);
  const subs = await prisma.submission.findMany({
    where: { hackathonId: h.id, status: "SUBMITTED", judgeConflicts: { none: { judgeId: user.id } } },
    orderBy: { team: { name: "asc" } },
    select: {
      id: true, title: true,
      team: { select: { name: true, members: { select: { user: { select: { name: true } } } } } },
      problemStatement: { select: { title: true } },
      track: { select: { name: true } },
      evaluations: { where: { judgeId: user.id, status: "SUBMITTED" }, select: { comments: true, scores: true } },
    },
  });
  const maxTotal = h.criteria.reduce((s, c) => s + c.maxScore, 0);

  return (
    <div className="text-ink">
      <div className="mb-6 flex items-start justify-between gap-4 print:mb-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Judge score sheet</p>
          <h1 className="text-2xl font-extrabold">{h.title}</h1>
          <p className="text-sm text-muted">Judge: {user.name} · Hackathon ID {h.slug} · {subs.length} teams</p>
        </div>
        <div className="flex items-center gap-3 print:hidden">
          <Link href={`/judge/h/${encodeURIComponent(h.slug)}`} className="text-sm underline">Back to teams</Link>
          <PrintButton />
        </div>
      </div>
      <p className="mb-4 text-[13px] text-muted print:hidden">Use this as a paper backup or for notes during demos. Scores only count once entered in HackNexus. Teams you declared a conflict with are left out.</p>
      {subs.length === 0 && <p className="text-sm text-muted">No submitted projects yet.</p>}
      <div className="space-y-4">
        {subs.map((s) => {
          const e = s.evaluations[0];
          const val = (cid: string) => e?.scores.find((x) => x.criterionId === cid)?.value;
          return (
            <section key={s.id} className="print-sheet rounded-md border-[1.5px] border-ink/70 bg-surface p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-bold">{s.team.name} <span className="font-normal text-muted">· {s.title}</span></h2>
                <span className="text-xs text-muted">{[s.track?.name, s.problemStatement && `Problem: ${s.problemStatement.title}`].filter(Boolean).join(" · ")}</span>
              </div>
              <p className="mb-2 text-xs text-muted">Members: {s.team.members.map((m) => m.user.name).join(", ")}</p>
              <table className="w-full border-collapse text-[12px]">
                <tbody>
                  {h.criteria.map((c) => (
                    <tr key={c.id} className="border-b border-line">
                      <td className="py-1.5 pr-2">{c.name} <span className="text-muted">(weight {c.weight})</span></td>
                      <td className="w-28 py-1 text-right"><span className="inline-block min-w-14 border-b border-ink px-1 text-center font-mono">{val(c.id) ?? "\u00a0"}</span> / {c.maxScore}</td>
                    </tr>
                  ))}
                  <tr><td className="py-1.5 pr-2 font-semibold">Total (raw)</td><td className="text-right"><span className="inline-block min-w-14 border-b border-ink px-1 text-center font-mono">{e ? h.criteria.reduce((sum, c) => sum + (val(c.id) ?? 0), 0) : "\u00a0"}</span> / {maxTotal}</td></tr>
                </tbody>
              </table>
              <p className="mt-2 text-xs font-semibold">Notes</p>
              {e?.comments ? <p className="text-[12px]">{e.comments}</p> : <div className="space-y-4 pt-3">{[0, 1].map((i) => <div key={i} className="border-b border-dotted border-ink/50" />)}</div>}
            </section>
          );
        })}
      </div>
      <div className="mt-10 grid max-w-md grid-cols-2 gap-8 text-[12px]"><div className="border-t border-ink pt-1">Signature</div><div className="border-t border-ink pt-1">Date</div></div>
    </div>
  );
}
