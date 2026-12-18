import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/session";
import { canActAs } from "@/services/hackathons";
import { PageHeader } from "@/components/common/page";
import { VolunteerDesk } from "@/components/ops/VolunteerDesk";
import { LiveRefresh } from "@/components/ops/LiveRefresh";

export default async function VolunteerEventPage({ params }: { params: Promise<{ hackathonId: string }> }) {
  const { hackathonId } = await params;
  const user = await requireUser();
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId } });
  if (!h) notFound();
  if (!(await canActAs(user, hackathonId, "VOLUNTEER"))) redirect("/dashboard?denied=1");
  return (
    <>
      <PageHeader back={{ href: "/volunteer", label: "Volunteer desk" }} title={h.title} description={h.location ?? undefined} actions={<LiveRefresh seconds={20} />} />
      <VolunteerDesk hackathonId={hackathonId} user={user} />
    </>
  );
}
