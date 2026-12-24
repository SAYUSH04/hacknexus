import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { hasStandInName } from "@/services/team-logins";
import { SetPasswordForm } from "@/components/auth/SetPasswordForm";

export const metadata = { title: "Choose your password" };

export default async function SetPasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/session-ended");
  if (!user.mustChangePassword) redirect("/dashboard");
  const askName = await hasStandInName(user);
  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight">Choose your own password</h1>
      <p className="mb-8 mt-1.5 text-sm text-muted">
        Welcome, {user.name}. You signed in as <span className="font-mono">{user.email}</span> with a temporary password. Set a private one to continue.
      </p>
      <SetPasswordForm email={user.email} askName={askName} />
    </>
  );
}
