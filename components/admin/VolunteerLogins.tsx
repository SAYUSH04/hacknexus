"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { CredentialSheet, type Credential } from "@/components/admin/StaffAccounts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { DUTIES, DUTY_HINT, DUTY_LABEL, type Duty } from "@/lib/duties";
import { pluralize } from "@/lib/utils";

type Sheet = { credentials: Credential[]; hackathon: { id: string; title: string; slug: string } };

/** Logins for the whole volunteer crew in one go, split by duty. `have` is how many each duty has already. */
export function VolunteerLogins({ hackathonId, have }: { hackathonId: string; have: Record<Duty, number> }) {
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [counts, setCounts] = useState<Record<Duty, number>>({ REGISTRATION: 2, TECHNICAL: 3, SUPPORT: 3 });
  const [names, setNames] = useState<Record<Duty, string>>({ REGISTRATION: "", TECHNICAL: "", SUPPORT: "" });
  const total = DUTIES.reduce((n, d) => n + counts[d], 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const people = DUTIES.flatMap((duty) => {
      const typed = names[duty].split(",").map((n) => n.trim()).filter(Boolean);
      return Array.from({ length: counts[duty] }, (_, i) => ({ name: typed[i] ?? `${DUTY_LABEL[duty]} ${have[duty] + i + 1}`, duty }));
    });
    const res = await run<Sheet>("/api/admin/staff-accounts", { body: { role: "VOLUNTEER", hackathonId, people }, success: `${pluralize(total, "volunteer login")} created` });
    if (!res) return;
    setOpen(false);
    setSheet(res);
    setNames({ REGISTRATION: "", TECHNICAL: "", SUPPORT: "" });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button variant="brand"><UserPlus /> Create volunteer logins</Button></DialogTrigger>
        <DialogContent title="Volunteer logins" description="Say how many volunteers each duty needs. You get a login slip for each one.">
          <form className="space-y-5" onSubmit={submit}>
            {DUTIES.map((d) => (
              <fieldset key={d} className="space-y-1.5">
                <legend className="text-sm font-bold">{DUTY_LABEL[d]}{have[d] > 0 && <span className="font-normal text-muted"> · {have[d]} already</span>}</legend>
                <p className="text-xs text-muted">{DUTY_HINT[d]}</p>
                <div className="flex gap-2">
                  <Input type="number" min={0} max={30} value={counts[d]} onChange={(e) => setCounts({ ...counts, [d]: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })} className="w-20 shrink-0" aria-label={`Number for ${DUTY_LABEL[d]}`} />
                  <Input value={names[d]} onChange={(e) => setNames({ ...names, [d]: e.target.value })} placeholder="Names, separated by commas (optional)" aria-label={`Names for ${DUTY_LABEL[d]}`} />
                </div>
              </fieldset>
            ))}
            <Button type="submit" loading={busy} disabled={total < 1}>Create {pluralize(total, "login")}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!sheet} onOpenChange={(o) => !o && setSheet(null)}>
        {sheet && (
          <DialogContent title="Login slips" description="Passwords are shown only now. Print or download them before you close this window. Everyone picks their own password at first sign-in." className="max-w-2xl">
            <CredentialSheet credentials={sheet.credentials} hackathon={sheet.hackathon} />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
