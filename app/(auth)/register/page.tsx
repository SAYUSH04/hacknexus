import type { Metadata } from "next";
import Link from "next/link";
import { sameSitePath } from "@/lib/same-site";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  // Someone on their way to a page (a team's join link, say) still gets there after switching forms.
  const { callbackUrl } = await searchParams;
  const next = typeof callbackUrl === "string" ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : "";
  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight">Create your account</h1>
      <p className="mb-8 mt-1.5 text-sm text-muted">Join hackathons, build a team and ship your project.</p>
      <RegisterForm next={sameSitePath(typeof callbackUrl === "string" ? callbackUrl : null)} />
      <p className="mt-8 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href={`/login${next}`} className="font-medium text-ink underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
