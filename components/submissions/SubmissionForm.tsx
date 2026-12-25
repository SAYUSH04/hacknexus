"use client";

import { useEffect, useRef, useState } from "react";
import { UploadButton } from "@/components/common/UploadButton";
import { Send, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";
import { DateTime } from "@/components/common/date-time";
import { isUnreachable } from "@/lib/client";
import { dropDraft, readDraft, writeDraft } from "@/lib/device-store";

type Initial = {
  title: string; tagline: string | null; description: string; problem: string | null; solution: string | null;
  technologies: string[]; githubUrl: string | null; liveUrl: string | null; presentationUrl: string | null; videoUrl: string | null;
  screenshots: string[]; documents: string[]; trackId: string | null; problemStatementId: string | null; status: "DRAFT" | "SUBMITTED"; version: number;
};

/** What was typed but not saved, with the version it was typed on top of. */
type Typed = { fields: Record<string, string>; version: number; at: string };

const lines = (v: FormDataEntryValue | null) => String(v ?? "").split(/\n|,(?=\s*https?:)/).map((s) => s.trim()).filter(Boolean);

function fill(form: HTMLFormElement | null, fields: Record<string, string>) {
  for (const el of form?.elements ?? []) {
    if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) && el.name in fields) el.value = fields[el.name]!;
  }
}

