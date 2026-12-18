import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { ParticipantDashboard } from "@/components/dashboard/ParticipantDashboard";
import { AdminDashboard } from "@/components/dashboard/AdminDashboard";
import { JudgeDashboard } from "@/components/dashboard/JudgeDashboard";
import { VolunteerDashboard } from "@/components/dashboard/VolunteerDashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser();
  const { denied } = await searchParams;
  // Mentors and sponsors have one main screen each, so it is their home.
  if (user.role === "MENTOR") redirect("/mentor");
  if (user.role === "SPONSOR") redirect("/sponsor");
  return (
    <>
      {denied && (
        <p className="mb-6 rounded-md border border-warning/20 bg-warning-soft px-4 py-2.5 text-sm text-warning">
          That page isn&apos;t available for your role, so you&apos;ve been brought back to your dashboard.
        </p>
      )}
      {user.role === "ADMIN" ? (
        <AdminDashboard user={user} />
      ) : user.role === "JUDGE" ? (
        <JudgeDashboard user={user} />
      ) : user.role === "VOLUNTEER" ? (
        <VolunteerDashboard user={user} />
      ) : (
        <ParticipantDashboard user={user} />
      )}
    </>
  );
}
