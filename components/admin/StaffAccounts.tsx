"use client";

import { useState } from "react";
import { Copy, Download, KeyRound, MoreHorizontal, Printer, UserCheck, UserPlus, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAction } from "@/hooks/use-action";
import { DUTIES, DUTY_LABEL } from "@/lib/duties";
import { cn } from "@/lib/utils";

type StaffRole = "JUDGE" | "VOLUNTEER" | "MENTOR";
export type Credential = { id: string; name: string; email: string; password: string; role: StaffRole | "PARTICIPANT"; team?: string; duty?: string };
type EventOption = { id: string; title: string; slug: string };

const ROLES: { value: StaffRole; label: string; hint: string }[] = [
  { value: "JUDGE", label: "Judges", hint: "Score projects. They open an event by typing its hackathon ID." },
  { value: "VOLUNTEER", label: "Volunteers", hint: "Run the desk: walk-in registration, QR check-in, help requests, tasks." },
  { value: "MENTOR", label: "Mentors", hint: "Publish office hours and answer team help requests." },
];

/** "Ada Lovelace, ada@x.com" or just "Ada Lovelace" per line. */
function parsePeople(text: string) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/[,;\t]/).map((p) => p.trim());
      const email = parts.find((p) => p.includes("@")) ?? "";
      const name = parts.filter((p) => p !== email).join(" ").trim() || email.split("@")[0] || "";
      return { name, email };
    });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const csvCell = (s: string) => `"${s.replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;

export function StaffAccountCreator({ events }: { events: EventOption[] }) {
  const { run, busy } = useAction();
  const [role, setRole] = useState<StaffRole>("JUDGE");
  const [mode, setMode] = useState<"count" | "named">("count");
  const [count, setCount] = useState(5);
  const [names, setNames] = useState("");
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [sheet, setSheet] = useState<{ credentials: Credential[]; hackathon: EventOption | null } | null>(null);
  const people = mode === "named" ? parsePeople(names) : [];
  const total = mode === "count" ? count : people.length;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const res = await run<{ credentials: Credential[]; hackathon: EventOption | null }>("/api/admin/staff-accounts", {
      body: {
        role,
        hackathonId: eventId || null,
        responsibilities: f.get("responsibilities") || null,
        duty: f.get("duty") || null,
        ...(mode === "count" ? { count } : { people }),
      },
      success: `${total} account${total === 1 ? "" : "s"} created`,
    });
    if (res) {
      setSheet(res);
      setNames("");
    }
  }

  return (
    <>
      <form onSubmit={submit} className="space-y-5">
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Account type">
          {ROLES.map((r) => (
            <button
              key={r.value}
              type="button"
              role="radio"
              aria-checked={role === r.value}
              onClick={() => setRole(r.value)}
              className={cn(
                "rounded-md border-[1.5px] px-3 py-2.5 text-left transition-colors",
                role === r.value ? "border-frame bg-brand-pastel shadow-[3px_3px_0_var(--color-frame)]" : "border-line-strong bg-surface hover:border-frame/60",
              )}
            >
              <span className="block text-sm font-bold">{r.label}</span>
              <span className="block text-xs text-muted">{r.hint}</span>
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-md border-[1.5px] border-line-strong p-0.5 text-[13px]" role="tablist">
          {(["count", "named"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cn("rounded px-3 py-1 font-semibold", mode === m ? "bg-ink text-surface" : "text-muted hover:text-ink")}>
              {m === "count" ? "Quick: a number of accounts" : "Named list"}
            </button>
          ))}
        </div>

        {mode === "count" ? (
          <Field label="How many accounts?" htmlFor="sa-count" hint="Each gets a generated login like judge-k7p2q@hnx.local and its own password.">
            <Input id="sa-count" type="number" min={1} max={100} value={count} onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} className="w-32" />
          </Field>
        ) : (
          <Field label="People, one per line" htmlFor="sa-names" hint={`"Name, email" or just "Name" (a login is generated). ${people.length} ${people.length === 1 ? "person" : "people"} listed.`}>
            <Textarea id="sa-names" value={names} onChange={(e) => setNames(e.target.value)} placeholder={"Priya Raman, priya@college.edu\nArjun Mehta\nDr. S. Kumar, kumar@company.com"} className="min-h-32 font-mono text-[13px]" />
          </Field>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Add them to hackathon" htmlFor="sa-event" hint="They can start working on it right away.">
            <Select id="sa-event" value={eventId} onChange={(e) => setEventId(e.target.value)}>
              <option value="">Don&apos;t add to an event yet</option>
              {events.map((h) => <option key={h.id} value={h.id}>{h.title} (ID: {h.slug})</option>)}
            </Select>
          </Field>
          {role === "VOLUNTEER" && (
            <Field label="Duty" htmlFor="sa-duty" hint="Decides what's first on their desk and which help requests alert them.">
              <Select id="sa-duty" name="duty" defaultValue=""><option value="">No set duty</option>{DUTIES.map((d) => <option key={d} value={d}>{DUTY_LABEL[d]}</option>)}</Select>
            </Field>
          )}
          <Field label={role === "VOLUNTEER" ? "Note (optional)" : "Focus (optional)"} htmlFor="sa-resp">
            <Input id="sa-resp" name="responsibilities" maxLength={120} placeholder={role === "VOLUNTEER" ? "e.g. Evening shift" : role === "JUDGE" ? "e.g. AI track" : "e.g. Backend, pitching"} />
          </Field>
        </div>

        <Button type="submit" loading={busy} disabled={total < 1}><UserPlus /> Create {total} {role.toLowerCase()} account{total === 1 ? "" : "s"}</Button>
      </form>

      <Dialog open={!!sheet} onOpenChange={(o) => !o && setSheet(null)}>
        {sheet && (
          <DialogContent title="Login details" description="Passwords are shown only now. Copy, download or print them before you close this window. Everyone picks their own password at first sign-in." className="max-w-2xl">
            <CredentialSheet credentials={sheet.credentials} hackathon={sheet.hackathon} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

export function CredentialSheet({ credentials, hackathon }: { credentials: Credential[]; hackathon: EventOption | null }) {
  const loginUrl = typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";
  const text = credentials
    .map((c) => `${c.name}${c.team ? ` (${c.team})` : ""}${c.duty ? ` (${c.duty})` : ""}\nLogin: ${c.email}\nPassword: ${c.password}${hackathon && c.role === "JUDGE" ? `\nHackathon ID: ${hackathon.slug}` : ""}`)
    .join("\n\n");

  function download() {
    const teams = credentials.some((c) => c.team);
    const duties = credentials.some((c) => c.duty);
    const rows = [[...(teams ? ["Team"] : []), "Name", "Role", ...(duties ? ["Duty"] : []), "Login email", "Temporary password", "Hackathon ID", "Sign in at"], ...credentials.map((c) => [...(teams ? [c.team ?? ""] : []), c.name, c.role, ...(duties ? [c.duty ?? ""] : []), c.email, c.password, hackathon?.slug ?? "", loginUrl])];
    const blob = new Blob(["\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `hacknexus-${credentials[0]?.role.toLowerCase() ?? "staff"}-logins.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function print() {
    const slips = credentials
      .map((c) => `<div class="slip"><p class="role">HackNexus · ${esc(c.role.toLowerCase())}</p><h2>${esc(c.name)}</h2>${c.team ? `<p><span>Team</span><b>${esc(c.team)}</b></p>` : ""}${c.duty ? `<p><span>Duty</span><b>${esc(c.duty)}</b></p>` : ""}
        <p><span>Sign in at</span><b>${esc(loginUrl)}</b></p><p><span>Login</span><b>${esc(c.email)}</b></p><p><span>Password</span><b class="pw">${esc(c.password)}</b></p>
        ${hackathon ? `<p><span>Hackathon ID</span><b>${esc(hackathon.slug)}</b></p>` : ""}<p class="note">You will be asked to choose your own password the first time you sign in.</p></div>`)
      .join("");
    const html = `<!doctype html><meta charset="utf-8"><title>Login slips</title><style>
      body{font:14px system-ui,sans-serif;margin:16px;color:#1b1b2f}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      .slip{border:1.5px dashed #555;border-radius:8px;padding:12px 14px;break-inside:avoid}.role{margin:0;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#666}
      h2{margin:2px 0 8px;font-size:17px}p{margin:3px 0;display:flex;gap:8px}span{width:92px;color:#666;flex-shrink:0}b{font-family:ui-monospace,monospace;word-break:break-all}
      .pw{font-size:16px;letter-spacing:.04em}.note{font-size:11px;color:#666;margin-top:8px}</style><div class="grid">${slips}</div><script>print()</script>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <div className="space-y-4">
      {hackathon && <p className="text-sm">{credentials[0]?.role === "PARTICIPANT" ? "For" : "Added to"} <b>{hackathon.title}</b>. {credentials[0]?.role === "JUDGE" ? "Judges type the hackathon ID" : "The hackathon ID is"} <code className="rounded bg-butter px-1.5 py-0.5 font-mono font-semibold">{hackathon.slug}</code>{credentials[0]?.role === "JUDGE" ? " on their judging page." : "."}</p>}
      <div className="max-h-[45vh] overflow-y-auto rounded-md border border-line">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 bg-sunken text-left text-xs text-muted"><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Login</th><th className="px-3 py-2">Password</th></tr></thead>
          <tbody className="divide-y divide-line">
            {credentials.map((c) => (
              <tr key={c.id}><td className="px-3 py-2 font-medium">{c.name}{c.team && <span className="block text-xs font-normal text-muted">{c.team}</span>}{c.duty && <span className="block text-xs font-normal text-muted">{c.duty}</span>}</td><td className="px-3 py-2 font-mono">{c.email}</td><td className="px-3 py-2 font-mono font-semibold">{c.password}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Copied"), () => toast.error("Couldn't copy"))}><Copy /> Copy all</Button>
        <Button variant="outline" onClick={download}><Download /> Download CSV</Button>
        <Button variant="outline" onClick={print}><Printer /> Print login slips</Button>
      </div>
    </div>
  );
}

/** Row menu on the accounts table: new temporary password, deactivate / reactivate. */
export function StaffAccountActions({ userId, name, isActive }: { userId: string; name: string; isActive: boolean }) {
  const { run } = useAction();
  const [cred, setCred] = useState<Credential | null>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="icon-sm" variant="ghost" aria-label={`Actions for ${name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={async () => {
            if (!confirm(`Give ${name} a new password? Their old one stops working and they're signed out.`)) return;
            const res = await run<{ credential: Credential }>(`/api/admin/staff-accounts/${userId}/password`, { body: {}, refresh: false });
            if (res) setCred(res.credential);
          }}><KeyRound /> New temporary password</DropdownMenuItem>
          {isActive ? (
            <DropdownMenuItem className="text-danger data-[highlighted]:text-danger" onSelect={() => confirm(`Deactivate ${name}? They'll be signed out and can't sign in.`) && run(`/api/admin/users/${userId}`, { method: "PATCH", body: { isActive: false }, success: "Account deactivated" })}><UserX /> Deactivate</DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => run(`/api/admin/users/${userId}`, { method: "PATCH", body: { isActive: true }, success: "Account reactivated" })}><UserCheck /> Reactivate</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={!!cred} onOpenChange={(o) => !o && setCred(null)}>
        {cred && (
          <DialogContent title="New password" description="Shown only now. Hand it to them privately. They pick a new one when they sign in.">
            <CredentialSheet credentials={[cred]} hackathon={null} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

