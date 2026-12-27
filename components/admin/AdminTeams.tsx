"use client";

import { useState } from "react";
import { Crown, KeyRound, Pencil, Search, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ExtraTime } from "@/components/admin/ExtraTime";
import { EmailLeads } from "@/components/admin/EmailLeads";
import { CredentialSheet, type Credential } from "@/components/admin/StaffAccounts";
import { StatusBadge } from "@/components/common/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/client";
import { pluralize } from "@/lib/utils";
import type { AdminTeam } from "@/services/team-import";

type Track = { id: string; name: string };
type Logins = { credentials: Credential[]; hackathon: { id: string; title: string; slug: string }; alreadyIn: number };
type Who = "lead" | "everyone";
type Member = AdminTeam["members"][number];

export function AdminTeams({ hackathonId, teams, emailed, sender, tracks, minSize, maxSize, membersOpen, deadline, closed }: { hackathonId: string; teams: AdminTeam[]; emailed: Record<string, string>; sender: string | null; tracks: Track[]; minSize: number; maxSize: number; membersOpen: boolean; deadline: Date; closed: boolean }) {
  const [q, setQ] = useState("");
  const [unnamedOnly, setUnnamedOnly] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [logins, setLogins] = useState<Logins | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const unnamed = teams.filter((t) => t.needsName).length;
  const words = q.trim().toLowerCase();
  const shown = teams.filter((t) => (!unnamedOnly || t.needsName) && (!words || [t.name, ...t.members.flatMap((m) => [m.name, m.email, m.phone ?? ""])].some((s) => s.toLowerCase().includes(words))));
  // Who a new slip would go to: only the lead on a one-login team.
  const slipFor = (t: AdminTeam, who?: Who) => t.members.filter((m) => m.editable && (m.isLeader || !(who ? who === "lead" : t.oneLogin)));
  const waiting = shown.filter((t) => t.members.some((m) => m.editable));
  // Leads who were emailed a login and haven't used it: a new slip would replace it.
  const mailed = waiting.filter((t) => emailed[t.id] && t.members.some((m) => m.isLeader && m.editable)).length;
  const team = teams.find((t) => t.id === editing);

  async function issueLogins(list: AdminTeam[], who?: Who) {
    const people = list.reduce((n, t) => n + slipFor(t, who).length, 0);
    if (!who && !confirm(`Make new passwords for ${pluralize(people, "person", "people")} who haven't signed in yet? Any slips you gave them before stop working.`)) return;
    const all: Logins = { credentials: [], hackathon: { id: hackathonId, title: "", slug: "" }, alreadyIn: 0 };
    try {
      // In small batches, because hashing passwords is slow on purpose.
      for (let i = 0; i < list.length; i += 10) {
        setProgress(`${i} of ${list.length}`);
        const part = await api<Logins>(`/api/hackathons/${hackathonId}/team-import/logins`, { body: { teamIds: list.slice(i, i + 10).map((t) => t.id), who } });
        all.credentials.push(...part.credentials);
        all.hackathon = part.hackathon;
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
    setProgress(null);
    // Shown even after an error part-way: those passwords can't be seen again.
    if (all.credentials.length) setLogins(all);
    else toast.info("Everyone here has already signed in.");
  }

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search team, person or phone" className="w-64 pl-8" aria-label="Search teams" />
          </div>
          {(unnamed > 0 || unnamedOnly) && (
            <Button size="sm" variant={unnamedOnly ? "brand" : "outline"} aria-pressed={unnamedOnly} onClick={() => setUnnamedOnly(!unnamedOnly)}>Needs a name ({unnamed})</Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <EmailLeads hackathonId={hackathonId} teams={teams} emailed={emailed} sender={sender} onSlip={(t) => issueLogins([t], "lead")} />
          {waiting.length > 0 && <Button variant="outline" loading={progress !== null} onClick={() => setChoosing(true)}><KeyRound /> {progress ? `Making logins, ${progress}` : "Login slips"}</Button>}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <Table>
          <THead><tr><TH>Team</TH><TH>Members</TH><TH>Track</TH><TH>Size</TH><TH>Submission</TH><TH>Extra time</TH><TH><span className="sr-only">Actions</span></TH></tr></THead>
          <TBody>
            {shown.map((t) => (
              <TR key={t.id}>
                <TD className="min-w-52">
                  {t.needsName ? <NameNow key={t.name} team={t} /> : <p className="font-medium">{t.name}</p>}
                  {t.oneLogin && <Badge>One login</Badge>}
                  {t.lookingForMembers && <Badge tone="info">Looking for members</Badge>}
                </TD>
                <TD>
                  <ul className="space-y-0.5 text-[13px]">
                    {t.members.map((m) => (
                      <li key={m.id} className="flex items-center gap-1.5">
                        {m.name}{m.isLeader && <span className="text-xs text-muted">(lead)</span>}
                        {m.status !== "APPROVED" && <StatusBadge status={m.status ?? "PENDING"} />}
                      </li>
                    ))}
                  </ul>
                </TD>
                <TD className="text-[13px] text-muted">{t.track ?? "—"}</TD>
                <TD><Badge tone={t.members.length >= minSize && t.members.length <= maxSize ? "neutral" : "warning"}>{t.members.length}/{maxSize}</Badge></TD>
                <TD>{t.submission ? <><StatusBadge status={t.submission.status} /><p className="mt-0.5 text-xs text-muted">{t.submission.title}</p></> : <span className="text-[13px] text-faint">None</span>}</TD>
                <TD><ExtraTime teamId={t.id} teamName={t.name} deadline={deadline} until={t.extendedUntil} closed={closed} /></TD>
                <TD><Button size="sm" variant="ghost" aria-label={`Edit ${t.name}`} onClick={() => setEditing(t.id)}><Pencil /> Edit</Button></TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {shown.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">No teams match.</p>}
      </div>

      <Dialog open={!!team} onOpenChange={(o) => !o && setEditing(null)}>
        {team && (
          <DialogContent title={`Edit ${team.name}`} className="max-w-2xl">
            <TeamEditor team={team} tracks={tracks} maxSize={maxSize} membersOpen={membersOpen} onLogins={() => issueLogins([team])} />
          </DialogContent>
        )}
      </Dialog>
      <Dialog open={choosing} onOpenChange={setChoosing}>
        <DialogContent title="Who gets a login?" description={`For ${pluralize(waiting.length, "team")}. New passwords go only to people who haven't signed in yet, and any slips you gave them before stop working.`}>
          {mailed > 0 && <p className="mb-3 rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">{mailed === 1 ? "One of these leads was" : `${mailed} of these leads were`} already emailed a login. New slips stop {mailed === 1 ? "it" : "those"} from working. To make a slip for one team only, close this and search for that team first.</p>}
          <div className="grid gap-3">
            {([["lead", "One login per team", "Only the team lead signs in. They add teammates by name and show their passes at the desk."], ["everyone", "A login for every person", "Each member signs in with their own slip."]] as const).map(([who, label, hint]) => {
              const n = waiting.reduce((sum, t) => sum + slipFor(t, who).length, 0);
              return (
                <button key={who} type="button" onClick={() => { setChoosing(false); void issueLogins(waiting, who); }} className="rounded-md border-[1.5px] border-line-strong bg-surface px-4 py-3 text-left transition-colors hover:border-frame hover:bg-brand-pastel">
                  <span className="block text-sm font-bold">{label} <span className="font-normal text-muted">· {pluralize(n, "slip")}</span></span>
                  <span className="block text-xs text-muted">{hint}</span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!logins} onOpenChange={(o) => !o && setLogins(null)}>
        {logins && (
          <DialogContent title="Login slips" description="Passwords are shown only now. Print or download them before you close this window. Everyone picks their own password at first sign-in." className="max-w-2xl">
            <CredentialSheet credentials={logins.credentials} hackathon={logins.hackathon} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

/** Type the real name straight into the list, team after team. */
function NameNow({ team }: { team: AdminTeam }) {
  const { run, busy } = useAction();
  const [name, setName] = useState("");
  return (
    <form
      className="space-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        void run(`/api/admin/teams/${team.id}`, { method: "PATCH", body: { name }, success: `${team.name} is now ${name.trim()}` });
      }}
    >
      <p className="flex items-center gap-2 font-medium">{team.name} <Badge tone="warning">Needs a name</Badge></p>
      <div className="flex gap-1.5">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Team name" required minLength={2} maxLength={50} aria-label={`Name for ${team.name}`} className="h-8 w-40" />
        <Button size="sm" type="submit" loading={busy} disabled={name.trim().length < 2}>Save</Button>
      </div>
    </form>
  );
}

function TeamEditor({ team, tracks, maxSize, membersOpen, onLogins }: { team: AdminTeam; tracks: Track[]; maxSize: number; membersOpen: boolean; onLogins: () => void }) {
  const { run, busy } = useAction();
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-6">
      <form
        className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(`/api/admin/teams/${team.id}`, { method: "PATCH", body: { name: f.get("name"), ...(tracks.length ? { trackId: f.get("trackId") || null } : {}) }, success: "Team saved" });
        }}
      >
        <Field label="Team name" htmlFor="at-name"><Input id="at-name" name="name" defaultValue={team.name} required minLength={2} maxLength={50} /></Field>
        {tracks.length > 0 && (
          <Field label="Track" htmlFor="at-track">
            <Select id="at-track" name="trackId" defaultValue={team.trackId ?? ""}><option value="">No track yet</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          </Field>
        )}
        <Button type="submit" loading={busy}>Save</Button>
      </form>

      <ul className="space-y-4">
        {team.members.map((m) => (
          <li key={m.id} className="rounded-md border border-line p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-bold">{m.name}{m.isLeader && <Badge tone="brand"><Crown className="size-3" /> Leader</Badge>}</p>
              {membersOpen && (
                <div className="flex gap-1">
                  {!m.isLeader && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(`/api/teams/${team.id}/leader`, { body: { userId: m.id }, success: `${m.name} now leads the team` })}><Crown /> Make leader</Button>}
                  {team.members.length > 1 && <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm(`Remove ${m.name} from ${team.name}? They stay registered for the event.`) && run(`/api/teams/${team.id}/members/${m.id}`, { method: "DELETE", success: "Member removed" })}><UserMinus /> Remove</Button>}
                </div>
              )}
            </div>
            <MemberForm
              key={`${m.name}|${m.email}|${m.phone}|${m.organization}`}
              idPrefix={m.id}
              member={m}
              submitLabel="Save details"
              onSave={(body) => run(`/api/admin/teams/${team.id}/members/${m.id}`, { method: "PATCH", body, success: "Details saved" })}
            />
            {m.answers.length > 0 && (
              <dl className="mt-4 grid gap-x-4 gap-y-2 border-t border-dashed border-line-strong pt-3 text-[13px] sm:grid-cols-2">
                {m.answers.map((a, i) => <div key={i}><dt className="text-xs text-muted">{a.q}</dt><dd className="break-words whitespace-pre-wrap">{a.a}</dd></div>)}
              </dl>
            )}
          </li>
        ))}
      </ul>

      {adding && (
        <div className="rounded-md border border-dashed border-line-strong p-4">
          <p className="mb-3 text-sm font-bold">New member</p>
          <MemberForm idPrefix="new" submitLabel="Add to team" onSave={async (body) => { const ok = await run(`/api/admin/teams/${team.id}/members`, { body, success: "Member added" }); if (ok) setAdding(false); return ok; }} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!adding && team.members.length < maxSize && <Button variant="outline" onClick={() => setAdding(true)}><UserPlus /> Add a member</Button>}
        {team.members.some((m) => m.editable && (m.isLeader || !team.oneLogin)) && <Button variant="outline" onClick={onLogins}><KeyRound /> Login slips for this team</Button>}
      </div>
    </div>
  );
}

function MemberForm({ idPrefix, member, submitLabel, onSave }: { idPrefix: string; member?: Member; submitLabel: string; onSave: (body: Record<string, unknown>) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const locked = !!member && !member.editable;
  const id = (f: string) => `at-${idPrefix}-${f}`;
  return (
    <form
      className="grid items-start gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        // Locked fields aren't in the form data, so send back what they already hold.
        await onSave(
          locked
            ? { name: member.name, email: member.email, organization: member.organization, phone: f.get("phone") }
            : { name: f.get("name"), email: f.get("email"), organization: f.get("organization"), phone: f.get("phone") },
        );
        setBusy(false);
      }}
    >
      <Field label="Name" htmlFor={id("name")}><Input id={id("name")} name="name" defaultValue={member?.name} required minLength={2} maxLength={80} disabled={locked} /></Field>
      <Field label="Email" htmlFor={id("email")} hint={member?.noEmail ? <>No email given. Signs in as <span className="font-mono">{member.email}</span></> : !member ? "Leave empty if they have none." : undefined}>
        <Input id={id("email")} name="email" type="email" defaultValue={member?.noEmail ? "" : member?.email} required={!!member && !member.noEmail} disabled={locked} />
      </Field>
      <Field label="Phone" htmlFor={id("phone")}><Input id={id("phone")} name="phone" type="tel" defaultValue={member?.phone ?? ""} maxLength={30} /></Field>
      <Field label="College" htmlFor={id("org")}><Input id={id("org")} name="organization" defaultValue={member?.organization ?? ""} maxLength={100} disabled={locked} /></Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button size="sm" type="submit" variant="outline" loading={busy}>{submitLabel}</Button>
        {locked && <p className="text-xs text-muted">They have their own login, so only they can change their name, email and college.</p>}
      </div>
    </form>
  );
}
