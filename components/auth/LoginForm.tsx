"use client";

import { useEffect, useState } from "react";
import { clearDeviceData } from "@/components/pwa/device";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

const ERRORS: Record<string, string> = {
  invalid_credentials: "That email and password don't match an account.",
  rate_limited: "Too many sign-in attempts. Wait a few minutes and try again.",
  wrong_code: "That code is wrong or was already used. Wait for the next one, or use a recovery code.",
  account_disabled: "This account has been deactivated. Contact an organiser.",
};

/**
 * Parsed the way the browser will, because "/\\evil.com" and "/<tab>/evil.com"
 * look like paths but lead to another site.
 */
function sameSitePath(raw: string) {
  try {
    const base = "https://same-site.invalid";
    const url = new URL(raw, base);
    if (raw.startsWith("/") && url.origin === base) return url.pathname + url.search + url.hash;
  } catch {
    /* fall through */
  }
  return "/dashboard";
}

export function LoginForm() {
  // A new sign-in on a shared device must never see the last person's saved pages.
  useEffect(() => { void clearDeviceData({ unsubscribe: false }); }, []);
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Set once the password was right and the account also asks for a code.
  const [login, setLogin] = useState<{ email: string; password: string } | null>(null);

  // Only allow same-site redirects after login.
  const raw = params.get("callbackUrl") ?? "/dashboard";
  const callbackUrl = sameSitePath(raw);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const details = login ?? { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") };
    const res = await signIn("credentials", { ...details, ...(login ? { code: String(form.get("code") ?? "") } : {}), redirect: false });
    setLoading(false);
    if (res?.code === "code_needed") {
      setLogin(details);
      return;
    }
    if (!res || res.error) {
      setError(ERRORS[res?.code ?? ""] ?? ERRORS.invalid_credentials!);
      return;
    }
    router.replace(callbackUrl);
    router.refresh();
  }

  if (login) {
    return (
      <form key="code" onSubmit={onSubmit} className="grid gap-4" noValidate>
        {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <Field label="Code from your authenticator app" htmlFor="code" hint="Lost your phone? Type one of your recovery codes instead.">
          <Input id="code" name="code" autoComplete="one-time-code" required autoFocus maxLength={20} />
        </Field>
        <Button type="submit" size="lg" loading={loading} className="mt-2">Continue</Button>
        <button type="button" className="text-[13px] text-muted underline" onClick={() => { setLogin(null); setError(null); }}>Use a different account</button>
      </form>
    );
  }

  return (
    <form key="password" onSubmit={onSubmit} className="grid gap-4" noValidate>
      {params.get("registered") && !error && (
        <p className="rounded-md bg-success-soft px-3 py-2 text-sm text-success">Account created. Sign in to continue.</p>
      )}
      {params.get("reset") && !error && (
        <p className="rounded-md bg-success-soft px-3 py-2 text-sm text-success">Password updated. Sign in with your new password.</p>
      )}
      {params.get("ended") && !error && (
        <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">Your session has ended. Sign in again to continue.</p>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </Field>
      <Field
        label={
          <span className="flex items-center justify-between">
            Password
            <Link href="/forgot-password" className="text-xs font-normal text-muted hover:text-ink">
              Forgot password?
            </Link>
          </span>
        }
        htmlFor="password"
      >
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" size="lg" loading={loading} className="mt-2">
        Sign in
      </Button>
    </form>
  );
}
