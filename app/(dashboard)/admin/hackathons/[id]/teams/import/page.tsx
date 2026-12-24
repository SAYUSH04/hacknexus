import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { TeamImporter } from "@/components/admin/TeamImporter";
import { pluralize } from "@/lib/utils";

export default async function ImportTeamsPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const h = await prisma.hackathon.findUnique({ where: { id }, select: { title: true, formImport: { select: { sheetUrl: true, lastImportAt: true } } } });
  if (!h) notFound();
  // Made with "Create team logins" and still unnamed: nothing in the form can tell which team they are.
  const unnamed = await prisma.team.count({ where: { hackathonId: id, oneLogin: true, importKey: null, needsName: true } });
  return (
    <div className="space-y-5">
      <div>
        <Link href={`/admin/hackathons/${id}/teams`} className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink"><ChevronLeft className="size-3.5" /> Teams</Link>
        <h2 className="text-xl font-extrabold tracking-tight">Register teams from a Google Form</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">Use the sheet your form saves its answers in. Each answer becomes one team in {h.title}, with its leader and members. You see everything before anyone is registered.</p>
      </div>
      {unnamed > 0 && <p role="note" className="max-w-2xl rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">{pluralize(unnamed, "team")} made with Create team logins {unnamed === 1 ? "has" : "have"} no name yet. Teams from the form are added on top of {unnamed === 1 ? "it" : "them"}, so don&apos;t import a team that already got one of those logins.</p>}
      <TeamImporter hackathonId={id} savedUrl={h.formImport?.sheetUrl ?? null} lastImportAt={h.formImport?.lastImportAt?.toISOString() ?? null} />
    </div>
  );
}
