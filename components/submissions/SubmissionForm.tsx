"use client";

import { useRef, useState } from "react";
import { UploadButton } from "@/components/common/UploadButton";
import { Send, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";

type Initial = {
  title: string; tagline: string | null; description: string; problem: string | null; solution: string | null;
  technologies: string[]; githubUrl: string | null; liveUrl: string | null; presentationUrl: string | null; videoUrl: string | null;
  screenshots: string[]; documents: string[]; trackId: string | null; problemStatementId: string | null; status: "DRAFT" | "SUBMITTED";
};

const lines = (v: FormDataEntryValue | null) => String(v ?? "").split(/\n|,(?=\s*https?:)/).map((s) => s.trim()).filter(Boolean);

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
    if (el) el.value = [el.value.trim(), url].filter(Boolean).join("\n");
  };

  async function save(form: HTMLFormElement, submit: boolean) {
    if (!form.reportValidity()) return;
    if (submit && !confirm("Submit this as your final project? You can still edit until the deadline.")) return;
    const f = new FormData(form);
    setErrors({});
    await run(`/api/teams/${teamId}/submission`, {
      method: "PUT",
      body: {
        title: f.get("title"), tagline: f.get("tagline"), description: f.get("description"), problem: f.get("problem"), solution: f.get("solution"),
        technologies: String(f.get("technologies") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
        githubUrl: f.get("githubUrl"), liveUrl: f.get("liveUrl"), presentationUrl: f.get("presentationUrl"), videoUrl: f.get("videoUrl"),
        screenshots: lines(f.get("screenshots")), documents: lines(f.get("documents")),
        trackId: f.get("trackId") || null, problemStatementId: f.get("problemStatementId") || null,
        submit,
      },
      success: submit ? "Project submitted 🎉" : submitted ? "Changes saved to your submission" : "Draft saved",
    }).catch(() => undefined);
  }

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(e.currentTarget, !submitted); }}>
      {disabled && reasons.length > 0 && (
        <div className="rounded-lg border border-warning/20 bg-warning-soft p-4 text-sm text-warning">
          <p className="font-medium">You can&apos;t save right now</p>
          <ul className="mt-1 list-disc pl-5">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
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
            <Field label="Presentation" htmlFor="presentationUrl"><Input id="presentationUrl" name="presentationUrl" type="url" placeholder="Slides link" defaultValue={initial?.presentationUrl ?? ""} /></Field>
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
