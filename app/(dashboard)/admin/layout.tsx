import { requireRole } from "@/lib/auth/session";

// Every page under /admin is for admins only. Route handlers check again on the server.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole("ADMIN");
  return <>{children}</>;
}
