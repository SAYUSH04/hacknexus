"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";

export function CreateTeamDialog({ hackathonId, tracks }: { hackathonId: string; tracks: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, busy } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="brand"><Plus /> Create a team</Button>
      </DialogTrigger>
      <DialogContent title="Create a team" description="You'll be the team leader and can invite teammates by email.">
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const res = await run<{ team: { id: string } }>("/api/teams", {
              body: {
                hackathonId,
                name: f.get("name"),
                description: f.get("description"),
                trackId: f.get("trackId") || null,
                lookingForMembers: f.get("looking") === "on",
              },
              success: "Team created",
              refresh: false,
            });
            if (res) {
              setOpen(false);
              router.push(`/teams/${res.team.id}`);
            }
          }}
        >
          <Field label="Team name" htmlFor="name"><Input id="name" name="name" required minLength={2} maxLength={50} /></Field>
          <Field label="What are you building?" htmlFor="description" hint="Optional, one or two lines."><Textarea id="description" name="description" rows={2} maxLength={300} /></Field>
          {tracks.length > 0 && (
            <Field label="Track" htmlFor="trackId">
              <Select id="trackId" name="trackId" defaultValue="">
                <option value="">Decide later</option>
                {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
          )}
          <Checkbox name="looking" label="List us on the 'looking for members' board" />
          <Button type="submit" variant="brand" loading={busy}>Create team</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RequestToJoinButton({ teamId }: { teamId: string }) {
  const { run, busy } = useAction();
  return (
    <Button size="sm" variant="outline" loading={busy} onClick={() => run(`/api/teams/${teamId}/request`, { body: {}, success: "Request sent to the team leader" })}>
      Ask to join
    </Button>
  );
}
