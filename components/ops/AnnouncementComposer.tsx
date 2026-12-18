"use client";

import { Megaphone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";

export function AnnouncementComposer({ hackathonId, hackathons }: { hackathonId?: string; hackathons?: { id: string; title: string }[] }) {
  const { run, busy } = useAction();
  return (
    <form className="grid gap-3" onSubmit={async (e) => {
      e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
      const ok = await run("/api/announcements", {
        body: { hackathonId: hackathonId ?? (f.get("hackathonId") || null), title: f.get("title"), body: f.get("body"), audience: f.get("audience"), pinned: f.get("pinned") === "on", notify: f.get("notify") === "on" },
        success: "Announcement posted",
      });
      if (ok) form.reset();
    }}>
      {hackathons && (
        <Field label="Event" htmlFor="hackathonId">
          <Select id="hackathonId" name="hackathonId" defaultValue=""><option value="">Whole platform</option>{hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}</Select>
        </Field>
      )}
      <Field label="Title" htmlFor="a-title"><Input id="a-title" name="title" required minLength={3} maxLength={120} /></Field>
      <Field label="Message" htmlFor="a-body"><Textarea id="a-body" name="body" required minLength={3} rows={3} /></Field>
      <Field label="Audience" htmlFor="audience">
        <Select id="audience" name="audience" defaultValue="EVERYONE">
          <option value="EVERYONE">Everyone (public)</option><option value="PARTICIPANTS">Participants</option><option value="JUDGES">Judges</option><option value="VOLUNTEERS">Volunteers</option>
        </Select>
      </Field>
      <div className="flex flex-wrap gap-5">
        <Checkbox name="notify" defaultChecked label="Send as a notification" />
        <Checkbox name="pinned" label="Pin to top" />
      </div>
      <div><Button type="submit" loading={busy}><Megaphone /> Post announcement</Button></div>
    </form>
  );
}

export function DeleteAnnouncement({ id }: { id: string }) {
  const { run, busy } = useAction();
  return <Button size="icon-sm" variant="ghost" aria-label="Delete announcement" disabled={busy} onClick={() => confirm("Delete this announcement?") && run(`/api/announcements/${id}`, { method: "DELETE", success: "Deleted" })}><Trash2 /></Button>;
}
