"use client";

import { useState } from "react";
import { LifeBuoy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";

const TABLE_KEY = "hnx-table";
/** Teams stay at one table, so it's typed once. Only read once the dialog opens, in the browser. */
const lastTable = () => { try { return localStorage.getItem(TABLE_KEY) ?? ""; } catch { return ""; } };

export function HelpRequestDialog({ hackathonId, size }: { hackathonId: string; size?: "sm" }) {
  const [open, setOpen] = useState(false);
  const { run, busy } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size={size} data-tour="help"><LifeBuoy /> Ask for help</Button>
      </DialogTrigger>
      <DialogContent title="Ask a volunteer for help" description="Volunteers on duty get notified straight away.">
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const ok = await run(`/api/hackathons/${hackathonId}/help`, {
              body: { kind: f.get("kind"), title: f.get("title"), description: f.get("description"), location: f.get("location") },
              success: "Help is on the way",
            });
            if (!ok) return;
            try { localStorage.setItem(TABLE_KEY, String(f.get("location") ?? "")); } catch { /* not remembered */ }
            setOpen(false);
          }}
        >
          <Field label="What kind of help?" htmlFor="kind">
            <Select id="kind" name="kind" defaultValue="TECHNICAL">
              <option value="TECHNICAL">Technical: code, laptop, Wi-Fi, this site</option>
              <option value="GENERAL">Anything else: food, room, first aid, questions</option>
            </Select>
          </Field>
          <Field label="What do you need?" htmlFor="title"><Input id="title" name="title" required minLength={3} maxLength={120} placeholder="Wi-Fi not working at our table" /></Field>
                    <Field label="Where are you?" htmlFor="location" hint="Table number, room, or 'online'."><Input id="location" name="location" maxLength={120} defaultValue={lastTable()} /></Field>
          <Field label="Details (optional)" htmlFor="description"><Textarea id="description" name="description" maxLength={2000} rows={2} /></Field>
          <Button type="submit" loading={busy}>Send request</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ResolveHelpButton({ id }: { id: string }) {
  const { run, busy } = useAction();
  return (
    <Button size="sm" variant="ghost" loading={busy} onClick={() => run(`/api/help/${id}`, { method: "PATCH", body: { status: "RESOLVED" }, success: "Marked as resolved" })}>
      Mark resolved
    </Button>
  );
}
