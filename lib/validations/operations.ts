import { z } from "zod";
import { optionalText, isoDate } from "./common";

export const announcementSchema = z.object({
  hackathonId: z.string().nullable().optional(),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(5000),
  audience: z.enum(["EVERYONE", "PARTICIPANTS", "JUDGES", "VOLUNTEERS"]).default("EVERYONE"),
  pinned: z.boolean().default(false),
  notify: z.boolean().default(true),
  urgent: z.boolean().default(false),
});

export const taskSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: optionalText(1000),
  assigneeId: z.string().nullable().optional(),
  dueAt: isoDate.nullable().optional(),
});

export const taskUpdateSchema = z.object({
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]).optional(),
  assigneeId: z.string().nullable().optional(),
});

export const helpRequestSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(2000),
  location: optionalText(120),
  kind: z.enum(["TECHNICAL", "GENERAL"]).default("GENERAL"),
});

export const helpUpdateSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]).optional(),
  claim: z.boolean().optional(),
});

export const attendanceSchema = z.object({
  code: z.string().trim().min(6).max(200),
  type: z.enum(["CHECK_IN", "CHECK_OUT"]).optional(),
  note: optionalText(200),
  /** Set when a scan made offline is synced later. */
  scannedAt: z.coerce.date().optional(),
});
