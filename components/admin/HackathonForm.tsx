"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, isoToLocal, isUnreachable, localToIso } from "@/lib/client";
import { toast } from "sonner";
import { UploadButton } from "@/components/common/UploadButton";
import { QuestionEditor } from "@/components/admin/QuestionEditor";
import { readQuestions, type Question } from "@/lib/registration-questions";

/** What each field is called on the page, in page order, for the list of problems beside the button. */
const FIELD_NAMES: Record<string, string> = {
  title: "Title", tagline: "Tagline", description: "Description", bannerUrl: "Banner image", logoUrl: "Logo URL", location: "Venue / location", contactEmail: "Contact email",
  registrationOpensAt: "Registration opens", registrationClosesAt: "Registration closes", startsAt: "Hacking starts", endsAt: "Event ends", submissionDeadline: "Submission deadline",
  maxParticipants: "Participant limit", minTeamSize: "Min team size", maxTeamSize: "Max team size", registrationQuestions: "Sign-up form questions",
  rules: "Rules and guidelines", prizes: "Prizes", certificateSignatory: "Signatory name", certificateSignatoryTitle: "Signatory title", certificateAccent: "Accent colour",
};
const DATES = ["registrationOpensAt", "registrationClosesAt", "startsAt", "endsAt", "submissionDeadline"];

const CREATED: Record<string, string> = { DRAFT: "Hackathon created as a draft", PUBLISHED: "Published. The event is now public.", COMPLETED: "Saved as a completed event" };

export type HackathonFormValues = {
  title: string; tagline: string | null; description: string; bannerUrl: string | null; logoUrl: string | null;
  mode: "ONLINE" | "IN_PERSON" | "HYBRID"; location: string | null;
  registrationOpensAt: string | Date; registrationClosesAt: string | Date; startsAt: string | Date; endsAt: string | Date; submissionDeadline: string | Date;
  maxParticipants: number | null; minTeamSize: number; maxTeamSize: number; allowMultipleTeams: boolean; requireApproval: boolean;
  requirePhone: boolean; registrationQuestions: unknown; resultsWinnersOnly: boolean; shareFeedback: boolean;
  rules: string | null; prizes: string | null; contactEmail: string | null;
  certificateSignatory: string | null; certificateSignatoryTitle: string | null; certificateAccent: string | null;
};

