import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { listStaffHackathons } from "@/services/hackathons";
import { EmptyState, PageHeader } from "@/components/common/page";
import { PhaseBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";

export const metadata = { title: "Mentoring" };

export default async function MentorHome() {
  const user = await requireRole("MENTOR", "ADMIN");
  const events = user.role === "ADMIN"
    ? await prisma.hackathon.findMany({ where: { status: "PUBLISHED" }, orderBy: { startsAt: "desc" } })
    : await listStaffHackathons(user.id, "MENTOR");
  const counts = await prisma.mentorRequest.groupBy({ by: ["hackathonId"], where: { hackathonId: { in: events.map((e) => e.id) }, status: "OPEN" }, _count: true });
  return (
    <>
      <PageHeader title="Mentoring" description="Publish office hours, see who booked you, and pick up requests from teams." />
      {events.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No events yet" description="An organiser adds you as a mentor from the event's People tab." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {events.map((h) => {
            const open = counts.find((c) => c.hackathonId === h.id)?._count ?? 0;
            return (
              <Link key={h.id} href={`/mentor/${h.id}`} className="rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong">
                <PhaseBadge hackathon={h} />
                <p className="mt-2 font-medium">{h.title}</p>
                <p className="mt-1 text-xs text-muted"><DateTime value={h.startsAt} format="date" /> · {open ? <span className="font-medium text-warning">{open} open request{open === 1 ? "" : "s"}</span> : "No open requests"}</p>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
