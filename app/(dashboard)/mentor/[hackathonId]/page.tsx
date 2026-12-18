import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { canActAs } from "@/services/hackathons";
import { listRequestsForMentor, listSlots, mentorStats } from "@/services/mentors";
import { PageHeader, StatCard } from "@/components/common/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRefresh } from "@/components/ops/LiveRefresh";
import { MentorRequestQueue, MentorSlotList, SlotCreator } from "@/components/mentors/MentorTools";

export default async function MentorEventPage({ params }: { params: Promise<{ hackathonId: string }> }) {
  const { hackathonId } = await params;
  const user = await requireRole("MENTOR", "ADMIN");
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId } });
  if (!h) notFound();
  if (!(await canActAs(user, hackathonId, "MENTOR"))) redirect("/mentor");

  const [slots, requests, stats] = await Promise.all([
    listSlots(hackathonId, { mentorId: user.id, from: new Date() }),
    listRequestsForMentor(user, hackathonId),
    mentorStats(hackathonId),
  ]);
  const active = requests.filter((r) => r.status === "OPEN" || r.status === "ACCEPTED");
  const done = requests.filter((r) => r.status === "RESOLVED").length;

  return (
    <>
      <PageHeader back={{ href: "/mentor", label: "Mentoring" }} title={h.title} description="New requests and bookings appear on their own." actions={<LiveRefresh />} />
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Open requests" value={stats.open} />
        <StatCard label="Being helped" value={stats.accepted} />
        <StatCard label="Resolved" value={stats.resolved} />
        <StatCard label="Slots booked" value={`${stats.booked}/${stats.slots}`} hint="Across all mentors" />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_440px]">
        <Card>
          <CardHeader><div><CardTitle>Requests</CardTitle><CardDescription>Open requests for any mentor, plus ones sent to you. {done ? `${done} resolved.` : ""}</CardDescription></div></CardHeader>
          <CardContent><MentorRequestQueue requests={active} mySlots={slots} meId={user.id} /></CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><div><CardTitle>Office hours</CardTitle><CardDescription>Pick a block of time and we split it into slots teams can book.</CardDescription></div></CardHeader>
            <CardContent><SlotCreator hackathonId={hackathonId} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Your upcoming slots</CardTitle></CardHeader>
            <CardContent><MentorSlotList slots={slots} /></CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
