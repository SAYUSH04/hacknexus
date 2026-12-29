import { requireUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { navFor } from "@/components/layout/nav";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <AppShell user={{ id: user.id, name: user.name, email: user.email, role: user.role, tourSeen: !!user.tourSeen }} groups={navFor(user.role)}>
      {children}
    </AppShell>
  );
}
