"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn, signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { api } from "@/lib/client";

/** First sign-in with a temporary password: choose your own, then carry on signed in. */
export function SetPasswordForm({ email }: { email: string }) {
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
          await api("/api/me/password", { body: { currentPassword: f.get("currentPassword"), newPassword: next } });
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
      <Field label="Temporary password" htmlFor="currentPassword" hint="The one you were given with your login.">
        <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="New password" htmlFor="newPassword" hint="8+ characters with a letter and a number.">
        <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm" error={error ?? undefined}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <Button type="submit" loading={busy}>Save and continue</Button>
      <button type="button" className="text-[13px] text-muted underline" onClick={() => signOut({ callbackUrl: "/login" })}>Sign out instead</button>
    </form>
  );
}
