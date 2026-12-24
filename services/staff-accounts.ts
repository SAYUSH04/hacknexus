import bcrypt from "bcryptjs";
import type { Role, StaffRole } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { DUTY_LABEL, type Duty } from "@/lib/duties";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { randomCode, tempPassword } from "@/lib/codes";
import type { CurrentUser } from "@/lib/auth/session";
import type { bulkStaffAccountsSchema } from "@/lib/validations/staff";
import { notify } from "./notifications";

/**
 * Generated logins use this reserved domain. ".local" never routes on the
 * internet, so no email can leak to a stranger, and the notification mailer
 * skips these addresses.
 */
export const GENERATED_LOGIN_DOMAIN = "hnx.local";
export const isGeneratedLogin = (email: string) => email.toLowerCase().endsWith(`@${GENERATED_LOGIN_DOMAIN}`);

// Generated passwords carry ~69 bits of entropy, so 10 rounds is plenty and
// keeps a batch of 100 accounts within a few seconds.
const TEMP_BCRYPT_ROUNDS = 10;
const STAFF_ROLES: StaffRole[] = ["JUDGE", "VOLUNTEER", "MENTOR"];
const LABEL: Record<StaffRole, string> = { JUDGE: "Judge", VOLUNTEER: "Volunteer", MENTOR: "Mentor" };

export type IssuedCredential = { id: string; name: string; email: string; password: string; role: StaffRole; duty?: string };

/**
 * Creates judge / volunteer / mentor accounts in one go and, optionally, adds
 * them to a hackathon's staff. Returns the plain passwords exactly once; only
 * bcrypt hashes are stored.
 */
export async function createStaffAccounts(actor: CurrentUser, input: z.infer<typeof bulkStaffAccountsSchema>) {
  const hackathon = input.hackathonId
    ? await prisma.hackathon.findUnique({ where: { id: input.hackathonId }, select: { id: true, title: true, slug: true } })
    : null;
  if (input.hackathonId && !hackathon) throw notFound("Hackathon not found.");

  const prefix = input.role.toLowerCase();
  const dutyOf = (own?: Duty | null) => (input.role === "VOLUNTEER" ? (own ?? input.duty ?? null) : null);
  const planned: { name: string; email: string | null; duty: Duty | null }[] = input.people?.length
    ? input.people.map((p) => ({ name: p.name, email: p.email || null, duty: dutyOf(p.duty) }))
    : await (async () => {
        const existing = await prisma.user.count({ where: { role: input.role, email: { endsWith: `@${GENERATED_LOGIN_DOMAIN}` } } });
        return Array.from({ length: input.count ?? 0 }, (_, i) => ({ name: `${LABEL[input.role]} ${String(existing + i + 1).padStart(2, "0")}`, email: null, duty: dutyOf() }));
      })();

  // Typed emails must be new and not repeated in the list.
  const typed = planned.map((p) => p.email).filter((e): e is string => !!e);
  const dupes = typed.filter((e, i) => typed.indexOf(e) !== i);
  if (dupes.length) throw badRequest(`This email appears twice in the list: ${dupes[0]}`);
  if (typed.length) {
    const taken = await prisma.user.findMany({ where: { email: { in: typed } }, select: { email: true } });
    if (taken.length) {
      throw conflict(`Already registered: ${taken.map((t) => t.email).join(", ")}. Add existing people from the event's People tab instead.`);
    }
  }

  // Fill in generated logins, avoiding any that already exist.
  const used = new Set(typed);
  for (const p of planned) {
    while (!p.email) {
      const candidate = `${prefix}-${randomCode(5).toLowerCase()}@${GENERATED_LOGIN_DOMAIN}`;
      if (used.has(candidate)) continue;
      if (await prisma.user.findUnique({ where: { email: candidate }, select: { id: true } })) continue;
      used.add(candidate);
      p.email = candidate;
    }
  }

  const issued = await Promise.all(
    planned.map(async (p) => {
      const password = tempPassword();
      return { name: p.name, email: p.email!, duty: p.duty, password, hash: await bcrypt.hash(password, TEMP_BCRYPT_ROUNDS) };
    }),
  );

  const created = await prisma.$transaction(async (tx) => {
    const users = await tx.user.createManyAndReturn({
      data: issued.map((i) => ({ name: i.name, email: i.email, password: i.hash, role: input.role as Role, mustChangePassword: true })),
      select: { id: true, email: true },
    });
    if (hackathon) {
      const dutyByEmail = new Map(issued.map((i) => [i.email, i.duty]));
      await tx.eventStaff.createMany({
        data: users.map((u) => ({ hackathonId: hackathon.id, userId: u.id, role: input.role, responsibilities: input.responsibilities ?? null, duty: dutyByEmail.get(u.email) ?? null })),
        skipDuplicates: true,
      });
    }
    return users;
  });
  const idByEmail = new Map(created.map((u) => [u.email, u.id]));

  if (hackathon) {
    await notify([...idByEmail.values()], {
      type: input.role === "JUDGE" ? "JUDGING" : input.role === "MENTOR" ? "MENTORING" : "VOLUNTEER",
      title: `You're a ${prefix} for ${hackathon.title}`,
      body: input.role === "JUDGE" ? `Open the judging page and enter the hackathon ID ${hackathon.slug} to start.` : input.responsibilities ?? undefined,
      link: input.role === "JUDGE" ? `/judge/h/${hackathon.slug}` : input.role === "MENTOR" ? `/mentor/${hackathon.id}` : `/volunteer/${hackathon.id}`,
    });
  }
  await audit(actor.id, "staff_accounts.create", "User", null, {
    role: input.role,
    count: created.length,
    hackathonId: hackathon?.id ?? null,
    emails: created.map((u) => u.email),
  });

  const credentials: IssuedCredential[] = issued.map((i) => ({ id: idByEmail.get(i.email)!, name: i.name, email: i.email, password: i.password, role: input.role, ...(i.duty ? { duty: DUTY_LABEL[i.duty] } : {}) }));
  return { credentials, hackathon };
}

