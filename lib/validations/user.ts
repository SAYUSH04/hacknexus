import { z } from "zod";
import { optionalText, optionalUrl } from "./common";

export const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  bio: optionalText(500),
  organization: optionalText(100),
  skills: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  githubUrl: optionalUrl,
  linkedinUrl: optionalUrl,
  interests: z.array(z.string().trim().min(1).max(30)).max(15).default([]),
  experienceLevel: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]).nullable().optional(),
  preferredRole: optionalText(40),
  lookingForTeam: z.boolean().default(true),
  shareWithSponsors: z.boolean().default(false),
});

export const adminUserUpdateSchema = z.object({
  role: z.enum(["PARTICIPANT", "VOLUNTEER", "JUDGE", "MENTOR", "SPONSOR", "ADMIN"]).optional(),
  isActive: z.boolean().optional(),
});
