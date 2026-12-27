import { z } from "zod";
import { emailSchema } from "./auth";
import { optionalText } from "./common";
import { teamNameSchema } from "./team";
import { TARGET_PATTERN, type ColumnTarget } from "@/lib/team-form";

export const sheetLinkSchema = z.object({ sheetUrl: z.string().trim().min(1, "Paste the link to the Google Sheet.").max(500) });

const cell = z.string().max(2000);

/** The sheet as the admin sees it on the page, plus what each column holds. */
export const importPlanSchema = z
  .object({
    headers: z.array(z.string().max(200)).min(1).max(80),
    rows: z.array(z.array(cell).max(80)).min(1).max(500, "Import at most 500 answers at a time."),
    columns: z.array(z.string().regex(TARGET_PATTERN).transform((t) => t as ColumnTarget)).max(80),
  })
  .refine((v) => v.columns.length === v.headers.length && v.rows.every((r) => r.length === v.headers.length), "The sheet's columns don't line up. Load it again.")
  .refine((v) => {
    const once = v.columns.filter((t) => t !== "skip" && t !== "note");
    return new Set(once).size === once.length;
  }, "Two columns are set to the same thing. Change one of them.")
  .refine((v) => v.columns.includes("p0.name") || v.columns.includes("members"), "Choose which column holds the leader's name.");

export const importTeamsSchema = z.object({
  plan: importPlanSchema,
  /** Positions in `plan.rows` to register. */
  pick: z.array(z.number().int().min(0).max(499)).min(1, "Pick at least one team.").max(500),
  approve: z.boolean().default(true),
  sheetUrl: z.string().trim().max(500).nullable().optional(),
});

export const teamLoginsSchema = z.object({
  teamIds: z.array(z.string().min(1).max(40)).min(1).max(10),
  /** lead: one login per team. everyone: one per person. Left out, each team keeps what it has. */
  who: z.enum(["lead", "everyone"]).optional(),
});

/** Emailing each lead their login and passes. Few per call, so one request stays short. */
export const emailLeadsSchema = z.object({ teamIds: z.array(z.string().min(1).max(40)).min(1).max(5) });

/** Teams made without sign-ups: one login each, for the team lead. */
export const createTeamLoginsSchema = z.object({
  teams: z
    .array(
      z.object({
        name: z.union([z.literal(""), teamNameSchema]).default(""),
        lead: z.union([z.literal(""), z.string().trim().min(2, "Each lead's name needs at least 2 characters.").max(80)]).default(""),
        email: z.union([z.literal(""), emailSchema]).default(""),
      }),
    )
    .min(1, "Create at least one team.")
    .max(50, "Create at most 50 teams at a time."),
});

export const teammateSchema = z.object({ name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80) });

export const adminTeamSchema = z.object({ name: teamNameSchema.optional(), trackId: z.string().max(40).nullable().optional() });

const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^[\d +()./-]*$/, "Phone numbers can only have digits, spaces and + - ( ).")
  .transform((v) => v || null)
  .nullable()
  .optional();

export const adminMemberSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  /** Blank means they have no email yet; they get a made-up login. */
  email: z.union([z.literal(""), emailSchema]).nullable().optional(),
  phone,
  organization: optionalText(100),
});
