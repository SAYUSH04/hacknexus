"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";

type Profile = { name: string; bio: string | null; organization: string | null; skills: string[]; githubUrl: string | null; linkedinUrl: string | null };

export function ProfileForm({ initial }: { initial: Profile }) {
  const { run, busy } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run("/api/me/profile", {
          method: "PATCH",
          body: {
            name: f.get("name"), bio: f.get("bio"), organization: f.get("organization"),
            skills: String(f.get("skills") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
            githubUrl: f.get("githubUrl"), linkedinUrl: f.get("linkedinUrl"),
          },
          success: "Profile saved",
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="name"><Input id="name" name="name" defaultValue={initial.name} required minLength={2} maxLength={80} /></Field>
        <Field label="College or company" htmlFor="organization"><Input id="organization" name="organization" defaultValue={initial.organization ?? ""} maxLength={100} /></Field>
      </div>
      <Field label="Bio" htmlFor="bio"><Textarea id="bio" name="bio" defaultValue={initial.bio ?? ""} rows={3} maxLength={500} /></Field>
      <Field label="Skills" htmlFor="skills" hint="Comma-separated. Shown to teams looking for members."><Input id="skills" name="skills" defaultValue={initial.skills.join(", ")} placeholder="React, UI design, ML" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="GitHub" htmlFor="githubUrl"><Input id="githubUrl" name="githubUrl" type="url" defaultValue={initial.githubUrl ?? ""} placeholder="https://github.com/…" /></Field>
        <Field label="LinkedIn" htmlFor="linkedinUrl"><Input id="linkedinUrl" name="linkedinUrl" type="url" defaultValue={initial.linkedinUrl ?? ""} placeholder="https://linkedin.com/in/…" /></Field>
      </div>
      <div><Button type="submit" loading={busy}>Save profile</Button></div>
    </form>
  );
}

export function ChangePasswordForm() {
  const { run, busy } = useAction();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        if (f.get("newPassword") !== f.get("confirm")) return setError("New passwords don't match.");
        setError(null);
        const ok = await run("/api/me/password", { body: { currentPassword: f.get("currentPassword"), newPassword: f.get("newPassword") }, success: "Password changed. Sign in again with your new password.", refresh: false });
        // Changing the password ends every session, including this one.
        if (ok) await signOut({ callbackUrl: "/login?reset=1" });
      }}
    >
      <Field label="Current password" htmlFor="currentPassword"><Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" htmlFor="newPassword" hint="8+ characters with a letter and a number."><Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required minLength={8} /></Field>
        <Field label="Confirm new password" htmlFor="confirm" error={error ?? undefined}><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required /></Field>
      </div>
      <div><Button type="submit" variant="outline" loading={busy}>Update password</Button></div>
    </form>
  );
}
