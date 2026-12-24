import { z } from "zod";
import { badRequest } from "@/lib/errors";

/** A question an organiser adds to an event's sign-up form. */
export const questionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]{1,20}$/i),
    label: z.string().trim().min(3, "Write the question.").max(200),
    type: z.enum(["text", "choice", "yesno"]),
    options: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
    required: z.boolean().default(false),
  })
  .refine((q) => q.type !== "choice" || new Set(q.options).size >= 2, "Give at least two different choices to pick from.");

export const questionsSchema = z
  .array(questionSchema)
  .max(15, "Up to 15 questions.")
  .refine((qs) => new Set(qs.map((q) => q.id)).size === qs.length, "Two questions share an id. Remove one and add it again.");

export type Question = z.infer<typeof questionSchema>;
export type Answer = { q: string; a: string };

/** The questions stored on an event. Anything unreadable counts as no questions. */
export function readQuestions(json: unknown): Question[] {
  const r = questionsSchema.safeParse(json);
  return r.success ? r.data : [];
}

export function readAnswers(json: unknown): Answer[] {
  const r = z.array(z.object({ q: z.string(), a: z.string() })).safeParse(json);
  return r.success ? r.data : [];
}

/** Checks a sign-up against what the event asks for, and returns what to store. */
export function checkSignUp(
  event: { requirePhone: boolean; registrationQuestions: unknown },
  input: { phone?: string | null; answers?: Record<string, string> },
) {
  if (event.requirePhone && !input.phone) throw badRequest("Enter your phone number so organisers can reach you.");
  const answers: Answer[] = [];
  for (const q of readQuestions(event.registrationQuestions)) {
    const a = input.answers?.[q.id]?.trim() ?? "";
    if (!a) {
      if (q.required) throw badRequest(`Answer this question to register: ${q.label}`);
      continue;
    }
    if (q.type === "choice" && !q.options.includes(a)) throw badRequest(`Pick one of the choices for: ${q.label}`);
    if (q.type === "yesno" && a !== "Yes" && a !== "No") throw badRequest(`Answer yes or no: ${q.label}`);
    // The question is stored with its answer, so editing the form later never changes what someone answered.
    answers.push({ q: q.label, a });
  }
  return { phone: input.phone ?? null, formAnswers: answers };
}
