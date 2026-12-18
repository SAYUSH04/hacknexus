import { z } from "zod";
import { optionalText } from "./common";

export const registrationSchema = z.object({
  motivation: optionalText(1000),
  experience: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]).optional(),
  // Team registration: create a team in the same step.
  teamName: optionalText(50),
});

export const decisionSchema = z.object({
  ids: z.array(z.string()).min(1).max(500),
  status: z.enum(["APPROVED", "REJECTED", "WAITLISTED", "PENDING"]),
  note: optionalText(300),
});
