import { z } from "zod";
import { optionalText, optionalUrl } from "./common";

const urlList = z
  .array(z.string().trim().regex(/^https?:\/\/\S+$/i, "Each link must be a valid http(s) URL.").max(500))
  .max(10)
  .default([]);

export const submissionSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(100),
  tagline: optionalText(160),
  description: z.string().trim().min(1, "Add a short description.").max(10_000),
  problem: optionalText(4000),
  solution: optionalText(4000),
  technologies: z.array(z.string().trim().min(1).max(40)).max(25).default([]),
  githubUrl: optionalUrl,
  liveUrl: optionalUrl,
  presentationUrl: optionalUrl,
  videoUrl: optionalUrl,
  screenshots: urlList,
  documents: urlList,
  trackId: z.string().nullable().optional(),
  problemStatementId: z.string().nullable().optional(),
  submit: z.boolean().default(false),
  /** The version the page was opened with (0: none yet). Left out to save over whatever is there. */
  baseVersion: z.number().int().min(0).optional(),
});

export type SubmissionInput = z.infer<typeof submissionSchema>;
