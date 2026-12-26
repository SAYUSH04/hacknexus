import { z } from "zod";
import { optionalText } from "./common";

export const assignSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("manual"), submissionId: z.string(), judgeIds: z.array(z.string()).max(50) }),
  z.object({ mode: z.literal("auto"), judgesPerProject: z.coerce.number().int().min(1).max(10) }),
]);

export const evaluationSchema = z.object({
  scores: z.record(z.string(), z.coerce.number().min(0)),
  comments: optionalText(4000),
  submit: z.boolean().default(false),
});

export const publishSchema = z.object({
  publish: z.boolean(),
  finalistCount: z.coerce.number().int().min(0).max(100).default(0),
  awards: z
    .array(z.object({ submissionId: z.string(), award: z.string().trim().min(1).max(60) }))
    .max(50)
    .default([]),
});

export const fairScoringSchema = z.object({ on: z.boolean() });
