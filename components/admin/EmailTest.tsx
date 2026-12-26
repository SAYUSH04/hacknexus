"use client";

import { useState } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";

/** Shows which address emails come from, and lets an admin check that they arrive. */
export function EmailTest({ sender, defaultTo }: { sender: string; defaultTo: string }) {
  const { run, busy } = useAction();
  const [to, setTo] = useState(defaultTo);
  return (
    <form
      className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border-[1.5px] border-line-strong bg-surface px-4 py-3 text-sm text-ink-2"
      onSubmit={(e) => {
        e.preventDefault();
        run("/api/admin/test-email", { method: "POST", body: { email: to }, success: `Sent to ${to}. If it isn't in the inbox, look in Spam.` });
      }}
    >
      <MailCheck className="size-4 shrink-0 text-brand" />
      <p className="min-w-0 flex-1 basis-60 break-words"><b className="text-ink">Email is set up.</b> Messages come from {sender}.</p>
      <Input type="email" required value={to} onChange={(e) => setTo(e.target.value)} placeholder="you@gmail.com" aria-label="Send a test email to" className="w-full sm:w-56" />
      <Button type="submit" variant="outline" loading={busy}>Send a test email</Button>
    </form>
  );
}
