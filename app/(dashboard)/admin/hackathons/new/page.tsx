import { requireRole } from "@/lib/auth/session";
import { PageHeader } from "@/components/common/page";
import { HackathonForm } from "@/components/admin/HackathonForm";

export const metadata = { title: "New hackathon" };

export default async function NewHackathonPage() {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  return (
    <>
      <PageHeader back={{ href: "/admin/hackathons", label: "Hackathons" }} title="New hackathon" description="Save it as a draft while you add tracks, criteria and staff, or publish it right away." />
      <div className="max-w-3xl"><HackathonForm /></div>
    </>
  );
}
