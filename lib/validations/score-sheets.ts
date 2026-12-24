import { z } from "zod";
import { criterionSchema } from "./hackathon";
import { optionalText } from "./common";

export const createSheetsSchema = z.object({
  /** Null keeps the event's current categories. */
  criteria: z
    .array(criterionSchema)
    .min(1, "Add at least one category.")
    .max(20)
    .refine((c) => new Set(c.map((x) => x.name.toLowerCase())).size === c.length, "Two categories have the same name.")
    .nullable(),
  judgeIds: z.array(z.string().max(40)).max(50).default([]),
  newJudges: z.array(z.string().trim().min(2, "Judge names need at least 2 characters.").max(60)).max(50).default([]),
  /** Null means every team. */
  teamIds: z.array(z.string().max(40)).min(1).max(1000).nullable(),
  dateText: z.string().trim().min(1, "Add the date to print.").max(40),
});

export const saveMarksSchema = z.object({
  /** One mark per printed category, in printed order. */
  marks: z.array(z.number().min(0).max(100)).min(1).max(20),
  comments: optionalText(4000),
  /** Straightened photo of the sheet, as a JPEG data URL. */
  image: z.string().max(1_400_000, "That picture is too large.").regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/).nullable().optional(),
});
