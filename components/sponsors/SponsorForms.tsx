"use client";

import { Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { humanize } from "@/lib/utils";

const TIERS = ["TITLE", "PLATINUM", "GOLD", "SILVER", "BRONZE", "PARTNER"];

type SponsorFields = { name: string; description: string | null; websiteUrl: string | null; logoUrl: string | null; brandColor: string | null };

/** Create (no id) or edit a sponsor organisation. Used by admins and by sponsors for their own profile. */
export function SponsorProfileForm({ id, initial, submitLabel = "Save" }: { id?: string; initial?: SponsorFields; submitLabel?: string }) {
  const { run, busy } = useAction();
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const body = { name: f.get("name"), description: f.get("description"), websiteUrl: f.get("websiteUrl"), logoUrl: f.get("logoUrl"), brandColor: f.get("brandColor") };
        const ok = await run(id ? `/api/sponsors/${id}` : "/api/sponsors", { method: id ? "PATCH" : "POST", body, success: id ? "Sponsor saved" : "Sponsor added" });
        if (ok && !id) form.reset();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
        <Field label="Name" htmlFor={`sn-${id ?? "new"}`}><Input id={`sn-${id ?? "new"}`} name="name" required minLength={2} maxLength={80} defaultValue={initial?.name} /></Field>
        <Field label="Brand colour" htmlFor={`sc-${id ?? "new"}`}><Input id={`sc-${id ?? "new"}`} name="brandColor" maxLength={7} placeholder="#1F6FEB" defaultValue={initial?.brandColor ?? ""} /></Field>
      </div>
      <Field label="About" htmlFor={`sd-${id ?? "new"}`}><Textarea id={`sd-${id ?? "new"}`} name="description" rows={2} maxLength={1500} defaultValue={initial?.description ?? ""} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Website" htmlFor={`sw-${id ?? "new"}`}><Input id={`sw-${id ?? "new"}`} name="websiteUrl" type="url" placeholder="https://" defaultValue={initial?.websiteUrl ?? ""} /></Field>
        <Field label="Logo URL (square)" htmlFor={`sl-${id ?? "new"}`}><Input id={`sl-${id ?? "new"}`} name="logoUrl" type="url" placeholder="https://" defaultValue={initial?.logoUrl ?? ""} /></Field>
      </div>
      <div><Button type="submit" variant={id ? "outline" : "brand"} loading={busy}>{submitLabel}</Button></div>
    </form>
  );
}

export function SponsorMembers({ sponsorId, members }: { sponsorId: string; members: { id: string; name: string; email: string }[] }) {
  const { run, busy } = useAction();
  return (
    <div className="space-y-2">
      {members.map((m) => (
        <div key={m.id} className="flex items-center justify-between text-sm">
          <span>{m.name} <span className="text-muted">· {m.email}</span></span>
          <Button size="icon-sm" variant="ghost" aria-label={`Remove ${m.name}`} disabled={busy} onClick={() => confirm(`Remove ${m.name} from this sponsor?`) && run(`/api/sponsors/${sponsorId}/members/${m.id}`, { method: "DELETE", success: "Removed" })}><Trash2 /></Button>
        </div>
      ))}
      <form className="flex gap-2" onSubmit={async (e) => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        const ok = await run(`/api/sponsors/${sponsorId}/members`, { body: { email: f.get("email") }, success: "Linked to sponsor" });
        if (ok) form.reset();
      }}>
        <Input name="email" type="email" required placeholder="rep@company.com" aria-label="Sponsor representative email" className="h-8 text-[13px]" />
        <Button type="submit" size="sm" variant="outline" disabled={busy}><UserPlus /> Link</Button>
      </form>
    </div>
  );
}

export function DeleteSponsorButton({ id, name }: { id: string; name: string }) {
  const { run, busy } = useAction();
  return <Button size="sm" variant="danger-outline" disabled={busy} onClick={() => confirm(`Delete ${name}? It disappears from every event.`) && run(`/api/sponsors/${id}`, { method: "DELETE", success: "Sponsor deleted" })}>Delete</Button>;
}

type Sponsorship = { id: string; tier: string; prize: string | null; challenge: string | null; perks: string | null; sponsor: { id: string; name: string } };

/** Admin: which sponsors support this event, and what they offer. */
export function EventSponsorsEditor({ hackathonId, sponsorships, allSponsors }: { hackathonId: string; sponsorships: Sponsorship[]; allSponsors: { id: string; name: string }[] }) {
  const { run, busy } = useAction();
  const available = allSponsors.filter((s) => !sponsorships.some((x) => x.sponsor.id === s.id));
  return (
    <div className="space-y-5">
      {sponsorships.length === 0 && <p className="text-sm text-muted">No sponsors on this event yet.</p>}
      {sponsorships.map((s) => (
        <form key={s.id} className="grid gap-2 rounded-lg border border-line p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(`/api/hackathons/${hackathonId}/sponsors/${s.id}`, { method: "PATCH", body: { tier: f.get("tier"), prize: f.get("prize"), challenge: f.get("challenge"), perks: f.get("perks") }, success: "Saved" });
          }}>
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{s.sponsor.name}</p>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${s.sponsor.name}`} disabled={busy} onClick={() => confirm(`Remove ${s.sponsor.name} from this event?`) && run(`/api/hackathons/${hackathonId}/sponsors/${s.id}`, { method: "DELETE", success: "Removed" })}><Trash2 /></Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-[150px_1fr]">
            <Select name="tier" defaultValue={s.tier} aria-label="Tier">{TIERS.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</Select>
            <Input name="prize" defaultValue={s.prize ?? ""} maxLength={300} placeholder="Prize, e.g. ₹50,000 for best use of our API" aria-label="Prize" />
          </div>
          <Textarea name="challenge" rows={2} defaultValue={s.challenge ?? ""} maxLength={1500} placeholder="Sponsor challenge (optional)" aria-label="Challenge" />
          <Input name="perks" defaultValue={s.perks ?? ""} maxLength={600} placeholder="Perks: credits, swag, interviews…" aria-label="Perks" />
          <div><Button type="submit" size="sm" variant="outline" loading={busy}>Save</Button></div>
        </form>
      ))}
      {available.length > 0 ? (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => {
          e.preventDefault(); const f = new FormData(e.currentTarget);
          run(`/api/hackathons/${hackathonId}/sponsors`, { body: { sponsorId: f.get("sponsorId"), tier: f.get("tier") }, success: "Sponsor added" });
        }}>
          <Select name="sponsorId" required className="w-56" aria-label="Sponsor">{available.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Select name="tier" defaultValue="GOLD" className="w-36" aria-label="Tier">{TIERS.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</Select>
          <Button type="submit" variant="brand" loading={busy}>Add sponsor</Button>
        </form>
      ) : (
        <p className="text-[13px] text-muted">Every sponsor organisation is already on this event. Create new ones under Sponsors in the sidebar.</p>
      )}
    </div>
  );
}
