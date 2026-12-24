import { createHash } from "crypto";
import bcrypt from "bcryptjs";
import type { RegistrationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { checkInCode, tempPassword } from "@/lib/codes";
import type { CurrentUser } from "@/lib/auth/session";
import { eventLock, locked } from "@/lib/tx";
import { notify } from "./notifications";
import { recordAttendance } from "./attendance";
import { isGeneratedLogin } from "./staff-accounts";

const HOLDS_SEAT: RegistrationStatus[] = ["PENDING", "APPROVED"];

/** "priya.nair@gmail.com" → "pri…@gmail.com": enough to tell two people with the same name apart. */
function maskEmail(email: string) {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, Math.min(3, Math.floor(name.length / 2)))}…@${domain}`;
}

/**
 * Help-desk search by name, email or team, for people who can't show their QR
 * pass. Volunteers can search by email but only admins see addresses in full.
 */
export async function searchAttendees(viewer: CurrentUser, hackathonId: string, rawQ: string) {
  const q = rawQ.trim().slice(0, 80);
  if (q.length < 2) return [];
  const regs = await prisma.registration.findMany({
    where: {
      hackathonId,
      status: { not: "CANCELLED" },
      user: {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { teamMemberships: { some: { hackathonId, team: { name: { contains: q, mode: "insensitive" } } } } },
        ],
      },
    },
    take: 15,
    orderBy: { user: { name: "asc" } },
    select: {
      id: true,
      status: true,
      user: { select: { name: true, email: true, organization: true, teamMemberships: { where: { hackathonId }, select: { team: { select: { name: true } } } } } },
      attendance: { orderBy: { createdAt: "desc" }, take: 1, select: { type: true, createdAt: true } },
    },
  });
  return regs.map((r) => ({
    registrationId: r.id,
    status: r.status,
    name: r.user.name,
    email: viewer.role === "ADMIN" || isGeneratedLogin(r.user.email) ? r.user.email : maskEmail(r.user.email),
    organization: r.user.organization,
    team: r.user.teamMemberships[0]?.team.name ?? null,
    isInside: r.attendance[0]?.type === "CHECK_IN",
    lastSeenAt: r.attendance[0]?.createdAt ?? null,
  }));
}

/** Manual check-in/out from a search result. Same rules as scanning a QR pass. */
export async function deskCheckIn(actor: CurrentUser, hackathonId: string, registrationId: string, type?: "CHECK_IN" | "CHECK_OUT", scannedAt?: Date) {
  const reg = await prisma.registration.findFirst({ where: { id: registrationId, hackathonId }, select: { checkInCode: true } });
  if (!reg) throw notFound("Registration not found.");
  return recordAttendance(actor, hackathonId, reg.checkInCode, type, scannedAt ? "At the desk, offline" : "Checked in at the desk", scannedAt);
}

/** How a pass appears in the saved list: enough to recognise a scanned one, not to make one. */
const passKey = (code: string) => createHash("sha256").update(code).digest("hex").slice(0, 24);

/**
 * The list a desk keeps on the phone so names, search and check-in still work
 * when the Wi-Fi drops. Names, teams and in or out only: no emails or passes.
 */
export async function deskRoster(hackathonId: string) {
  const regs = await prisma.registration.findMany({
    where: { hackathonId, status: { not: "CANCELLED" } },
    orderBy: { user: { name: "asc" } },
    select: {
      id: true, status: true, checkInCode: true,
      user: { select: { name: true, teamMemberships: { where: { hackathonId }, select: { team: { select: { name: true } } } } } },
      attendance: { orderBy: { createdAt: "desc" }, take: 1, select: { type: true } },
    },
  });
  return regs.map((r) => ({
    registrationId: r.id,
    key: passKey(r.checkInCode),
    status: r.status,
    name: r.user.name,
    team: r.user.teamMemberships[0]?.team.name ?? null,
    isInside: r.attendance[0]?.type === "CHECK_IN",
  }));
}

/**
 * On-the-spot registration at the venue. Creates a participant account if
 * needed (with a temporary password to hand over), approves the registration
 * and, by default, checks them in. Respects the event's seat limit.
 */
export async function walkInRegister(
  actor: CurrentUser,
  hackathonId: string,
  input: { name: string; email: string; organization?: string | null; checkIn: boolean },
) {
  const temp = tempPassword();
  const hash = await bcrypt.hash(temp, 10);

  const result = await locked(eventLock(hackathonId), async (tx) => {
    const h = await tx.hackathon.findUnique({ where: { id: hackathonId } });
    if (!h || h.status !== "PUBLISHED") throw notFound("This hackathon isn't open.");

    let user = await tx.user.findUnique({ where: { email: input.email }, select: { id: true, name: true, role: true, isActive: true } });
    let createdAccount = false;
    if (user) {
      if (user.role !== "PARTICIPANT") throw badRequest("That email belongs to a staff account, not a participant.");
      if (!user.isActive) throw badRequest("That account is deactivated. Ask an organiser.");
    } else {
      user = await tx.user.create({
        data: { name: input.name, email: input.email, organization: input.organization ?? null, password: hash, role: "PARTICIPANT", mustChangePassword: true },
        select: { id: true, name: true, role: true, isActive: true },
      });
      createdAccount = true;
    }

    const existing = await tx.registration.findUnique({ where: { hackathonId_userId: { hackathonId, userId: user.id } } });
    if (existing?.status === "APPROVED") throw conflict(`${user.name} is already registered. Search for them to check in.`);
    if (existing?.status === "REJECTED") throw badRequest(`${user.name}'s registration was rejected. Only an organiser can change that.`);

    if (h.maxParticipants != null) {
      const taken = await tx.registration.count({ where: { hackathonId, status: { in: HOLDS_SEAT }, NOT: existing ? { id: existing.id } : undefined } });
      if (taken >= h.maxParticipants) throw badRequest(`The event is full (${h.maxParticipants} seats). Ask an organiser before admitting more people.`);
    }

    const data = { status: "APPROVED" as const, decidedById: actor.id, decidedAt: new Date(), decisionNote: "Walk-in registration at the desk" };
    const reg = existing
      ? await tx.registration.update({ where: { id: existing.id }, data })
      : await tx.registration.create({ data: { ...data, hackathonId, userId: user.id, checkInCode: checkInCode() } });

    await notify(user.id, { type: "REGISTRATION", title: `You're registered for ${h.title}`, body: "Registered at the venue desk. Your QR pass is on the event page.", link: `/hackathons/${h.slug}` }, tx);
    return { reg, user, createdAccount, wasExisting: !!existing };
  });

  await audit(actor.id, "registration.walk_in", "Registration", result.reg.id, { createdAccount: result.createdAccount });
  const checkedIn = input.checkIn ? await recordAttendance(actor, hackathonId, result.reg.checkInCode, "CHECK_IN", "Walk-in") : null;

  return {
    registrationId: result.reg.id,
    name: result.user.name,
    email: input.email,
    checkedIn: !!checkedIn,
    /** Only when a new account was made: hand this to the participant once. */
    tempPassword: result.createdAccount ? temp : null,
  };
}
