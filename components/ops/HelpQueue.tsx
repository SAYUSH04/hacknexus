"use client";

import { HandHelping } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/common/status";
import { RelativeTime } from "@/components/common/date-time";
import { EmptyState } from "@/components/common/page";
import { useAction } from "@/hooks/use-action";

type Req = { id: string; title: string; description: string; location: string | null; kind: "TECHNICAL" | "GENERAL"; status: "OPEN" | "IN_PROGRESS" | "RESOLVED"; createdAt: string | Date; requester: { name: string }; team: { name: string } | null; assignee: { id: string; name: string } | null };

export function HelpQueue({ requests, meId, isAdmin = false }: { requests: Req[]; meId: string; isAdmin?: boolean }) {
  const { run, busy } = useAction();
  if (requests.length === 0) return <EmptyState icon={HandHelping} title="No help requests" description="Participants' requests show up here in real time." />;
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {requests.map((r) => (
        <li key={r.id} className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between ${r.status === "RESOLVED" ? "opacity-60" : ""}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2"><p className="text-sm font-medium">{r.title}</p>{r.kind === "TECHNICAL" && <Badge tone="info">Technical</Badge>}<StatusBadge status={r.status} /></div>
            {r.description && <p className="mt-0.5 text-[13px] text-ink-2">{r.description}</p>}
            <p className="mt-1 text-xs text-muted">{r.requester.name}{r.team ? ` · ${r.team.name}` : ""}{r.location ? ` · 📍 ${r.location}` : ""} · <RelativeTime value={r.createdAt} />{r.assignee ? ` · ${r.assignee.name} on it` : ""}</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            {r.status === "OPEN" && <Button size="sm" variant="brand" disabled={busy} onClick={() => run(`/api/help/${r.id}`, { method: "PATCH", body: { claim: true }, success: "You're on it" })}>I&apos;ll help</Button>}
            {r.status === "IN_PROGRESS" && (r.assignee?.id === meId || isAdmin) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(`/api/help/${r.id}`, { method: "PATCH", body: { release: true }, success: "Handed back. The other volunteers were told." })}>Hand back</Button>}
            {r.status === "IN_PROGRESS" && (r.assignee?.id === meId || isAdmin) && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(`/api/help/${r.id}`, { method: "PATCH", body: { status: "RESOLVED" }, success: "Resolved" })}>Resolve</Button>}
            {r.status === "RESOLVED" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(`/api/help/${r.id}`, { method: "PATCH", body: { status: "OPEN" } })}>Reopen</Button>}
          </div>
        </li>
      ))}
    </ul>
  );
}
