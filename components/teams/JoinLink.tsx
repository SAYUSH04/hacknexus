"use client";

import { Copy, Link2, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";

/** The leader's link for bringing teammates in. Whoever opens it can register for the event and join in one step. */
export function JoinLink({ teamId, url }: { teamId: string; url: string | null }) {
  const { run, busy } = useAction();
  const api = `/api/teams/${teamId}/join-link`;
  if (!url) {
    return (
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">Make a link and send it to your teammates. It also signs them up for the event.</p>
        <Button variant="brand" loading={busy} onClick={() => run(api, { method: "POST", success: "Join link ready" })}><Link2 /> Create join link</Button>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        <Input readOnly value={url} aria-label="Team join link" onFocus={(e) => e.currentTarget.select()} />
        <Button
          variant="brand"
          onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy. Select the link and copy it."))}
        >
          <Copy /> Copy
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs text-muted">
        <span className="mr-auto">Anyone with this link can join until your team is full. Removing a member turns it off.</span>
        <div className="flex">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm("Make a new link? The current one stops working.") && run(api, { method: "POST", success: "New link ready" })}><RefreshCw /> New link</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(api, { method: "DELETE", success: "Join link turned off" })}><X /> Turn off</Button>
        </div>
      </div>
    </div>
  );
}
