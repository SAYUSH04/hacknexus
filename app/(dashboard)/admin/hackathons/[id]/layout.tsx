import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/common/page";
import { PhaseBadge, StatusBadge } from "@/components/common/status";
import { EventNav } from "@/components/admin/EventNav";
import { StatusActions } from "@/components/admin/StatusActions";

export default async function AdminEventLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await prisma.hackathon.findUnique({ where: { id } });
  if (!h) notFound();
  const pending = await prisma.registration.count({ where: { hackathonId: id, status: "PENDING" } });
  return (
    <>
      <PageHeader
        back={{ href: "/admin/hackathons", label: "Hackathons" }}
        title={h.title}
        eyebrow={<div className="flex gap-2"><StatusBadge status={h.status} /><PhaseBadge hackathon={h} /></div>}
        actions={<StatusActions id={h.id} slug={h.slug} status={h.status} />}
      />
      <EventNav id={h.id} pending={pending} />
      {children}
    </>
  );
}