export function HackathonForm({ id, initial }: { id?: string; initial?: HackathonFormValues }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [failure, setFailure] = useState("");
  const failureBox = useRef<HTMLDivElement>(null);
  // The box opens at the foot of the page, often just out of view.
  useEffect(() => { if (failure) failureBox.current?.scrollIntoView({ block: "nearest" }); }, [failure, errors]);
  const err = (k: string) => errors[k]?.[0];
  const problems = Object.keys(FIELD_NAMES).filter(err);
  const [questions, setQuestions] = useState<Question[]>(() => readQuestions(initial?.registrationQuestions));
  const [banner, setBanner] = useState(initial?.bannerUrl ?? "");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const pressed = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const status = pressed?.value || "DRAFT";
    const s = (k: string) => String(f.get(k) ?? "");
    const body = {
      title: s("title"), tagline: s("tagline"), description: s("description"), bannerUrl: s("bannerUrl"), logoUrl: s("logoUrl"),
      mode: s("mode"), location: s("location"),
      registrationOpensAt: localToIso(s("registrationOpensAt")), registrationClosesAt: localToIso(s("registrationClosesAt")),
      startsAt: localToIso(s("startsAt")), endsAt: localToIso(s("endsAt")), submissionDeadline: localToIso(s("submissionDeadline")),
      maxParticipants: s("maxParticipants") ? Number(s("maxParticipants")) : null,
      minTeamSize: Number(s("minTeamSize")), maxTeamSize: Number(s("maxTeamSize")),
      allowMultipleTeams: f.get("allowMultipleTeams") === "on", requireApproval: f.get("requireApproval") === "on",
      requirePhone: f.get("requirePhone") === "on", registrationQuestions: questions,
      resultsWinnersOnly: f.get("resultsWinnersOnly") === "on", shareFeedback: f.get("shareFeedback") === "on",
      rules: s("rules"), prizes: s("prizes"), contactEmail: s("contactEmail"),
      certificateSignatory: s("certificateSignatory"), certificateSignatoryTitle: s("certificateSignatoryTitle"), certificateAccent: s("certificateAccent") || undefined,
    };
    setErrors({});
    setFailure("");
    setBusy(status);
    try {
      const res = await api<{ hackathon: { id: string } }>(id ? `/api/hackathons/${id}` : "/api/hackathons", { method: id ? "PATCH" : "POST", body: id ? body : { ...body, status } });
      toast.success(id ? "Changes saved" : CREATED[status]);
      router.push(`/admin/hackathons/${res.hackathon.id}${id || status === "COMPLETED" ? "" : "/setup"}`);
      router.refresh();
      // A new event's buttons stay off until its page opens, so a second press can't create it twice.
      if (id) setBusy("");
    } catch (e) {
      const ex = e as Error & { details?: Record<string, string[]> };
      const details = { ...ex.details };
      // A date with any part missing reads as empty, though the page still shows the parts that were filled in.
      for (const k of DATES) if (details[k] && !s(k)) details[k] = ["Fill in the whole date and time, including AM or PM."];
      setErrors(details);
      setFailure(isUnreachable(ex) ? "Couldn't reach the site. Check your connection and try again." : ex.message);
      setBusy("");
    }
  }

  function goTo(k: string) {
    const el = document.getElementById(k);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }

  const v = initial;
  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <Card>
        <CardHeader><div><CardTitle>Basics</CardTitle><CardDescription>Shown on the public event page.</CardDescription></div></CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Title" htmlFor="title" error={err("title")}><Input id="title" name="title" defaultValue={v?.title} required /></Field>
          <Field label="Tagline" htmlFor="tagline" error={err("tagline")}><Input id="tagline" name="tagline" defaultValue={v?.tagline ?? ""} placeholder="48 hours to build for climate resilience" /></Field>
          <Field label="Description" htmlFor="description" error={err("description")}><Textarea id="description" name="description" rows={6} defaultValue={v?.description} required /></Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Banner image" htmlFor="bannerUrl" error={err("bannerUrl")} hint="Wide image, at least 1600×600. Paste a link or upload (PNG, JPEG, WebP, up to 4 MB).">
              <div className="flex gap-2"><Input id="bannerUrl" name="bannerUrl" type="url" value={banner} onChange={(e) => setBanner(e.target.value)} /><UploadButton purpose="banner" onUploaded={setBanner} /></div>
            </Field>
            <Field label="Logo URL" htmlFor="logoUrl" error={err("logoUrl")}><Input id="logoUrl" name="logoUrl" type="url" defaultValue={v?.logoUrl ?? ""} /></Field>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Format" htmlFor="mode">
              <Select id="mode" name="mode" defaultValue={v?.mode ?? "IN_PERSON"}>
                <option value="IN_PERSON">In person</option><option value="ONLINE">Online</option><option value="HYBRID">Hybrid</option>
              </Select>
            </Field>
            <Field label="Venue / location" htmlFor="location" error={err("location")} className="md:col-span-2"><Input id="location" name="location" defaultValue={v?.location ?? ""} /></Field>
          </div>
          <Field label="Contact email" htmlFor="contactEmail" error={err("contactEmail")}><Input id="contactEmail" name="contactEmail" type="email" defaultValue={v?.contactEmail ?? ""} /></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Schedule</CardTitle><CardDescription>Times are in your local time zone.</CardDescription></div></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Registration opens" htmlFor="registrationOpensAt" error={err("registrationOpensAt")}><Input id="registrationOpensAt" name="registrationOpensAt" type="datetime-local" defaultValue={isoToLocal(v?.registrationOpensAt)} required /></Field>
          <Field label="Registration closes" htmlFor="registrationClosesAt" error={err("registrationClosesAt")}><Input id="registrationClosesAt" name="registrationClosesAt" type="datetime-local" defaultValue={isoToLocal(v?.registrationClosesAt)} required /></Field>
          <Field label="Hacking starts" htmlFor="startsAt" error={err("startsAt")}><Input id="startsAt" name="startsAt" type="datetime-local" defaultValue={isoToLocal(v?.startsAt)} required /></Field>
          <Field label="Event ends" htmlFor="endsAt" error={err("endsAt")}><Input id="endsAt" name="endsAt" type="datetime-local" defaultValue={isoToLocal(v?.endsAt)} required /></Field>
          <Field label="Submission deadline" htmlFor="submissionDeadline" error={err("submissionDeadline")}><Input id="submissionDeadline" name="submissionDeadline" type="datetime-local" defaultValue={isoToLocal(v?.submissionDeadline)} required /></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Participation</CardTitle></div></CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Participant limit" htmlFor="maxParticipants" error={err("maxParticipants")} hint="Leave empty for no limit. Extra sign-ups join the waitlist."><Input id="maxParticipants" name="maxParticipants" type="number" min={1} defaultValue={v?.maxParticipants ?? ""} /></Field>
            <Field label="Min team size" htmlFor="minTeamSize" error={err("minTeamSize")}><Input id="minTeamSize" name="minTeamSize" type="number" min={1} max={20} defaultValue={v?.minTeamSize ?? 1} required /></Field>
            <Field label="Max team size" htmlFor="maxTeamSize" error={err("maxTeamSize")}><Input id="maxTeamSize" name="maxTeamSize" type="number" min={1} max={20} defaultValue={v?.maxTeamSize ?? 4} required /></Field>
          </div>
          <Checkbox name="requireApproval" defaultChecked={v?.requireApproval ?? true} label="Review every registration before approving it" />
          <Checkbox name="allowMultipleTeams" defaultChecked={v?.allowMultipleTeams ?? false} label="Allow a participant to be on more than one team" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Sign-up form</CardTitle><CardDescription>Everyone is asked for their experience, why they want to join and a phone number. Add anything else you need to know. Only organisers see the answers.</CardDescription></div></CardHeader>
        <CardContent className="grid gap-4">
          <Checkbox name="requirePhone" defaultChecked={v?.requirePhone ?? true} label="A phone number is required" />
          <div id="registrationQuestions" tabIndex={-1}><QuestionEditor questions={questions} onChange={setQuestions} error={err("registrationQuestions")} /></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Results and feedback</CardTitle></div></CardHeader>
        <CardContent className="grid gap-4">
          <Checkbox name="resultsWinnersOnly" defaultChecked={v?.resultsWinnersOnly ?? true} label={<>Show only winners and finalists on the public results page <span className="text-muted">(off: every team&apos;s rank and score is public)</span></>} />
          <Checkbox name="shareFeedback" defaultChecked={v?.shareFeedback ?? true} label={<>Let teams read the judges&apos; comments after results are out <span className="text-muted">(without judges&apos; names. Decide before judging starts, because judges are told who will read what they write)</span></>} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Rules and prizes</CardTitle></div></CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Rules and guidelines" htmlFor="rules" error={err("rules")}><Textarea id="rules" name="rules" rows={6} defaultValue={v?.rules ?? ""} /></Field>
          <Field label="Prizes" htmlFor="prizes" error={err("prizes")}><Textarea id="prizes" name="prizes" rows={4} defaultValue={v?.prizes ?? ""} /></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Certificate template</CardTitle><CardDescription>Printed on certificates in HackNexus&apos; own design. To use your own design instead, save the event, then upload it under Certificates.</CardDescription></div></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <Field label="Signatory name" htmlFor="certificateSignatory"><Input id="certificateSignatory" name="certificateSignatory" defaultValue={v?.certificateSignatory ?? ""} /></Field>
          <Field label="Signatory title" htmlFor="certificateSignatoryTitle"><Input id="certificateSignatoryTitle" name="certificateSignatoryTitle" defaultValue={v?.certificateSignatoryTitle ?? ""} placeholder="Lead Organiser" /></Field>
          <Field label="Accent colour" htmlFor="certificateAccent" error={err("certificateAccent")}><Input id="certificateAccent" name="certificateAccent" type="color" defaultValue={v?.certificateAccent ?? "#4B58C8"} className="h-9 p-1" /></Field>
        </CardContent>
      </Card>

      {failure && (
        <div ref={failureBox} role="alert" className="scroll-mb-24 rounded-md bg-danger-soft px-4 py-3 text-sm">
          <p className="font-semibold text-danger">{id ? "Your changes weren't saved." : "The event wasn't created."} What you typed is still here.</p>
          {problems.length ? (
            <ul className="mt-2 grid gap-1">
              {problems.map((k) => <li key={k}><button type="button" className="text-left font-medium underline" onClick={() => goTo(k)}>{FIELD_NAMES[k]}</button>: {err(k)}</li>)}
            </ul>
          ) : <p className="mt-1">{failure}</p>}
        </div>
      )}
      {!id && (
        <p className="text-sm text-muted">
          <b className="text-ink">Create draft</b>: only organisers see it. <b className="text-ink">Publish</b>: everyone can see it now. <b className="text-ink">Completed</b>: for an event that is already over.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => router.back()}>Cancel</Button>
        {id ? <Button type="submit" variant="brand" loading={!!busy}>Save changes</Button> : (
          <>
            <Button type="submit" value="DRAFT" variant="outline" loading={busy === "DRAFT"} disabled={!!busy}>Create draft</Button>
            <Button type="submit" value="PUBLISHED" variant="brand" loading={busy === "PUBLISHED"} disabled={!!busy}>Publish</Button>
            <Button type="submit" value="COMPLETED" variant="outline" loading={busy === "COMPLETED"} disabled={!!busy}>Completed</Button>
          </>
        )}
      </div>
    </form>
  );
}