/** Issues a new temporary password for a judge, volunteer or mentor and signs them out everywhere. */
export async function resetStaffPassword(actor: CurrentUser, userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, role: true } });
  if (!user) throw notFound("User not found.");
  if (!STAFF_ROLES.includes(user.role as StaffRole)) {
    throw forbidden("Temporary passwords are only for judge, volunteer and mentor accounts. Use a reset link for everyone else.");
  }
  const password = tempPassword();
  await prisma.user.update({
    where: { id: userId },
    data: { password: await bcrypt.hash(password, TEMP_BCRYPT_ROUNDS), passwordChangedAt: new Date(), mustChangePassword: true },
  });
  await audit(actor.id, "staff_accounts.reset_password", "User", userId);
  return { id: user.id, name: user.name, email: user.email, password, role: user.role as StaffRole };
}

export async function listStaffAccounts(params: { role?: StaffRole; q?: string; take?: number; skip?: number }) {
  const where = {
    role: params.role ? params.role : { in: STAFF_ROLES as Role[] },
    ...(params.q
      ? { OR: [{ name: { contains: params.q, mode: "insensitive" as const } }, { email: { contains: params.q, mode: "insensitive" as const } }] }
      : {}),
  };
  const [users, total, counts] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ role: "asc" }, { name: "asc" }],
      take: params.take ?? 50,
      skip: params.skip ?? 0,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        staffAssignments: { select: { id: true, role: true, hackathon: { select: { id: true, title: true, slug: true } } } },
        _count: { select: { evaluations: { where: { status: "SUBMITTED" } }, attendanceRecorded: true } },
      },
    }),
    prisma.user.count({ where }),
    prisma.user.groupBy({ by: ["role"], where: { role: { in: STAFF_ROLES as Role[] } }, _count: true }),
  ]);
  const byRole = Object.fromEntries(counts.map((c) => [c.role, c._count])) as Partial<Record<StaffRole, number>>;
  return { users, total, byRole };
}
