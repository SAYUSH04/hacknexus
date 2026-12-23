import { requireRole } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/common/page";
import { PhaseBadge, StatusBadge } from "@/components/common/status";
import { EventNav } from "@/components/admin/EventNav";
import { StatusActions } from "@/components/admin/StatusActions";

export default async function AdminEventLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const h = await prisma.hackathon.findUnique({ where: { id } });
  if (!h) notFound();
  const pending = await prisma.registration.count({ where: { hackathonId: id, status: "PENDING" } });
  return (
    <>
      <div className="print:hidden">
      <PageHeader
        back={{ href: "/admin/hackathons", label: "Hackathons" }}
        title={h.title}
        eyebrow={<div className="flex flex-wrap items-center gap-2"><StatusBadge status={h.status} /><PhaseBadge hackathon={h} /><span className="text-xs text-muted">Hackathon ID <code className="rounded bg-butter px-1.5 py-0.5 font-mono font-semibold text-ink">{h.slug}</code></span></div>}
        actions={<StatusActions id={h.id} slug={h.slug} status={h.status} />}
      />
      <EventNav id={h.id} pending={pending} />
      </div>
      {children}
    </>
  );
}
