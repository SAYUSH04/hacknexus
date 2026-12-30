import { z } from "zod";
import { DUTIES } from "@/lib/duties";
import { questionsSchema } from "@/lib/registration-questions";
import { isoDate, optionalText, optionalUrl } from "./common";

export const hackathonSchema = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters.").max(100),
    tagline: optionalText(160),
    description: z.string().trim().min(20, "Description must be at least 20 characters.").max(10_000),
    bannerUrl: optionalUrl,
    logoUrl: optionalUrl,
    mode: z.enum(["ONLINE", "IN_PERSON", "HYBRID"]),
    location: optionalText(200),
    registrationOpensAt: isoDate,
    registrationClosesAt: isoDate,
    startsAt: isoDate,
    endsAt: isoDate,
    submissionDeadline: isoDate,
    maxParticipants: z.coerce.number().int().min(1).max(100_000).nullable().optional(),
    minTeamSize: z.coerce.number().int().min(1).max(20),
    maxTeamSize: z.coerce.number().int().min(1).max(20),
    allowMultipleTeams: z.boolean().default(false),
    requireApproval: z.boolean().default(true),
    requirePhone: z.boolean().default(false),
    registrationQuestions: questionsSchema.default([]),
    resultsWinnersOnly: z.boolean().default(false),
    shareFeedback: z.boolean().default(false),
    rules: optionalText(20_000),
    prizes: optionalText(5_000),
    contactEmail: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional()
      .refine((v) => v == null || z.email().safeParse(v).success, "Enter a valid email."),
    certificateSignatory: optionalText(80),
    certificateSignatoryTitle: optionalText(80),
    certificateAccent: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #4B58C8.")
      .optional(),
  })
  .superRefine((d, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (d.registrationClosesAt <= d.registrationOpensAt)
      issue("registrationClosesAt", "Registration must close after it opens.");
    if (d.registrationClosesAt > d.endsAt) issue("registrationClosesAt", "Registration must close before the event ends.");
    if (d.endsAt <= d.startsAt) issue("endsAt", "The event must end after it starts.");
    if (d.submissionDeadline < d.startsAt) issue("submissionDeadline", "Submissions are due after the event starts.");
    if (d.submissionDeadline > d.endsAt) issue("submissionDeadline", "Submissions are due before the event ends.");
    if (d.minTeamSize > d.maxTeamSize) issue("minTeamSize", "Minimum team size can't exceed the maximum.");
  });

export type HackathonInput = z.infer<typeof hackathonSchema>;

export const trackSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: optionalText(500),
});

export const problemSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(4000),
  trackId: z.string().nullable().optional(),
});

/** Releases saved drafts to everyone. */
export const publishProblemsSchema = z.object({ ids: z.array(z.uuid()).min(1).max(50), showOnScreen: z.boolean().default(true) });

export const criterionSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: optionalText(300),
  weight: z.coerce.number().min(0.1, "Weight must be at least 0.1.").max(100),
  maxScore: z.coerce.number().int().min(1).max(100),
});

export const staffSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email.")),
  role: z.enum(["JUDGE", "VOLUNTEER", "MENTOR"]),
  responsibilities: optionalText(300),
  duty: z.enum(DUTIES).nullable().optional(),
});

export const statusSchema = z.object({ status: z.enum(["DRAFT", "PUBLISHED", "COMPLETED", "ARCHIVED"]) });
/** A new event starts as a draft unless the organiser publishes it at once or records one that is already over. */
export const newHackathonSchema = hackathonSchema.and(z.object({ status: z.enum(["DRAFT", "PUBLISHED", "COMPLETED"]).default("DRAFT") }));

export const applyRubricSchema = z.object({ presetId: z.string().min(1).max(60) });
export const saveRubricSchema = z.object({
  name: z.string().trim().min(3).max(60),
  description: z.string().trim().max(200).nullable().optional(),
});
export const tieBreakSchema = z.object({ autoTieBreak: z.boolean() });

export const screenUpdateSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set-mode"), mode: z.enum(["auto", "message", "results"]), message: z.string().trim().max(240).nullable().optional() }),
  z.object({ action: z.literal("show-problems"), problemId: z.string().max(64).nullable() }),
  z.object({ action: z.literal("reveal"), step: z.enum(["next", "prev", "reset"]), revealLimit: z.coerce.number().int().min(1).max(20).optional() }),
  z.object({ action: z.literal("rotate-key") }),
]);
