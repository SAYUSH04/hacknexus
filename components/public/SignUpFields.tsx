"use client";

import { Field, Input, Select, Textarea } from "@/components/ui/input";
import type { Question } from "@/lib/registration-questions";

/** The event's sign-up questions, used when registering and when joining through a team's link. */
export function SignUpFields({ requirePhone, questions, phone }: { requirePhone: boolean; questions: Question[]; phone: string | null }) {
  return (
    <>
      <Field label="Experience level" htmlFor="experience">
        <Select id="experience" name="experience" defaultValue="INTERMEDIATE">
          <option value="BEGINNER">Beginner, this is one of my first hackathons</option>
          <option value="INTERMEDIATE">Intermediate, I&apos;ve done a few</option>
          <option value="ADVANCED">Advanced, I&apos;m a regular</option>
        </Select>
      </Field>
      <Field label="Why do you want to join?" htmlFor="motivation" hint="Optional. Helps organisers review faster.">
        <Textarea id="motivation" name="motivation" maxLength={1000} rows={3} />
      </Field>
      <Field label={requirePhone ? "Phone number" : "Phone number (optional)"} htmlFor="phone" hint="Only the organisers can see this. They use it to reach you about the event.">
        <Input id="phone" name="phone" type="tel" autoComplete="tel" maxLength={25} required={requirePhone} defaultValue={phone ?? ""} placeholder="+91 98765 43210" />
      </Field>
      {questions.map((q) => (
        <Field key={q.id} label={q.required ? q.label : `${q.label} (optional)`} htmlFor={`q-${q.id}`}>
          {q.type === "text" ? (
            <Input id={`q-${q.id}`} name={`q-${q.id}`} maxLength={500} required={q.required} />
          ) : (
            <Select id={`q-${q.id}`} name={`q-${q.id}`} required={q.required} defaultValue="">
              <option value="">Choose…</option>
              {(q.type === "yesno" ? ["Yes", "No"] : q.options).map((o) => <option key={o} value={o}>{o}</option>)}
            </Select>
          )}
        </Field>
      ))}
    </>
  );
}

/** The body the sign-up APIs expect, read from a form that contains SignUpFields. */
export function readSignUp(f: FormData, questions: Question[]) {
  return {
    motivation: f.get("motivation"),
    experience: f.get("experience") || undefined,
    phone: f.get("phone"),
    answers: Object.fromEntries(questions.map((q) => [q.id, String(f.get(`q-${q.id}`) ?? "")])),
  };
}
