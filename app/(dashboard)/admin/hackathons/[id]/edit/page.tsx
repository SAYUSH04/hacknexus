import { requireRole } from "@/lib/auth/session";
import { orNotFound } from "@/lib/page";
import { getHackathonForAdmin } from "@/services/hackathons";
import { HackathonForm } from "@/components/admin/HackathonForm";

export default async function EditHackathonPage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const h = await orNotFound(getHackathonForAdmin(id));
  return <div className="max-w-3xl"><HackathonForm id={h.id} initial={h} /></div>;
}
