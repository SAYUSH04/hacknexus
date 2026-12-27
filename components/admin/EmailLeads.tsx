"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, KeyRound, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { api } from "@/lib/client";
import { pluralize } from "@/lib/utils";
import type { LeadEmailResult } from "@/services/team-emails";
import type { AdminTeam } from "@/services/team-import";

const BATCH = 5;
const at = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Emails each team lead their login and the team's QR passes, and shows who still needs them another way. */
export function EmailLeads({ hackathonId, teams, emailed, sender, onSlip }: { hackathonId: string; teams: AdminTeam[]; emailed: Record<string, string>; sender: string | null; onSlip: (team: AdminTeam) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Record<string, LeadEmailResult>>({});
  const [progress, setProgress] = useState<string | null>(null);

  const rows = teams.flatMap((team) => {
    const lead = team.members.find((m) => m.isLeader);
    return lead ? [{ team, lead, mailable: !lead.noEmail }] : [];
  });
  const chosen = rows.filter((r) => r.mailable && picked.has(r.team.id));
  const replaced = chosen.filter((r) => r.lead.editable && emailed[r.team.id]).length;

  function show() {
    // Leads who were emailed already start unticked: a second email replaces their password.
    setPicked(new Set(rows.filter((r) => r.mailable && !emailed[r.team.id]).map((r) => r.team.id)));
    setResults({});
    setOpen(true);
  }

  async function send() {
    const ids = chosen.map((r) => r.team.id);
    let sent = 0, failed = 0;
    try {
      for (let i = 0; i < ids.length; i += BATCH) {
        setProgress(`${i} of ${ids.length}`);
        const part = await api<{ results: LeadEmailResult[] }>(`/api/hackathons/${hackathonId}/team-emails`, { body: { teamIds: ids.slice(i, i + BATCH) } });
        const ok = part.results.filter((r) => r.state === "sent").map((r) => r.teamId);
        sent += ok.length;
        failed += part.results.length - ok.length;
        setResults((old) => ({ ...old, ...Object.fromEntries(part.results.map((r) => [r.teamId, r])) }));
        // Only the ones that didn't go out stay ticked, ready to try again.
        setPicked((old) => new Set([...old].filter((id) => !ok.includes(id))));
      }
      if (failed) toast.error(`${pluralize(failed, "email")} didn't go out. The list says why.`);
      else toast.success(`${pluralize(sent, "email")} sent. Ask the leads to look in Spam too.`);
    } catch (e) {
      toast.error((e as Error).message);
    }
    setProgress(null);
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" onClick={show}><Mail /> Email logins and passes</Button>
      <Dialog open={open} onOpenChange={(o) => progress === null && setOpen(o)}>
        <DialogContent title="Email logins and passes" description="Each team lead gets one email with their login and a PDF of the team's QR passes. Leads who already chose a password get only the passes. Each team has one login, for its lead." className="max-w-2xl">
          <div className="space-y-4">
            {!sender && <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">Email isn&apos;t set up on this site, so nothing can be sent yet. Add <code>GMAIL_USER</code> and <code>GMAIL_APP_PASSWORD</code> in Vercel, then redeploy. Until then, download the passes here and use Login slips.</p>}
            <ul className="max-h-[45vh] divide-y divide-line overflow-y-auto rounded-md border border-line text-[13px]">
              {rows.map(({ team, lead, mailable }) => {
                const result = results[team.id];
                return (
                  <li key={team.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                    <label className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                      <input type="checkbox" className="size-4 shrink-0 accent-brand" disabled={!sender || !mailable || progress !== null} checked={mailable && picked.has(team.id)} onChange={(e) => setPicked((old) => { const next = new Set(old); if (e.target.checked) next.add(team.id); else next.delete(team.id); return next; })} />
                      <span className="min-w-0">
                        <span className="block font-medium">{team.name}</span>
                        <span className="block break-words text-xs text-muted">{lead.name}{mailable && <> · {lead.email}</>}</span>
                        {result?.error && <span className="block text-xs text-danger">{result.error}</span>}
                      </span>
                    </label>
                    {!mailable ? <Badge tone="warning">No email</Badge> : result?.error ? <Badge tone="danger">Not sent</Badge> : emailed[team.id] ? <Badge tone="success">Sent {at(emailed[team.id]!)}</Badge> : result?.state === "sent" ? <Badge tone="success">Sent</Badge> : null}
                    {!lead.editable && <Badge>Signed in</Badge>}
                    {!mailable && lead.editable && <Button size="sm" variant="ghost" onClick={() => { setOpen(false); onSlip(team); }}><KeyRound /> Login slip</Button>}
                    <Button asChild size="sm" variant="ghost"><a href={`/api/admin/teams/${team.id}/passes`} download aria-label={`Download passes for ${team.name}`}><Download /> Passes</a></Button>
                  </li>
                );
              })}
            </ul>
            {rows.some((r) => !r.mailable) && <p className="text-[13px] text-muted">For a lead with no email, add the address under Edit on their team. Or send them their slip and passes yourself, for example on WhatsApp.</p>}
            {replaced > 0 && <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">{pluralize(replaced, "lead")} you ticked got an email before and {replaced === 1 ? "hasn't" : "haven't"} signed in. The new email replaces the password in the old one.</p>}
            <Button onClick={send} loading={progress !== null} disabled={!sender || chosen.length === 0}><Send /> {progress ? `Sending, ${progress}` : `Send ${pluralize(chosen.length, "email")}`}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
