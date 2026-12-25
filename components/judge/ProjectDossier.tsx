import { ExternalLink, FileText, GitBranch, PlayCircle, Presentation, Crown } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/misc";
import { megabytes } from "@/lib/deck";
import { fileHref, safeUrl, humanize } from "@/lib/utils";

type Member = {
  role: "LEADER" | "MEMBER";
  user: { id: string; name: string; organization: string | null; skills: string[]; experienceLevel: string | null; preferredRole: string | null; githubUrl: string | null; linkedinUrl: string | null };
};
type Submission = {
  title: string;
  tagline: string | null;
  description: string;
  problem: string | null;
  solution: string | null;
  technologies: string[];
  githubUrl: string | null;
  liveUrl: string | null;
  presentationUrl: string | null;
  videoUrl: string | null;
  screenshots: string[];
  documents: string[];
  track: { name: string } | null;
  problemStatement: { title: string; description: string } | null;
};

const Label = ({ children }: { children: React.ReactNode }) => <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{children}</p>;

/** Team members: who they are and what they bring. */
export function TeamMembersCard({ teamName, members }: { teamName: string; members: Member[] }) {
  return (
    <Card>
      <CardHeader><div><CardTitle>Team {teamName}</CardTitle><CardDescription>{members.length} member{members.length === 1 ? "" : "s"}</CardDescription></div></CardHeader>
      <CardContent>
        <ul className="grid gap-3 sm:grid-cols-2">
          {members.map((m) => {
            const gh = safeUrl(m.user.githubUrl);
            const li = safeUrl(m.user.linkedinUrl);
            return (
              <li key={m.user.id} className="rounded-md border border-line p-3">
                <div className="flex items-center gap-2.5">
                  <Avatar name={m.user.name} size="sm" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-medium">{m.user.name}{m.role === "LEADER" && <span title="Team leader" className="inline-flex items-center gap-0.5 rounded bg-butter px-1 text-[11px] font-semibold"><Crown className="size-3" /> Lead</span>}</p>
                    <p className="truncate text-xs text-muted">{[m.user.preferredRole, m.user.organization, m.user.experienceLevel && humanize(m.user.experienceLevel)].filter(Boolean).join(" · ") || "No profile details"}</p>
                  </div>
                </div>
                {m.user.skills.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{m.user.skills.slice(0, 6).map((s) => <Badge key={s}>{s}</Badge>)}</div>}
                {(gh || li) && (
                  <div className="mt-2 flex gap-3 text-xs">
                    {gh && <a href={gh} target="_blank" rel="noopener noreferrer nofollow" className="underline">GitHub</a>}
                    {li && <a href={li} target="_blank" rel="noopener noreferrer nofollow" className="underline">LinkedIn</a>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Problem statement, proposed solution, links and screenshots of one project. */
export function ProjectDossier({ s, deck }: { s: Submission & { teamId: string }; deck: { size: number } | null }) {
  const links = [
    { u: deck && `/api/teams/${s.teamId}/deck`, i: Presentation, l: `Download PPT${deck ? ` (${megabytes(deck.size)})` : ""}` },
    { u: safeUrl(s.githubUrl), i: GitBranch, l: "Repository" },
    { u: safeUrl(s.liveUrl), i: ExternalLink, l: "Live demo" },
    { u: safeUrl(s.presentationUrl), i: Presentation, l: "Slides link" },
    { u: safeUrl(s.videoUrl), i: PlayCircle, l: "Video" },
    ...s.documents.map((d, n) => ({ u: fileHref(d), i: FileText, l: `Document ${n + 1}` })),
  ].filter((x) => x.u);
  return (
    <>
      {s.problemStatement && (
        <Card className="border-frame bg-butter/40">
          <CardHeader><div><CardDescription className="font-semibold uppercase tracking-wide">Problem statement chosen</CardDescription><CardTitle>{s.problemStatement.title}</CardTitle></div></CardHeader>
          <CardContent><p className="prose-plain text-sm text-ink-2">{s.problemStatement.description}</p></CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Proposed solution</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div>
            <p className="text-base font-semibold">{s.title}</p>
            {s.tagline && <p className="text-muted">{s.tagline}</p>}
          </div>
          <div className="flex flex-wrap gap-1">{s.track && <Badge tone="brand">{s.track.name}</Badge>}{s.technologies.map((t) => <Badge key={t}>{t}</Badge>)}</div>
          {s.problem && <div><Label>The problem, in their words</Label><p className="prose-plain text-ink-2">{s.problem}</p></div>}
          {s.solution && <div><Label>Their solution</Label><p className="prose-plain text-ink-2">{s.solution}</p></div>}
          <div><Label>Project description</Label><p className="prose-plain text-ink-2">{s.description}</p></div>
        </CardContent>
      </Card>
      {links.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Links</CardTitle></CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {links.map((x) => <a key={x.l} href={x.u!} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm hover:bg-sunken"><x.i className="size-4 text-muted" />{x.l}</a>)}
          </CardContent>
        </Card>
      )}
      {s.screenshots.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Screenshots</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {s.screenshots.map((src) => fileHref(src) && (
              // eslint-disable-next-line @next/next/no-img-element
              <a key={src} href={fileHref(src)!} target="_blank" rel="noopener noreferrer nofollow"><img src={fileHref(src)!} alt="Project screenshot" className="aspect-video w-full rounded-md border border-line object-cover" loading="lazy" referrerPolicy="no-referrer" /></a>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  );
}
