import { z } from "zod";
import { id, isoDate, optionalText, optionalUrl } from "./common";

// ── Schedule & FAQ ────────────────────────────────────────────────────

export const SCHEDULE_KINDS = ["CEREMONY", "WORKSHOP", "MEAL", "MENTORING", "DEADLINE", "JUDGING", "SOCIAL", "OTHER"] as const;

export const scheduleItemSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    description: optionalText(1000),
    kind: z.enum(SCHEDULE_KINDS).default("OTHER"),
    location: optionalText(120),
    startsAt: isoDate,
    endsAt: isoDate.nullable().optional(),
  })
  .refine((d) => !d.endsAt || d.endsAt > d.startsAt, { path: ["endsAt"], message: "End must be after the start." });

export const scheduleBulkSchema = z.object({
  items: z.array(scheduleItemSchema).min(1).max(60),
  replace: z.boolean().default(false),
});

export const scheduleDraftSchema = z.object({
  notes: optionalText(1500),
  useAi: z.boolean().default(true),
});

export const faqSchema = z.object({
  question: z.string().trim().min(5).max(300),
  answer: z.string().trim().min(2).max(3000),
});

export const askSchema = z.object({
  question: z.string().trim().min(3, "Ask a full question.").max(500),
});

// ── Mentors ───────────────────────────────────────────────────────────

export const mentorSlotsSchema = z
  .object({
    startsAt: isoDate,
    endsAt: isoDate,
    slotMinutes: z.coerce.number().int().min(10).max(120),
    topic: optionalText(120),
    location: optionalText(200),
  })
  .refine((d) => d.endsAt > d.startsAt, { path: ["endsAt"], message: "End must be after the start." });

export const bookSessionSchema = z.object({ teamId: id });

export const mentorRequestSchema = z.object({
  teamId: id,
  mentorId: id.nullable().optional(),
  topic: z.string().trim().min(3).max(120),
  details: z.string().trim().min(10, "Add a little more detail so a mentor can prepare.").max(2000),
});

export const mentorRequestUpdateSchema = z.object({
  action: z.enum(["accept", "resolve", "cancel", "reopen"]),
  response: optionalText(1000),
  sessionId: id.nullable().optional(),
});

// ── Sponsors ──────────────────────────────────────────────────────────

export const SPONSOR_TIERS = ["TITLE", "PLATINUM", "GOLD", "SILVER", "BRONZE", "PARTNER"] as const;

export const sponsorSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: optionalText(1500),
  websiteUrl: optionalUrl,
  logoUrl: optionalUrl,
  brandColor: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .refine((v) => v == null || /^#[0-9a-fA-F]{6}$/.test(v), "Use a hex colour like #1F6FEB."),
});

export const hackathonSponsorSchema = z.object({
  sponsorId: id,
  tier: z.enum(SPONSOR_TIERS).default("PARTNER"),
  prize: optionalText(300),
  challenge: optionalText(1500),
  perks: optionalText(600),
});

export const hackathonSponsorUpdateSchema = hackathonSponsorSchema.omit({ sponsorId: true });

export const sponsorMemberSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email.")),
});

export const sponsorEngagementSchema = z.object({
  ids: z.array(id).min(1).max(30),
});

// ── Similarity ────────────────────────────────────────────────────────

export const similarityReviewSchema = z.object({
  status: z.enum(["PENDING", "CLEARED", "NEEDS_FOLLOW_UP"]),
  note: optionalText(1000),
});

// ── Matching ──────────────────────────────────────────────────────────

export const matchQuerySchema = z.object({
  teamId: id.optional(),
  ai: z.boolean().default(false),
});
