import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/PasswordResetForms";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight">Choose a new password</h1>
      <p className="mb-8 mt-1.5 text-sm text-muted">Reset links work once and expire after 30 minutes.</p>
      {token ? (
        <ResetPasswordForm token={token} />
      ) : (
        <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          This link is missing its token. <Link href="/forgot-password" className="underline">Request a new one.</Link>
        </p>
      )}
    </>
  );
}
