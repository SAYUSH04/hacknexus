"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { DateTime } from "@/components/common/date-time";
import { useAction } from "@/hooks/use-action";
import { isoToLocal, localToIso } from "@/lib/client";

/** Lets an organiser move the submission deadline for one team only. */
export function ExtraTime({ teamId, teamName, deadline, until, closed }: { teamId: string; teamName: string; deadline: string | Date; until: string | Date | null; closed: boolean }) {
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const save = async (iso: string | null) => {
    const ok = await run(`/api/admin/teams/${teamId}/extra-time`, { method: "PUT", body: { until: iso }, success: iso ? "Extra time given. The team has been told." : "Extra time removed" });
    if (ok) setOpen(false);
  };
  /** Counted from the deadline, or from now once it has passed. */
  const plus = (minutes: number) => setValue(isoToLocal(new Date(Math.max(new Date(deadline).getTime(), Date.now()) + minutes * 60_000)));

  if (closed) return until ? <span className="text-[13px] text-muted">Until <DateTime value={until} format="short" /></span> : <span className="text-[13px] text-faint">—</span>;
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setValue(isoToLocal(until)); }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" aria-label={`Extra time for ${teamName}`}><Clock /> {until ? <DateTime value={until} format="short" /> : "Give"}</Button>
      </DialogTrigger>
      <DialogContent title={`Extra time for ${teamName}`} description="Only this team can submit until the new time. Everyone else keeps the event's deadline.">
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(localToIso(value)); }}>
          <p className="text-sm text-muted">Event deadline: <DateTime value={deadline} /></p>
          <div className="flex flex-wrap gap-2">
            {[[15, "+15 min"], [30, "+30 min"], [60, "+1 hour"]].map(([m, label]) => (
              <Button key={m} type="button" size="sm" variant="outline" onClick={() => plus(Number(m))}>{label}</Button>
            ))}
          </div>
          <Field label="New deadline for this team" htmlFor="extra-until"><Input id="extra-until" type="datetime-local" required value={value} onChange={(e) => setValue(e.target.value)} /></Field>
          <div className="flex justify-between gap-2">
            {until ? <Button type="button" variant="danger-outline" disabled={busy} onClick={() => save(null)}>Remove extra time</Button> : <span />}
            <Button type="submit" variant="brand" loading={busy}>Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
