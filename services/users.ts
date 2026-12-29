import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { assertNotLeaked } from "@/lib/leaked-passwords";
import { locked } from "@/lib/tx";
import { hashToken, newToken } from "@/lib/codes";
import type { RegisterInput } from "@/lib/validations/auth";
import type { z } from "zod";
import type { profileSchema, adminUserUpdateSchema } from "@/lib/validations/user";
import { hasStandInName } from "./team-logins";
import { notify } from "./notifications";

const BCRYPT_ROUNDS = 12;

/** Fields that are safe to send to a browser. Never includes the password hash. */
export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  bio: true,
  organization: true,
  skills: true,
  githubUrl: true,
  linkedinUrl: true,
  interests: true,
  experienceLevel: true,
  preferredRole: true,
  lookingForTeam: true,
  shareWithSponsors: true,
  createdAt: true,
} as const;

export async function registerUser(input: RegisterInput) {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw conflict("An account with this email already exists.");
  await assertNotLeaked(input.password);

  const password = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  // Everyone signs up as a participant. Roles are granted by an admin on the
  // server (or with `npm run make-admin`), never by the sign-up request.
  const user = await prisma.user.create({
    data: { name: input.name, email: input.email, password, role: "PARTICIPANT" },
    select: { id: true, name: true, email: true, role: true },
  });
  await notify(user.id, {
    type: "SYSTEM",
    title: "Welcome to HackNexus",
    body: "Complete your profile so teammates know what you're good at.",
    link: "/profile",
  });
  return user;
}

export async function updateProfile(userId: string, input: z.infer<typeof profileSchema>) {
  const skills = [...new Set(input.skills.map((s) => s.trim()).filter(Boolean))];
  const interests = [...new Set(input.interests.map((s) => s.trim()).filter(Boolean))];
  return prisma.user.update({ where: { id: userId }, data: { ...input, skills, interests }, select: publicUserSelect });
}

export async function changePassword(userId: string, current: string, next: string, name?: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, password: true, mustChangePassword: true } });
  if (!user) throw notFound();
  if (!(await bcrypt.compare(current, user.password))) throw badRequest("Current password is incorrect.");
  const nameNeeded = user.mustChangePassword && (await hasStandInName(user));
  if (nameNeeded && !name) throw badRequest("Enter your full name.");
  await assertNotLeaked(next);
  await prisma.user.update({
    where: { id: userId },
    data: { password: await bcrypt.hash(next, BCRYPT_ROUNDS), passwordChangedAt: new Date(), mustChangePassword: false, ...(nameNeeded ? { name } : {}) },
  });
  await tellPasswordChanged(userId);
}

/** So a change the owner didn't make doesn't go unnoticed. Emailed too, when email is set up. */
const tellPasswordChanged = (userId: string) =>
  notify(userId, {
    type: "SYSTEM",
    title: "Your password was changed",
    body: "Every device was signed out. If this wasn't you, reset your password and tell an organiser.",
    link: "/profile",
    email: true,
  });

/**
 * Creates a one-time reset link valid for 30 minutes. Only a hash is stored.
 * Returns the raw token so the caller can deliver it (email, or the admin UI).
 */
export async function createPasswordReset(userId: string) {
  const token = newToken();
  await prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
  await prisma.passwordResetToken.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
  });
  return token;
}

export async function resetPassword(token: string, password: string) {
  const invalid = () => badRequest("This reset link is invalid or has expired. Request a new one.");
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw invalid();
  }
  await assertNotLeaked(password);
  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    // Conditional, so the same link used twice at once only works once.
    const claimed = await tx.passwordResetToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!claimed.count) throw invalid();
    await tx.user.update({ where: { id: record.userId }, data: { password: hash, passwordChangedAt: new Date(), mustChangePassword: false } });
  });
  await tellPasswordChanged(record.userId);
}

export async function listUsers(params: { q?: string; role?: Role; take?: number; skip?: number }) {
  const where = {
    ...(params.role ? { role: params.role } : {}),
    ...(params.q
      ? {
          OR: [
            { name: { contains: params.q, mode: "insensitive" as const } },
            { email: { contains: params.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: { ...publicUserSelect, totpEnabledAt: true, _count: { select: { registrations: true } } },
      orderBy: { createdAt: "desc" },
      take: params.take ?? 50,
      skip: params.skip ?? 0,
    }),
    prisma.user.count({ where }),
  ]);
  return { users, total };
}

export async function adminUpdateUser(
  actorId: string,
  userId: string,
  input: z.infer<typeof adminUserUpdateSchema>,
) {
  if (actorId === userId && (input.role && input.role !== "ADMIN")) {
    throw forbidden("You can't remove your own admin role.");
  }
  if (actorId === userId && input.isActive === false) throw forbidden("You can't deactivate your own account.");

  // One at a time, so two admins can't demote each other and leave none.
  const { before, user } = await locked("user-roles", async (tx) => {
    const before = await tx.user.findUnique({ where: { id: userId }, select: { role: true, isActive: true } });
    if (!before) throw notFound("User not found.");
    if (before.role === "ADMIN" && (input.role && input.role !== "ADMIN" || input.isActive === false)) {
      const admins = await tx.user.count({ where: { role: "ADMIN", isActive: true } });
      if (admins <= 1) throw badRequest("There must be at least one active admin.");
    }
    return { before, user: await tx.user.update({ where: { id: userId }, data: input, select: publicUserSelect }) };
  });
  await audit(actorId, "user.update", "User", userId, { before, after: input });
  if (input.role && input.role !== before.role) {
    await notify(userId, {
      type: "SYSTEM",
      title: `Your role is now ${input.role.toLowerCase()}`,
      body: "Your dashboard has been updated to match.",
      link: "/dashboard",
    });
  }
  return user;
}

export async function markTourSeen(userId: string) {
  await prisma.user.updateMany({ where: { id: userId, tourSeenAt: null }, data: { tourSeenAt: new Date() } });
}
