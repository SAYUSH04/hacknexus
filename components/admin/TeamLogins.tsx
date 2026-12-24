"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { CredentialSheet, type Credential } from "@/components/admin/StaffAccounts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { pluralize } from "@/lib/utils";

type Sheet = { credentials: Credential[]; hackathon: { id: string; title: string; slug: string } };

/** "Team name, Lead name, email" per line; the lead and email may be left out. */
function parseTeams(text: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    const email = parts.find((p) => p.includes("@")) ?? "";
    const [name = "", lead = ""] = parts.filter((p) => p !== email);
    return { name, lead, email };
  });
}

/** One login per team, for its lead. `have` is how many teams the event has already. */
export function TeamLogins({ hackathonId, have, fromForm }: { hackathonId: string; have: number; fromForm: number }) {
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [count, setCount] = useState(10);
  const [list, setList] = useState("");
  const typed = parseTeams(list);
  const teams = [...typed, ...Array.from({ length: Math.max(0, count - typed.length) }, () => ({ name: "", lead: "", email: "" }))];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await run<Sheet>(`/api/hackathons/${hackathonId}/team-logins`, { body: { teams }, success: `${pluralize(teams.length, "team login")} created` });
    if (!res) return;
    setOpen(false);
    setSheet(res);
    setList("");
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button variant={have ? "outline" : "brand"}><KeyRound /> Create team logins</Button></DialogTrigger>
        <DialogContent title="Team logins" description="Makes the teams with one login each. Give it to the team lead, who names the team, adds teammates and submits the project.">
          <form className="space-y-4" onSubmit={submit}>
            {have > 0 && <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">This event already has {pluralize(have, "team")}. These will be extra teams.{fromForm > 0 && <> {fromForm === 1 ? "One of them" : `${fromForm} of them`} came from your Google Form. To give those a login, close this and press Login slips instead.</>}</p>}
            <Field label="How many teams?" htmlFor="tl-count"><Input id="tl-count" type="number" min={1} max={50} value={count} onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className="w-24" /></Field>
            <Field label="Team names, if you have them" htmlFor="tl-list" hint="One team per line. The lead's name and email are optional. Teams without a line are called Team 01, Team 02 and so on until they choose a name.">
              <Textarea id="tl-list" value={list} onChange={(e) => setList(e.target.value)} placeholder={"Byte Me, Priya Raman\nNull Pointers, Arjun Mehta, arjun@college.edu"} className="min-h-28 font-mono text-[13px]" />
            </Field>
            <Button type="submit" loading={busy}>Create {pluralize(teams.length, "team login")}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!sheet} onOpenChange={(o) => !o && setSheet(null)}>
        {sheet && (
          <DialogContent title="Login slips" description="Passwords are shown only now. Print or download them before you close this window. Each lead picks their own password at first sign-in." className="max-w-2xl">
            <CredentialSheet credentials={sheet.credentials} hackathon={sheet.hackathon} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
