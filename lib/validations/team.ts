import { z } from "zod";
import { optionalText } from "./common";

export const teamNameSchema = z
  .string()
  .trim()
  .min(2, "Team name must be at least 2 characters.")
  .max(50)
  .regex(/^[\p{L}\p{N} _.'&-]+$/u, "Use letters, numbers, spaces and - _ . ' & only.");

export const createTeamSchema = z.object({
  hackathonId: z.string(),
  name: teamNameSchema,
  description: optionalText(300),
  trackId: z.string().nullable().optional(),
  lookingForMembers: z.boolean().optional(),
});

export const updateTeamSchema = createTeamSchema.omit({ hackathonId: true }).partial();

export const inviteSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email.")).optional(),
    userId: z.string().min(1).max(40).optional(),
    message: optionalText(200),
  })
  .refine((d) => d.email || d.userId, { path: ["email"], message: "Enter a valid email." });

export const respondInviteSchema = z.object({ accept: z.boolean() });

// The null check comes first: coercing null to a date would give 1970.
export const extraTimeSchema = z.object({ until: z.union([z.null(), z.iso.datetime({ offset: true, error: "Enter a valid date." }).transform((v) => new Date(v))]) });
