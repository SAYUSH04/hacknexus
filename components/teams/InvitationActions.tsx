"use client";

import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";

export function InvitationActions({ id }: { id: string }) {
  const { run, busy } = useAction();
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => run(`/api/invitations/${id}`, { body: { accept: false }, success: "Invitation declined" })}>
        Decline
      </Button>
      <Button size="sm" variant="brand" disabled={busy} onClick={() => run(`/api/invitations/${id}`, { body: { accept: true }, success: "You joined the team" })}>
        Accept
      </Button>
    </div>
  );
}
