import { PageHeader } from "@/components/common/page";
import { HackathonForm } from "@/components/admin/HackathonForm";

export const metadata = { title: "New hackathon" };

export default function NewHackathonPage() {
  return (
    <>
      <PageHeader back={{ href: "/admin/hackathons", label: "Hackathons" }} title="New hackathon" description="It starts as a draft. Add tracks, criteria and staff, then publish when you're ready." />
      <div className="max-w-3xl"><HackathonForm /></div>
    </>
  );
}
