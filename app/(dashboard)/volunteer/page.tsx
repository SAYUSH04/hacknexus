import Link from "next/link";
import { ScanLine } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/session";
import { listStaffHackathons } from "@/services/hackathons";
import { PageHeader, EmptyState } from "@/components/common/page";
import { PhaseBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";

export const metadata = { title: "Volunteer desk" };

export default async function VolunteerHome() {
  const user = await requireRole("VOLUNTEER", "ADMIN");
  const events = user.role === "ADMIN"
    ? await prisma.hackathon.findMany({ where: { status: "PUBLISHED" }, orderBy: { startsAt: "desc" } })
    : await listStaffHackathons(user.id, "VOLUNTEER");
  return (
    <>
      <PageHeader title="Volunteer desk" description="Pick an event to check people in, handle help requests and work through tasks." />
      {events.length === 0 ? <EmptyState icon={ScanLine} title="No events assigned" description="An organiser will add you to an event." /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((h) => (
            <Link key={h.id} href={`/volunteer/${h.id}`} className="rounded-lg border border-line bg-surface p-4 hover:border-line-strong">
              <PhaseBadge hackathon={h} />
              <p className="mt-2 font-medium">{h.title}</p>
              <p className="text-xs text-muted"><DateTime value={h.startsAt} format="date" />{h.location ? ` · ${h.location}` : ""}</p>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
