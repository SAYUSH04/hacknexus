"use client";

import { Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { DUTIES, DUTY_LABEL, type Duty } from "@/lib/duties";
import { extras } from "@/lib/features";
import { useAction } from "@/hooks/use-action";

type StaffRole = "JUDGE" | "VOLUNTEER" | "MENTOR";
type Staff = { id: string; role: StaffRole; responsibilities: string | null; duty: Duty | null; user: { name: string; email: string } };
const NOUN: Record<StaffRole, [string, string]> = { JUDGE: ["judge", "judges"], VOLUNTEER: ["volunteer", "volunteers"], MENTOR: ["mentor", "mentors"] };
const HINT: Record<StaffRole, string> = { JUDGE: "Focus area (optional)", VOLUNTEER: "e.g. Registration desk", MENTOR: "Expertise, e.g. ML, pitching" };

export function StaffManager({ hackathonId, staff, role }: { hackathonId: string; staff: Staff[]; role: StaffRole }) {
  const { run, busy } = useAction();
  const list = staff.filter((s) => s.role === role);
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line rounded-md border border-line">
        {list.length === 0 && <li className="px-3 py-4 text-sm text-muted">No {NOUN[role][1]} yet.</li>}
        {list.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={s.user.name} size="sm" />
              <div className="min-w-0"><p className="text-sm font-medium">{s.user.name}</p><p className="truncate text-xs text-muted">{s.user.email}{s.responsibilities ? ` · ${s.responsibilities}` : ""}</p></div>
            </div>
            {role === "VOLUNTEER" && (
              <Select key={s.duty ?? ""} defaultValue={s.duty ?? ""} disabled={busy} className="ml-auto h-8 w-40 shrink-0 text-[13px]" aria-label={`Duty of ${s.user.name}`} onChange={(e) => run(`/api/hackathons/${hackathonId}/staff/${s.id}`, { method: "PATCH", body: { duty: e.target.value || null }, success: "Duty changed" })}>
                <option value="">No set duty</option>
                {DUTIES.map((d) => <option key={d} value={d}>{DUTY_LABEL[d]}</option>)}
              </Select>
            )}
            <Button size="icon-sm" variant="ghost" aria-label={`Remove ${s.user.name}`} disabled={busy} onClick={() => confirm(`Remove ${s.user.name}?`) && run(`/api/hackathons/${hackathonId}/staff/${s.id}`, { method: "DELETE", success: "Removed" })}><Trash2 /></Button>
          </li>
        ))}
      </ul>
      <form className="grid gap-2 sm:grid-cols-[1.2fr_1fr_auto]" onSubmit={async (e) => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        const ok = await run(`/api/hackathons/${hackathonId}/staff`, { body: { email: f.get("email"), role, responsibilities: f.get("responsibilities") }, success: `${NOUN[role][0][0].toUpperCase()}${NOUN[role][0].slice(1)} added` });
        if (ok) form.reset();
      }}>
        <Input name="email" type="email" placeholder="their@email.com" required aria-label="Email" />
        <Input name="responsibilities" placeholder={HINT[role]} aria-label="Responsibilities" />
        <Button type="submit" variant="outline" loading={busy}><UserPlus /> Add</Button>
      </form>
    </div>
  );
}

export function RoleSelect({ userId, role, disabled }: { userId: string; role: string; disabled?: boolean }) {
  const { run, busy } = useAction();
  return (
    <Select
      defaultValue={role}
      disabled={busy || disabled}
      className="h-8 w-36 text-[13px]"
      aria-label="Role"
      onChange={(e) => {
        const next = e.target.value;
        if (!confirm(`Change role to ${next.toLowerCase()}?`)) { e.target.value = role; return; }
        run(`/api/admin/users/${userId}`, { method: "PATCH", body: { role: next }, success: "Role updated" });
      }}
    >
      <option value="PARTICIPANT">Participant</option>
      <option value="VOLUNTEER">Volunteer</option>
      <option value="JUDGE">Judge</option>
      <option value="MENTOR">Mentor</option>
      {(extras.sponsorLogins || role === "SPONSOR") && <option value="SPONSOR">Sponsor</option>}
      <option value="ADMIN">Admin</option>
    </Select>
  );
}
