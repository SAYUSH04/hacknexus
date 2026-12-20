"use client";

import { useState } from "react";
import { ShieldAlert, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";

/** "I know this team" → step aside from scoring it. */
export function DeclareConflict({ hackathonId, submissionId, teamName }: { hackathonId: string; submissionId: string; teamName: string }) {
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-[13px] text-muted underline hover:text-ink">
        <ShieldAlert className="size-3.5" /> I have a conflict of interest with this team
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Conflict of interest" description={`You won't score ${teamName}, and organisers won't assign it to you. Any unsubmitted draft for it is discarded.`}>
          <form
            className="grid gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const ok = await run(`/api/hackathons/${hackathonId}/judging/conflict`, { body: { submissionId, reason: f.get("reason") || null }, success: "Conflict recorded" });
              if (ok) setOpen(false);
            }}
          >
            <Field label="Reason (optional, visible to organisers)" htmlFor="coi-reason">
              <Textarea id="coi-reason" name="reason" maxLength={200} placeholder="e.g. A team member is my classmate" />
            </Field>
            <Button type="submit" loading={busy}>Step aside from this team</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function WithdrawConflict({ hackathonId, submissionId }: { hackathonId: string; submissionId: string }) {
  const { run, busy } = useAction();
  return (
    <Button variant="outline" size="sm" loading={busy} onClick={() => confirm("Withdraw your conflict of interest? You'll be able to score this team again.") && run(`/api/hackathons/${hackathonId}/judging/conflict?submissionId=${encodeURIComponent(submissionId)}`, { method: "DELETE", success: "Conflict withdrawn" })}>
      <Undo2 /> Withdraw
    </Button>
  );
}
