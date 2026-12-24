"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input, Checkbox } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { SignUpFields, readSignUp } from "@/components/public/SignUpFields";
import type { Question } from "@/lib/registration-questions";
import { useAction } from "@/hooks/use-action";

export function RegisterDialog({ hackathonId, title, requireApproval, full, requirePhone, questions, phone }: { hackathonId: string; title: string; requireApproval: boolean; full: boolean; requirePhone: boolean; questions: Question[]; phone: string | null }) {
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [withTeam, setWithTeam] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const res = await run(`/api/hackathons/${hackathonId}/register`, {
      body: {
        ...readSignUp(f, questions),
        teamName: withTeam ? f.get("teamName") : null,
      },
      success: full ? "You're on the waitlist" : requireApproval ? "Registration sent for review" : "You're registered!",
    });
    if (res) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" variant="brand" className="w-full">{full ? "Join the waitlist" : "Register now"}</Button>
      </DialogTrigger>
      <DialogContent title={`Register for ${title}`} description={full ? "The event is at capacity. You'll be added to the waitlist and moved up automatically if a spot opens." : requireApproval ? "Organisers review every registration. You'll get a notification when it's decided." : "Registration is confirmed instantly."}>
        <form onSubmit={onSubmit} className="grid gap-4">
          <SignUpFields requirePhone={requirePhone} questions={questions} phone={phone} />
          {!full && (
            <div className="rounded-lg border border-line bg-sunken/50 p-3">
              <Checkbox checked={withTeam} onChange={(e) => setWithTeam(e.target.checked)} label="Register as a team. I'll create the team now and invite teammates after." />
              {withTeam && (
                <Field label="Team name" htmlFor="teamName" className="mt-3">
                  <Input id="teamName" name="teamName" required minLength={2} maxLength={50} />
                </Field>
              )}
            </div>
          )}
          <Button type="submit" variant="brand" loading={busy}>Confirm registration</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CancelRegistrationButton({ hackathonId }: { hackathonId: string }) {
  const { run, busy } = useAction();
  return (
    <Button
      variant="danger-outline"
      size="sm"
      loading={busy}
      onClick={() => {
        if (confirm("Cancel your registration? You'll leave your team and lose your spot.")) {
          run(`/api/hackathons/${hackathonId}/register`, { method: "DELETE", success: "Registration cancelled" });
        }
      }}
    >
      Cancel registration
    </Button>
  );
}

export function SignInToRegister({ slug }: { slug: string }) {
  return (
    <Button asChild size="lg" variant="brand" className="w-full">
      <Link href={`/login?callbackUrl=/hackathons/${slug}`}>Sign in to register</Link>
    </Button>
  );
}
