"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { extras } from "@/lib/features";
import { useAction } from "@/hooks/use-action";

type Profile = {
  name: string; bio: string | null; organization: string | null; skills: string[]; githubUrl: string | null; linkedinUrl: string | null;
  interests: string[]; experienceLevel: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | null; preferredRole: string | null;
  lookingForTeam: boolean; shareWithSponsors: boolean;
};

const list = (v: FormDataEntryValue | null) => String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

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
            skills: list(f.get("skills")), interests: list(f.get("interests")),
            experienceLevel: f.get("experienceLevel") || null, preferredRole: f.get("preferredRole"),
            lookingForTeam: f.get("lookingForTeam") === "on",
            // A hidden choice keeps the value it had.
            shareWithSponsors: extras.sponsorLogins ? f.get("shareWithSponsors") === "on" : initial.shareWithSponsors,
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
      <Field label="Interests" htmlFor="interests" hint="Topics you'd like to build in."><Input id="interests" name="interests" defaultValue={initial.interests.join(", ")} placeholder="Climate, health, fintech" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Experience" htmlFor="experienceLevel">
          <Select id="experienceLevel" name="experienceLevel" defaultValue={initial.experienceLevel ?? ""}>
            <option value="">Prefer not to say</option>
            <option value="BEGINNER">First few hackathons</option>
            <option value="INTERMEDIATE">Some experience</option>
            <option value="ADVANCED">Seasoned</option>
          </Select>
        </Field>
        <Field label="Role you like on a team" htmlFor="preferredRole"><Input id="preferredRole" name="preferredRole" defaultValue={initial.preferredRole ?? ""} maxLength={40} placeholder="Frontend, design, pitch…" /></Field>
      </div>
      <div className="grid gap-2.5 rounded-md border border-line bg-sunken/50 p-3.5">
        <Checkbox name="lookingForTeam" defaultChecked={initial.lookingForTeam} label={<>Let team leaders find me when I don&apos;t have a team <span className="text-muted">(skills, interests and bio only, never your email)</span></>} />
        {extras.sponsorLogins && <Checkbox name="shareWithSponsors" defaultChecked={initial.shareWithSponsors} label={<>Share my profile and email with sponsors of events I&apos;m approved for <span className="text-muted">(for jobs and prizes)</span></>} />}
      </div>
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
      <Field label="Current password" htmlFor="currentPassword"><PasswordInput id="currentPassword" name="currentPassword" autoComplete="current-password" required /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" htmlFor="newPassword" hint="8+ characters with a letter and a number."><PasswordInput id="newPassword" name="newPassword" autoComplete="new-password" required minLength={8} /></Field>
        <Field label="Confirm new password" htmlFor="confirm" error={error ?? undefined}><PasswordInput id="confirm" name="confirm" autoComplete="new-password" required /></Field>
      </div>
      <div><Button type="submit" variant="outline" loading={busy}>Update password</Button></div>
    </form>
  );
}
