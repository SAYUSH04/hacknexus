import { z } from "zod";

// Passwords every guessing tool tries first, plus the demo password printed in this public repo.
const COMMON_PASSWORDS = new Set([
  "password1", "password12", "password123", "password1234", "passw0rd", "passw0rd1", "p@ssw0rd", "p@ssword1", "qwerty123", "qwerty12",
  "qwertyuiop1", "abc12345", "abcd1234", "abc123456", "a1234567", "a12345678", "1q2w3e4r", "1q2w3e4r5t", "1qaz2wsx", "q1w2e3r4", "zaq12wsx",
  "iloveyou1", "iloveyou2", "welcome1", "welcome123", "admin123", "admin1234", "admin12345", "letmein1", "letmein123", "monkey123", "dragon123",
  "football1", "baseball1", "sunshine1", "princess1", "superman1", "india123", "india1234", "krishna123", "hackathon1", "hackathon123",
  "hacknexus1", "hacknexus123", "hacknexus2026", "hackathon2026", "changeme1", "changeme123", "secret123", "test1234", "user1234",
]);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(72, "Password must be at most 72 characters.")
  .regex(/[a-zA-Z]/, "Password must contain a letter.")
  .regex(/[0-9]/, "Password must contain a number.")
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), "That password is too easy to guess. Choose a different one.");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."));

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required.").max(72),
  /** Second step: a code from the authenticator app or a recovery code. */
  code: z.string().trim().max(20).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: passwordSchema,
    /** Asked at the first sign-in of a team lead whose login was made without a name. */
    name: registerSchema.shape.name.optional(),
  })
  .refine((d) => d.currentPassword !== d.newPassword, {
    message: "New password must be different from the current one.",
    path: ["newPassword"],
  });

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password: passwordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
