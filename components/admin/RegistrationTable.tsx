"use client";

import { useState } from "react";
import { Check, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { StatusBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { useAction } from "@/hooks/use-action";
import { humanize } from "@/lib/utils";
import { readAnswers } from "@/lib/registration-questions";

type Row = {
  id: string; status: string; createdAt: string | Date; motivation: string | null; experience: string | null; phone: string | null; formAnswers: unknown;
  user: { name: string; email: string; organization: string | null; teamMemberships: { team: { name: string } }[] };
};

export function RegistrationTable({ hackathonId, rows }: { hackathonId: string; rows: Row[] }) {
  const { run, busy } = useAction();
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const all = rows.length > 0 && selected.length === rows.length;

  const decide = async (ids: string[], status: string) => {
    let note: string | null = null;
    if (status === "REJECTED") note = prompt("Optional note to the participant(s):") ?? null;
    const ok = await run(`/api/hackathons/${hackathonId}/registrations`, { body: { ids, status, note }, success: `${ids.length} registration(s) ${status.toLowerCase()}` });
    if (ok) setSelected([]);
  };

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-brand-soft/50 px-4 py-2 text-sm">
          <span className="mr-2 font-medium">{selected.length} selected</span>
          <Button size="sm" variant="brand" disabled={busy} onClick={() => decide(selected, "APPROVED")}><Check /> Approve</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(selected, "WAITLISTED")}><Clock /> Waitlist</Button>
          <Button size="sm" variant="danger-outline" disabled={busy} onClick={() => decide(selected, "REJECTED")}><X /> Reject</Button>
        </div>
      )}
      <Table>
        <THead>
          <tr>
            <TH className="w-10"><input type="checkbox" checked={all} onChange={() => setSelected(all ? [] : rows.map((r) => r.id))} aria-label="Select all" className="accent-brand" /></TH>
            <TH>Participant</TH><TH>Team</TH><TH>Experience</TH><TH>Registered</TH><TH>Status</TH><TH className="text-right">Actions</TH>
          </tr>
        </THead>
        <TBody>
          {rows.map((r) => (
            <TR key={r.id}>
              <TD><input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.user.name}`} className="accent-brand" /></TD>
              <TD>
                <p className="font-medium">{r.user.name}</p>
                <p className="text-xs text-muted">{r.user.email}{r.user.organization ? ` · ${r.user.organization}` : ""}</p>
                {r.phone && <p className="text-xs text-muted"><a href={`tel:${r.phone.replace(/[^+\d]/g, "")}`} className="hover:text-ink hover:underline">{r.phone}</a></p>}
                {r.motivation && <p className="mt-1 line-clamp-2 max-w-md text-xs text-ink-2" title={r.motivation}>&ldquo;{r.motivation}&rdquo;</p>}
                {readAnswers(r.formAnswers).length > 0 && (
                  <details className="mt-1 max-w-md text-xs">
                    <summary className="cursor-pointer text-muted hover:text-ink">Answers</summary>
                    <dl className="mt-1 space-y-1">
                      {readAnswers(r.formAnswers).map((x, i) => <div key={i}><dt className="text-muted">{x.q}</dt><dd className="text-ink-2">{x.a}</dd></div>)}
                    </dl>
                  </details>
                )}
              </TD>
              <TD className="text-[13px]">{r.user.teamMemberships[0]?.team.name ?? <span className="text-faint">Solo</span>}</TD>
              <TD className="text-[13px] text-muted">{r.experience ? humanize(r.experience) : "—"}</TD>
              <TD className="whitespace-nowrap text-[13px] text-muted"><DateTime value={r.createdAt} format="short" /></TD>
              <TD><StatusBadge status={r.status} /></TD>
              <TD className="text-right">
                {r.status !== "CANCELLED" && (
                  <div className="flex justify-end gap-1">
                    {r.status !== "APPROVED" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide([r.id], "APPROVED")}>Approve</Button>}
                    {r.status !== "REJECTED" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide([r.id], "REJECTED")}>Reject</Button>}
                  </div>
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
