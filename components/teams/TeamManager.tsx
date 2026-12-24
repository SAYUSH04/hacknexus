"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, LogOut, Mail, UserMinus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { useAction } from "@/hooks/use-action";

type Member = { id: string; role: "LEADER" | "MEMBER"; user: { id: string; name: string; email: string; skills: string[] } };

export function MemberList({ teamId, members, isLeader, meId, locked, oneLogin = false }: { teamId: string; members: Member[]; isLeader: boolean; meId: string; locked: boolean; oneLogin?: boolean }) {
  const router = useRouter();
  const { run, busy } = useAction();
  return (
    <ul className="divide-y divide-line">
      {members.map((m) => (
        <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={m.user.name} />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                {m.user.name}
                {m.role === "LEADER" && <Badge tone="brand"><Crown className="size-3" /> Leader</Badge>}
                {m.user.id === meId && <span className="text-xs font-normal text-muted">(you)</span>}
              </p>
              {!(oneLogin && m.user.email.endsWith("@hnx.local")) && <p className="truncate text-xs text-muted">{m.user.email}</p>}
              {m.user.skills.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{m.user.skills.slice(0, 5).map((s) => <Badge key={s}>{s}</Badge>)}</div>}
            </div>
          </div>
          {!locked && (
            <div className="flex gap-1.5">
              {isLeader && m.user.id !== meId && (
                <>
                  {!oneLogin && <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm(`Make ${m.user.name} the team leader?`) && run(`/api/teams/${teamId}/leader`, { body: { userId: m.user.id }, success: "Leadership transferred" })}>
                    <Crown /> Make leader
                  </Button>}
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm(`Remove ${m.user.name} from the team?`) && run(`/api/teams/${teamId}/members/${m.user.id}`, { method: "DELETE", success: "Member removed" })}>
                    <UserMinus /> Remove
                  </Button>
                </>
              )}
              {m.user.id === meId && !(oneLogin && isLeader) && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={async () => {
                    const last = members.length === 1;
                    if (!confirm(last ? "You're the last member, so leaving deletes the team and its submission. Continue?" : "Leave this team?")) return;
                    const ok = await run(`/api/teams/${teamId}/members/${meId}`, { method: "DELETE", success: "You left the team", refresh: false });
                    if (ok) router.push("/teams");
                  }}
                >
                  <LogOut /> Leave
                </Button>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function InviteForm({ teamId, disabled }: { teamId: string; disabled?: boolean }) {
  const { run, busy } = useAction();
  const [email, setEmail] = useState("");
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await run(`/api/teams/${teamId}/invites`, { body: { email }, success: "Invitation sent" });
        if (ok) setEmail("");
      }}
    >
      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@example.com" required disabled={disabled} aria-label="Teammate email" />
      <Button type="submit" loading={busy} disabled={disabled}><Mail /> Invite</Button>
    </form>
  );
}

export function CancelInviteButton({ id }: { id: string }) {
  const { run, busy } = useAction();
  return (
    <Button size="icon-sm" variant="ghost" aria-label="Cancel invitation" disabled={busy} onClick={() => run(`/api/invitations/${id}`, { method: "DELETE", success: "Invitation cancelled" })}>
      <X />
    </Button>
  );
}

export function TeamSettingsForm({
  teamId,
  initial,
  tracks,
}: {
  teamId: string;
  initial: { name: string; description: string | null; trackId: string | null; lookingForMembers: boolean };
  tracks: { id: string; name: string }[];
}) {
  const { run, busy } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(`/api/teams/${teamId}`, {
          method: "PATCH",
          body: { name: f.get("name"), description: f.get("description"), trackId: f.get("trackId") || null, lookingForMembers: f.get("looking") === "on" },
          success: "Team updated",
        });
      }}
    >
      <Field label="Team name" htmlFor="name"><Input id="name" name="name" defaultValue={initial.name} required minLength={2} maxLength={50} /></Field>
      <Field label="Description" htmlFor="description"><Textarea id="description" name="description" defaultValue={initial.description ?? ""} rows={2} maxLength={300} /></Field>
      {tracks.length > 0 && (
        <Field label="Track" htmlFor="trackId">
          <Select id="trackId" name="trackId" defaultValue={initial.trackId ?? ""}>
            <option value="">No track yet</option>
            {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
      )}
      <Checkbox name="looking" defaultChecked={initial.lookingForMembers} label="Show us on the 'looking for members' board" />
      <div><Button type="submit" loading={busy}>Save changes</Button></div>
    </form>
  );
}
