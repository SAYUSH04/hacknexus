import { z } from "zod";
import { DECK_MAX_BYTES } from "@/lib/deck";

export const deckStartSchema = z.object({
  filename: z.string().trim().min(1).max(255).regex(/\.(pptx?|pdf)$/i, "Upload a PowerPoint file (.pptx or .ppt) or a PDF."),
  size: z
    .number()
    .int()
    .min(1, "The file is empty.")
    .max(DECK_MAX_BYTES, `Your PPT can be up to ${DECK_MAX_BYTES / 1024 / 1024} MB. In PowerPoint, use Compress Pictures or take out videos, then try again.`),
  uploadKey: z.string().min(1).max(400),
});

export type DeckStartInput = z.infer<typeof deckStartSchema>;