export function SubmissionForm({
  teamId, initial, tracks, problems, disabled, reasons,
}: {
  teamId: string; initial: Initial | null; tracks: { id: string; name: string }[]; problems: { id: string; title: string }[]; disabled: boolean; reasons: string[];
}) {
  const { run, busy } = useAction();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submitted = initial?.status === "SUBMITTED";
  const shotsRef = useRef<HTMLTextAreaElement>(null);
  const docsRef = useRef<HTMLTextAreaElement>(null);
  const append = (el: HTMLTextAreaElement | null, url: string) => {
    if (!el) return;
    el.value = [el.value.trim(), url].filter(Boolean).join("\n");
    if (el.form) keep(el.form);
  };

  const formRef = useRef<HTMLFormElement>(null);
  const draftKey = `submission:${teamId}`;
  const version = useRef(initial?.version ?? 0);
  /** Text from an earlier visit. "restored" is already back in the form; "older" waits because a teammate has saved since. */
  const [found, setFound] = useState<{ typed: Typed; kind: "restored" | "older" } | null>(null);
  const [dirty, setDirty] = useState<"" | "kept" | "unkept">("");

  function keep(form: HTMLFormElement) {
    const fields: Record<string, string> = {};
    for (const [k, v] of new FormData(form)) if (typeof v === "string") fields[k] = v;
    setDirty(writeDraft(draftKey, { fields, version: version.current, at: new Date().toISOString() } satisfies Typed) ? "kept" : "unkept");
  }
  function putBack(typed: Typed) {
    fill(formRef.current, typed.fields);
    setDirty("kept");
  }

  useEffect(() => {
    if (disabled) return;
    const typed = readDraft<Typed>(draftKey);
    if (!typed) return;
    queueMicrotask(() => {
      const same = typed.version === version.current;
      if (same) { fill(formRef.current, typed.fields); setDirty("kept"); }
      setFound({ typed, kind: same ? "restored" : "older" });
    });
  }, [draftKey, disabled]);

  function forget() {
    dropDraft(draftKey);
    if (found?.kind === "restored") formRef.current?.reset();
    setFound(null);
    setDirty("");
  }

  async function save(form: HTMLFormElement, submit: boolean) {
    if (!form.reportValidity()) return;
    if (submit && !confirm("Submit this as your final project? You can still edit until the deadline.")) return;
    const f = new FormData(form);
    setErrors({});
    const body = {
        title: f.get("title"), tagline: f.get("tagline"), description: f.get("description"), problem: f.get("problem"), solution: f.get("solution"),
        technologies: String(f.get("technologies") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
        githubUrl: f.get("githubUrl"), liveUrl: f.get("liveUrl"), presentationUrl: f.get("presentationUrl"), videoUrl: f.get("videoUrl"),
        screenshots: lines(f.get("screenshots")), documents: lines(f.get("documents")),
        trackId: f.get("trackId") || null, problemStatementId: f.get("problemStatementId") || null,
        submit,
    };
    const send = (baseVersion?: number) => {
      let stale = false;
      return run<{ submission: { version: number } }>(`/api/teams/${teamId}/submission`, {
        method: "PUT",
        body: { ...body, baseVersion },
        success: submit ? "Project submitted 🎉" : submitted ? "Changes saved to your submission" : "Draft saved",
        onError: (e) => {
          stale = e.status === 409;
          if (isUnreachable(e)) toast.error(`No connection, so this isn't ${submit ? "submitted" : "saved"} yet. ${dirty === "unkept" ? "Keep this page open" : "What you typed is kept on this device"}, and try again when you're back online.`);
          return stale || isUnreachable(e);
        },
      }).then((saved) => ({ saved, stale }));
    };
    let { saved, stale } = await send(version.current);
    // Every save is in the version history, so nothing is lost either way.
    if (stale && confirm("Someone on your team saved a newer version while this page was open. Replace it with yours? Theirs stays in the version history.")) ({ saved, stale } = await send());
    if (stale) toast.error("Not saved. Reload the page to see your teammate's version; yours is kept on this device.");
    if (!saved) return;
    version.current = saved.submission.version;
    dropDraft(draftKey);
    setFound(null);
    setDirty("");
  }

  return (
    <form ref={formRef} className="space-y-6" onInput={(e) => keep(e.currentTarget)} onSubmit={(e) => { e.preventDefault(); save(e.currentTarget, !submitted); }}>
      {disabled && reasons.length > 0 && (
        <div className="rounded-lg border border-warning/20 bg-warning-soft p-4 text-sm text-warning">
          <p className="font-medium">You can&apos;t save right now</p>
          <ul className="mt-1 list-disc pl-5">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}
      {found && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-[1.5px] border-frame bg-butter/60 px-4 py-3 text-sm">
          <p>
            {found.kind === "restored"
              ? <>Text you hadn&apos;t saved (<DateTime value={found.typed.at} />) is back in the form. Save it to keep it.</>
              : <>You typed something here (<DateTime value={found.typed.at} />) and didn&apos;t save it. Your team has saved a newer version since, shown below.</>}
          </p>
          <div className="flex gap-2">
            {found.kind === "older" && <Button type="button" size="sm" onClick={() => { putBack(found.typed); setFound({ ...found, kind: "restored" }); }}>Use my text</Button>}
            <Button type="button" size="sm" variant="outline" onClick={forget}>{found.kind === "restored" ? "Undo" : "Discard it"}</Button>
          </div>
        </div>
      )}
      <fieldset disabled={disabled} className="space-y-6">
        <Card>
          <CardHeader><div><CardTitle>The project</CardTitle><CardDescription>What judges read first.</CardDescription></div></CardHeader>
          <CardContent className="grid gap-4">
            <Field label="Project title" htmlFor="title" error={errors.title}><Input id="title" name="title" defaultValue={initial?.title} required minLength={3} maxLength={100} /></Field>
            <Field label="One-line pitch" htmlFor="tagline"><Input id="tagline" name="tagline" defaultValue={initial?.tagline ?? ""} maxLength={160} /></Field>
            <Field label="Description" htmlFor="description"><Textarea id="description" name="description" defaultValue={initial?.description} rows={5} required maxLength={10000} /></Field>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Problem" htmlFor="problem"><Textarea id="problem" name="problem" defaultValue={initial?.problem ?? ""} rows={4} maxLength={4000} /></Field>
              <Field label="Proposed solution" htmlFor="solution"><Textarea id="solution" name="solution" defaultValue={initial?.solution ?? ""} rows={4} maxLength={4000} /></Field>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {tracks.length > 0 && (
                <Field label="Track" htmlFor="trackId">
                  <Select id="trackId" name="trackId" defaultValue={initial?.trackId ?? ""}>
                    <option value="">Not specified</option>
                    {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </Select>
                </Field>
              )}
              {problems.length > 0 && (
                <Field label="Problem statement" htmlFor="problemStatementId">
                  <Select id="problemStatementId" name="problemStatementId" defaultValue={initial?.problemStatementId ?? ""}>
                    <option value="">Open innovation</option>
                    {problems.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                  </Select>
                </Field>
              )}
            </div>
            <Field label="Technologies used" htmlFor="technologies" hint="Comma-separated, e.g. Next.js, PostgreSQL, Python"><Input id="technologies" name="technologies" defaultValue={initial?.technologies.join(", ")} /></Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><div><CardTitle>Links and media</CardTitle><CardDescription>Only http(s) links are accepted. Make repositories public or share access with organisers.</CardDescription></div></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <Field label="GitHub repository" htmlFor="githubUrl"><Input id="githubUrl" name="githubUrl" type="url" placeholder="https://github.com/…" defaultValue={initial?.githubUrl ?? ""} /></Field>
            <Field label="Live deployment" htmlFor="liveUrl"><Input id="liveUrl" name="liveUrl" type="url" placeholder="https://…" defaultValue={initial?.liveUrl ?? ""} /></Field>
            <Field label="Slides link" htmlFor="presentationUrl" hint="Only if your slides are online. Upload a PPT file in the box at the top."><Input id="presentationUrl" name="presentationUrl" type="url" placeholder="https://…" defaultValue={initial?.presentationUrl ?? ""} /></Field>
            <Field label="Demo video" htmlFor="videoUrl"><Input id="videoUrl" name="videoUrl" type="url" placeholder="YouTube, Loom…" defaultValue={initial?.videoUrl ?? ""} /></Field>
            <Field label={<span className="flex items-center justify-between">Screenshots <UploadButton purpose="screenshot" label="Upload image" onUploaded={(url) => append(shotsRef.current, url)} /></span>} htmlFor="screenshots" hint="One image link per line, up to 10. Images up to 4 MB.">
              <Textarea ref={shotsRef} id="screenshots" name="screenshots" rows={3} defaultValue={initial?.screenshots.join("\n")} />
            </Field>
            <Field label={<span className="flex items-center justify-between">Supporting documents <UploadButton purpose="document" label="Upload file" onUploaded={(url) => append(docsRef.current, url)} /></span>} htmlFor="documents" hint="One link per line, up to 10. PDF or images up to 4 MB; link to bigger files on Drive.">
              <Textarea ref={docsRef} id="documents" name="documents" rows={3} defaultValue={initial?.documents.join("\n")} />
            </Field>
          </CardContent>
        </Card>

        <div data-bottom-bar className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-canvas/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
          {dirty && <p role="status" className="w-full text-right text-xs text-warning sm:mr-auto sm:w-auto sm:text-left">{dirty === "kept" ? "Not saved yet. Kept on this device." : "Not saved yet."}</p>}
          {submitted ? (
            <Button type="submit" variant="brand" loading={busy}><Save /> Save changes</Button>
          ) : (
            <>
              <Button type="button" variant="outline" loading={busy} onClick={(e) => save(e.currentTarget.form!, false)}><Save /> Save draft</Button>
              <Button type="submit" variant="brand" loading={busy}><Send /> Submit project</Button>
            </>
          )}
        </div>
      </fieldset>
    </form>
  );
}
