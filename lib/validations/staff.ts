import { z } from "zod";
import { emailSchema } from "./auth";
import { DUTIES } from "@/lib/duties";
import { optionalText } from "./common";

export const STAFF_ACCOUNT_ROLES = ["JUDGE", "VOLUNTEER", "MENTOR"] as const;

/** Admin creates many judge / volunteer / mentor accounts at once. */
export const bulkStaffAccountsSchema = z
  .object({
    role: z.enum(STAFF_ACCOUNT_ROLES),
    hackathonId: z.string().max(40).nullable().optional(),
    responsibilities: optionalText(120),
    /** Volunteers only. A person's own duty below wins over this one. */
    duty: z.enum(DUTIES).nullable().optional(),
    /** "Quick" mode: this many numbered accounts with generated logins. */
    count: z.number().int().min(1, "Create at least one account.").max(100, "Create at most 100 accounts at a time.").optional(),
    /** "Named" mode: one entry per person. A blank email gets a generated login. */
    people: z
      .array(
        z.object({
          name: z.string().trim().min(2, "Each name needs at least 2 characters.").max(80),
          email: z.union([z.literal(""), emailSchema]).nullable().optional(),
          duty: z.enum(DUTIES).nullable().optional(),
        }),
      )
      .max(100, "Add at most 100 people at a time.")
      .optional(),
  })
  .refine((v) => (v.count ?? 0) > 0 || (v.people?.length ?? 0) > 0, { message: "Say how many accounts to create, or list the people." });

export const staffDutySchema = z.object({ duty: z.enum(DUTIES).nullable() });

export const judgeClaimSchema = z.object({ submissionId: z.string().min(1).max(40) });

export const walkInSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  email: emailSchema,
  organization: optionalText(100),
  checkIn: z.boolean().default(true),
});

export const deskCheckInSchema = z.object({
  registrationId: z.string().min(1).max(40),
  type: z.enum(["CHECK_IN", "CHECK_OUT"]).optional(),
  /** Set when a check-in made offline is synced later. */
  scannedAt: z.coerce.date().optional(),
});

export const reopenSchema = z.object({ assignmentId: z.string().min(1).max(40) });

export const conflictSchema = z.object({
  submissionId: z.string().min(1).max(40),
  reason: optionalText(200),
});

export const perkSchema = z.object({
  name: z.string().trim().min(2, "Name it, e.g. Lunch day 1.").max(60),
  kind: z.enum(["MEAL", "SWAG", "OTHER"]).default("MEAL"),
});

export const redeemSchema = z.object({
  perkId: z.string().min(1).max(40),
  code: z.string().trim().min(6).max(200),
});
