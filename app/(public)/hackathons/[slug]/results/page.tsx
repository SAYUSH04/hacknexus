import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, GitBranch, Medal, PlayCircle, Trophy } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getHackathonBySlug } from "@/services/hackathons";
import { getPublicResults } from "@/services/judging";
import { Badge } from "@/components/ui/badge";
import { Mascot } from "@/components/common/mascot";
import { EmptyState } from "@/components/common/page";
import { safeUrl } from "@/lib/utils";

export const metadata = { title: "Results" };

export default async function ResultsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const h = await getHackathonBySlug(slug, await getCurrentUser());
  if (!h) notFound();
  const results = h.resultsPublishedAt ? await getPublicResults(h) : [];
  const winners = results.filter((r) => r.award);

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <Link href={`/hackathons/${h.slug}`} className="text-sm text-muted hover:text-ink">← {h.title}</Link>
      <h1 className="mt-3 flex items-center gap-3 text-3xl font-extrabold tracking-tight">{h.resultsPublishedAt && <Mascot mood="cheer" className="size-16 shrink-0" title="Nexi celebrating" />}Results</h1>

      {!h.resultsPublishedAt ? (
        <EmptyState className="mt-8" icon={Trophy} title="Results haven't been published yet" description="Judging may still be in progress. You'll be notified when they're out." />
      ) : (
        <>
          {winners.length > 0 && (
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {winners.map((r) => (
                <div key={r.id} className="relative overflow-hidden rounded-lg border-[1.5px] border-frame bg-[linear-gradient(140deg,#fff0b8,#fde3d3)] dark:bg-[linear-gradient(140deg,#6b4e10,#7a3328)] p-5 shadow-card">
                  <Medal className="size-6 text-warning" />
                  <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.18em] text-ink-2">{r.award}</p>
                  <p className="mt-1 text-lg font-semibold leading-snug">{r.submission.title}</p>
                  <p className="text-sm text-ink-2">{r.submission.team.name}</p>
                </div>
              ))}
            </div>
          )}

          {results.length > 0 && <div className="mt-10 overflow-hidden rounded-xl border border-line bg-surface">
            {results.map((r) => {
              const links = [
                { url: safeUrl(r.submission.githubUrl), icon: GitBranch, label: "Code" },
                { url: safeUrl(r.submission.liveUrl), icon: ExternalLink, label: "Live" },
                { url: safeUrl(r.submission.videoUrl), icon: PlayCircle, label: "Demo" },
              ].filter((l) => l.url);
              return (
                <div key={r.id} className="flex flex-col gap-3 border-b border-line px-5 py-4 last:border-0 sm:flex-row sm:items-center">
                  {r.rank != null && <div className="w-12 shrink-0 font-mono text-2xl font-semibold tabular text-ink">{r.rank}</div>}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{r.submission.title}</p>
                      {r.award && <Badge tone="dark">{r.award}</Badge>}
                      {!r.award && r.isFinalist && <Badge tone="brand">Finalist</Badge>}
                      {r.submission.track && <Badge>{r.submission.track.name}</Badge>}
                    </div>
                    <p className="text-[13px] text-muted">{r.submission.team.name}{r.submission.tagline ? ` · ${r.submission.tagline}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {links.map((l) => (
                      <a key={l.label} href={l.url!} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink">
                        <l.icon className="size-3.5" />{l.label}
                      </a>
                    ))}
                    {r.score != null && <span className="w-16 text-right font-mono text-sm tabular text-ink-2">{r.score.toFixed(1)}</span>}
                  </div>
                </div>
              );
            })}
          </div>}
          <p className="mt-3 text-xs text-muted">{h.resultsWinnersOnly ? "This event announces its winners and finalists. Thank you to every team that took part." : `Scores are weighted averages across judges, out of 100${h.fairScoring ? ", adjusted for how strict or generous each judge is" : ""}. Tied projects share a rank.`}</p>
        </>
      )}
    </div>
  );
}
