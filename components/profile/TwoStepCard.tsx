"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { useAction } from "@/hooks/use-action";

/** Set up, use and turn off two-step sign-in. */
export function TwoStepCard({ on, codesLeft }: { on: boolean; codesLeft: number }) {
  const router = useRouter();
  const { run, busy } = useAction();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const url = "/api/me/two-step";

  if (codes) {
    return (
      <div className="grid gap-4">
        <p className="text-sm text-ink-2">
          <b className="text-ink">Two-step sign-in is on. Save these recovery codes now.</b> Each one signs you in once if you lose your phone. They won&apos;t be shown again.
        </p>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-md border border-line bg-sunken/50 p-4 font-mono text-sm" data-testid="recovery-codes">
          {codes.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const file = URL.createObjectURL(new Blob([`HackNexus recovery codes (each works once)\n\n${codes.join("\n")}\n`], { type: "text/plain" }));
              Object.assign(document.createElement("a"), { href: file, download: "hacknexus-recovery-codes.txt" }).click();
              URL.revokeObjectURL(file);
            }}
          >
            Download codes
          </Button>
        </div>
        <Checkbox checked={saved} onChange={(e) => setSaved(e.target.checked)} label="I've saved these somewhere other than my phone" />
        <div><Button type="button" disabled={!saved} onClick={() => { setCodes(null); setSetup(null); router.refresh(); }}>Done</Button></div>
      </div>
    );
  }

  if (on) {
    return (
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          await run(url, { method: "DELETE", body: { password: f.get("password"), code: f.get("code") }, success: "Two-step sign-in is off" });
        }}
      >
        <p className="text-sm text-ink-2">
          <b className="text-success">On.</b> You have {codesLeft} recovery {codesLeft === 1 ? "code" : "codes"} left.
          {codesLeft < 4 && " Turn it off and on again to get a new set."}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" htmlFor="ts-password"><PasswordInput id="ts-password" name="password" autoComplete="current-password" required /></Field>
          <Field label="Code from your app, or a recovery code" htmlFor="ts-code"><Input id="ts-code" name="code" autoComplete="one-time-code" required maxLength={20} /></Field>
        </div>
        <div><Button type="submit" variant="outline" loading={busy}>Turn off</Button></div>
      </form>
    );
  }

  if (setup) {
    return (
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const res = await run<{ recoveryCodes: string[] }>(url, { method: "PUT", body: { code: f.get("code") }, refresh: false });
          if (res) setCodes(res.recoveryCodes);
        }}
      >
        <p className="text-sm text-ink-2">Scan this with an authenticator app, such as Google Authenticator or Microsoft Authenticator. Then type the 6-digit code it shows.</p>
        <div className="flex flex-wrap items-center gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-md border border-line bg-white" />
          <div className="min-w-0 text-[13px] text-muted">
            <p>Can&apos;t scan it? Type this key into the app:</p>
            <p className="mt-1 break-all font-mono text-ink" data-testid="totp-secret">{setup.secret.match(/.{4}/g)!.join(" ")}</p>
          </div>
        </div>
        <Field label="6-digit code" htmlFor="ts-confirm" className="max-w-48"><Input id="ts-confirm" name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={7} autoFocus /></Field>
        <div className="flex gap-2">
          <Button type="submit" loading={busy}>Turn on</Button>
          <Button type="button" variant="ghost" onClick={() => setSetup(null)}>Cancel</Button>
        </div>
      </form>
    );
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const res = await run<{ secret: string; qr: string }>(url, { body: { password: f.get("password") }, refresh: false });
        if (res) setSetup(res);
      }}
    >
      <Field label="Confirm your password to start" htmlFor="ts-start" className="max-w-72"><PasswordInput id="ts-start" name="password" autoComplete="current-password" required /></Field>
      <div><Button type="submit" variant="outline" loading={busy}>Set up two-step sign-in</Button></div>
    </form>
  );
}
