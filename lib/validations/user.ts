import { z } from "zod";
import { optionalText, optionalUrl } from "./common";

export const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  bio: optionalText(500),
  organization: optionalText(100),
  skills: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  githubUrl: optionalUrl,
  linkedinUrl: optionalUrl,
});

export const adminUserUpdateSchema = z.object({
  role: z.enum(["PARTICIPANT", "VOLUNTEER", "JUDGE", "ADMIN"]).optional(),
  isActive: z.boolean().optional(),
});
