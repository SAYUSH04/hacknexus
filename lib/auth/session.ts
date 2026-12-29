import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import { forbidden, unauthorized } from "@/lib/errors";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Signed in with a temporary password that must be replaced before anything else. */
  mustChangePassword?: boolean;
  /** Nexi's first-time tour has been shown to this account. */
  tourSeen?: boolean;
};

/**
 * Data Access Layer entry point. The JWT only says who signed in; the
 * database is the source of truth for role and account status, so a role
 * change or deactivation takes effect on the very next request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true, isActive: true, passwordChangedAt: true, mustChangePassword: true, tourSeenAt: true },
  });
  if (!user || !user.isActive) return null;
  // A password change signs out every session that was started before it.
  if ((user.passwordChangedAt?.getTime() ?? 0) > (session.user.pv ?? 0)) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, mustChangePassword: user.mustChangePassword, tourSeen: !!user.tourSeenAt };
});

/** For pages: redirect to login when signed out, clearing a session that is no longer accepted. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/session-ended");
  if (user.mustChangePassword) redirect("/set-password");
  return user;
}

/** For pages: redirect to the dashboard when the role isn't allowed. */
export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/dashboard?denied=1");
  return user;
}

/** For route handlers: throw a 401 instead of redirecting. */
export async function apiUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw unauthorized();
  if (user.mustChangePassword) throw forbidden("Choose a new password before you continue.");
  return user;
}

/** Only for the password-change endpoint: works while a temporary password is still in use. */
export async function apiUserAllowingTempPassword(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw unauthorized();
  return user;
}

export async function apiRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await apiUser();
  if (!roles.includes(user.role)) throw forbidden();
  return user;
}

export const isAdmin = (u: { role: Role }) => u.role === "ADMIN";
