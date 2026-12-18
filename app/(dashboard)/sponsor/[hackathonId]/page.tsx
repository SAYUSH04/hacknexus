import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { orNotFound } from "@/lib/page";
import { sponsorTalent } from "@/services/sponsors";
import { EmptyState, PageHeader } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { humanize, safeUrl } from "@/lib/utils";

export default async function SponsorTalentPage({ params }: { params: Promise<{ hackathonId: string }> }) {
  const { hackathonId } = await params;
  const user = await requireRole("SPONSOR", "ADMIN");
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { title: true } });
  if (!h) notFound();
  const people = await orNotFound(sponsorTalent(user, hackathonId));
  return (
    <>
      <PageHeader
        back={{ href: "/sponsor", label: "Sponsor portal" }}
        title={`Participants · ${h.title}`}
        description="Only approved participants who ticked “share my profile with sponsors” appear here. Please respect that and reach out about relevant roles or prizes only."
        actions={people.length > 0 && <Button asChild variant="outline"><a href={`/api/hackathons/${hackathonId}/talent`}>Download CSV</a></Button>}
      />
      {people.length === 0 ? (
        <EmptyState icon={Users} title="Nobody has opted in yet" description="Participants choose this in their profile. Check back during the event." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <Table>
            <THead><TR><TH>Name</TH><TH>Skills</TH><TH>Team and project</TH><TH>Links</TH></TR></THead>
            <TBody>
              {people.map((p) => (
                <TR key={p.id}>
                  <TD><p className="font-medium">{p.name}</p><p className="text-xs text-muted">{p.email}{p.organization ? ` · ${p.organization}` : ""}{p.experienceLevel ? ` · ${humanize(p.experienceLevel)}` : ""}</p></TD>
                  <TD><div className="flex max-w-xs flex-wrap gap-1">{p.skills.slice(0, 6).map((s) => <Badge key={s}>{s}</Badge>)}</div></TD>
                  <TD className="text-[13px]">{p.team ?? <span className="text-muted">No team</span>}{p.project && <p className="text-muted">{p.projectUrl && safeUrl(p.projectUrl) ? <a href={safeUrl(p.projectUrl)!} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">{p.project}</a> : p.project}</p>}</TD>
                  <TD className="space-x-3 text-[13px]">
                    {safeUrl(p.githubUrl) && <a className="text-brand hover:underline" href={safeUrl(p.githubUrl)!} target="_blank" rel="noopener noreferrer nofollow">GitHub</a>}
                    {safeUrl(p.linkedinUrl) && <a className="text-brand hover:underline" href={safeUrl(p.linkedinUrl)!} target="_blank" rel="noopener noreferrer nofollow">LinkedIn</a>}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </>
  );
}
