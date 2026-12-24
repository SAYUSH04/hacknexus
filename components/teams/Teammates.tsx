"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";

/** On a one-login team the lead lists teammates by name; they don't need accounts. */
export function AddTeammate({ teamId, disabled }: { teamId: string; disabled: boolean }) {
  const { run, busy } = useAction();
  const [name, setName] = useState("");
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(`/api/teams/${teamId}/members`, { body: { name }, success: `${name.trim()} is on the team` })) setName("");
      }}
    >
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name, as it should be on the certificate" required minLength={2} maxLength={80} disabled={disabled} aria-label="Teammate's full name" autoComplete="off" />
      <Button type="submit" loading={busy} disabled={disabled}><UserPlus /> Add</Button>
    </form>
  );
}
