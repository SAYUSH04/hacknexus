"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, LogIn, LogOut, Search, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/common/status";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/client";

type Result = {
  registrationId: string; status: string; name: string; email: string; organization: string | null;
  team: string | null; isInside: boolean; lastSeenAt: string | null;
};

/** Search by name, email or team and check people in by hand (lost phone, no QR). */
export function AttendeeLookup({ hackathonId }: { hackathonId: string }) {
  const { run, busy } = useAction();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  async function search(term: string) {
    const n = ++seq.current;
    if (term.trim().length < 2) { setResults(null); return; }
    setLoading(true);
    try {
      const res = await api<{ results: Result[] }>(`/api/hackathons/${hackathonId}/desk/search?q=${encodeURIComponent(term.trim())}`);
      if (n === seq.current) setResults(res.results);
    } catch (e) {
      if (n === seq.current) toast.error((e as Error).message);
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => search(q), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function toggle(r: Result) {
    const type = r.isInside ? "CHECK_OUT" : "CHECK_IN";
    const ok = await run(`/api/hackathons/${hackathonId}/desk/check-in`, { body: { registrationId: r.registrationId, type }, success: `${r.name} checked ${type === "CHECK_IN" ? "in" : "out"}` });
    if (ok) setResults((rs) => rs?.map((x) => (x.registrationId === r.registrationId ? { ...x, isInside: !r.isInside } : x)) ?? null);
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or team" className="pl-8" aria-label="Find a participant" />
      </div>
      {loading && !results && <p className="text-sm text-muted">Searching…</p>}
      {results && results.length === 0 && <p className="text-sm text-muted">Nobody registered matches &ldquo;{q}&rdquo;. Use walk-in registration if they&apos;re new.</p>}
      {results && results.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line">
          {results.map((r) => (
            <li key={r.registrationId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium">{r.name} {r.isInside && <Badge tone="success">inside</Badge>}</p>
                <p className="truncate text-xs text-muted">{[r.email, r.team && `Team ${r.team}`, r.organization].filter(Boolean).join(" · ")}</p>
              </div>
              {r.status === "APPROVED" ? (
                <Button size="sm" variant={r.isInside ? "outline" : "default"} disabled={busy} onClick={() => toggle(r)}>
                  {r.isInside ? <><LogOut /> Check out</> : <><LogIn /> Check in</>}
                </Button>
              ) : (
                <StatusBadge status={r.status} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type WalkIn = { registrationId: string; name: string; email: string; checkedIn: boolean; tempPassword: string | null };

/** On-the-spot registration for someone who turns up without signing up. */
export function WalkInForm({ hackathonId }: { hackathonId: string }) {
  const { run, busy } = useAction();
  const [done, setDone] = useState<WalkIn | null>(null);
  return (
    <div className="space-y-4">
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const res = await run<WalkIn>(`/api/hackathons/${hackathonId}/desk/walk-in`, {
            body: { name: f.get("name"), email: f.get("email"), organization: f.get("organization") || null, checkIn: f.get("checkIn") === "on" },
            success: "Registered",
          });
          if (res) { setDone(res); form.reset(); }
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" htmlFor="wi-name"><Input id="wi-name" name="name" required minLength={2} maxLength={80} autoComplete="off" /></Field>
          <Field label="Email" htmlFor="wi-email"><Input id="wi-email" name="email" type="email" required maxLength={200} autoComplete="off" /></Field>
        </div>
        <Field label="College or company (optional)" htmlFor="wi-org"><Input id="wi-org" name="organization" maxLength={100} autoComplete="off" /></Field>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Checkbox name="checkIn" defaultChecked label="Check them in now" />
          <Button type="submit" loading={busy}><UserPlus /> Register walk-in</Button>
        </div>
      </form>
      {done && (
        <div className="rounded-md border-[1.5px] border-frame bg-mint/50 p-3 text-sm" role="status">
          <p className="font-semibold">{done.name} is registered{done.checkedIn ? " and checked in" : ""}.</p>
          {done.tempPassword ? (
            <div className="mt-2 space-y-1">
              <p>New account created. Give them these details so they can sign in, join a team and submit:</p>
              <p className="font-mono">Login: {done.email}</p>
              <p className="flex items-center gap-2 font-mono">Password: <b>{done.tempPassword}</b>
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Copy password" onClick={() => navigator.clipboard.writeText(done.tempPassword!).then(() => toast.success("Copied"))}><Copy /></Button>
              </p>
              <p className="text-xs text-muted">Shown once. They choose their own password the first time they sign in.</p>
            </div>
          ) : (
            <p className="mt-1 text-muted">They already had an account, so they sign in with their own password.</p>
          )}
        </div>
      )}
    </div>
  );
}
