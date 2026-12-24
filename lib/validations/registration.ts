import { z } from "zod";
import { optionalText } from "./common";

const phone = optionalText(25).refine(
  (v) => v == null || (/^\+?[\d\s().-]+$/.test(v) && /^\d{7,15}$/.test(v.replace(/\D/g, ""))),
  "Enter a valid phone number, like +91 98765 43210.",
);

/** What the event's sign-up form asks. Checked against the event in lib/registration-questions.ts. */
export const signUpAnswers = {
  motivation: optionalText(1000),
  experience: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]).optional(),
  phone,
  answers: z.record(z.string().max(20), z.string().max(500)).optional(),
};

export const registrationSchema = z.object({
  ...signUpAnswers,
  // Team registration: create a team in the same step.
  teamName: optionalText(50),
});

/** Joining through a team's link. The sign-up answers are only used by someone not registered yet. */
export const joinTeamSchema = z.object({ code: z.string().trim().min(8).max(40), ...signUpAnswers });

export const decisionSchema = z.object({
  ids: z.array(z.string()).min(1).max(500),
  status: z.enum(["APPROVED", "REJECTED", "WAITLISTED", "PENDING"]),
  note: optionalText(300),
});
