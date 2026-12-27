"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn, signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { api } from "@/lib/client";

/** First sign-in with a temporary password: choose your own, then carry on signed in. */
export function SetPasswordForm({ email, askName }: { email: string; askName: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const next = String(f.get("newPassword") ?? "");
        if (next !== f.get("confirm")) return setError("New passwords don't match.");
        if (next === f.get("currentPassword")) return setError("Pick a password that's different from the temporary one.");
        setError(null);
        setBusy(true);
        try {
          await api("/api/me/password", { body: { currentPassword: f.get("currentPassword"), newPassword: next, ...(askName ? { name: f.get("name") } : {}) } });
        } catch (err) {
          setBusy(false);
          return setError((err as Error).message);
        }
        // The change ends the old session; sign straight back in with the new password.
        const res = await signIn("credentials", { email, password: next, redirect: false });
        if (!res || res.error) return signOut({ callbackUrl: "/login?reset=1" });
        router.replace("/dashboard");
        router.refresh();
      }}
    >
      {askName && (
        <Field label="Your full name" htmlFor="name" hint="As it should be on your certificate.">
          <Input id="name" name="name" autoComplete="name" required minLength={2} maxLength={80} />
        </Field>
      )}
      <Field label="Temporary password" htmlFor="currentPassword" hint="The one you were given with your login.">
        <PasswordInput id="currentPassword" name="currentPassword" autoComplete="current-password" required />
      </Field>
      <Field label="New password" htmlFor="newPassword" hint="8+ characters with a letter and a number.">
        <PasswordInput id="newPassword" name="newPassword" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm" error={error ?? undefined}>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
      </Field>
      <Button type="submit" loading={busy}>Save and continue</Button>
      <button type="button" className="text-[13px] text-muted underline" onClick={() => signOut({ callbackUrl: "/login" })}>Sign out instead</button>
    </form>
  );
}
