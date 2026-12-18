import { z } from "zod";

/** Optional http(s) URL. Empty strings become null so forms can clear a field. */
export const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .refine((v) => v == null || /^https?:\/\/[^\s]+$/i.test(v), "Must be a valid http(s) URL.");

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const isoDate = z.coerce.date({ error: "Enter a valid date." });

export const id = z.string().min(1).max(40);
