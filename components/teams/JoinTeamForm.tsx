"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SignUpFields, readSignUp } from "@/components/public/SignUpFields";
import { useAction } from "@/hooks/use-action";
import type { Question } from "@/lib/registration-questions";

/** `signUp` is set when the person still has to register for the event. */
export function JoinTeamForm({ code, teamName, signUp }: { code: string; teamName: string; signUp: { requirePhone: boolean; questions: Question[]; phone: string | null } | null }) {
  const router = useRouter();
  const { run, busy } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const res = await run<{ teamId: string }>("/api/teams/join", { body: { code, ...(signUp ? readSignUp(f, signUp.questions) : {}) }, success: `You joined ${teamName}`, refresh: false });
        if (res) router.push(`/teams/${res.teamId}`);
      }}
    >
      {signUp && <SignUpFields {...signUp} />}
      <Button type="submit" size="lg" variant="brand" loading={busy}>{signUp ? `Register and join ${teamName}` : `Join ${teamName}`}</Button>
    </form>
  );
}
