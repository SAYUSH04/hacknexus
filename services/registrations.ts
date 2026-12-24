import type { Hackathon, Prisma, RegistrationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { checkInCode } from "@/lib/codes";
import { isRegistrationOpen } from "@/lib/phase";
import type { CurrentUser } from "@/lib/auth/session";
import { checkSignUp } from "@/lib/registration-questions";
import { eventLock, locked } from "@/lib/tx";
import { notify } from "./notifications";
import { createTeamTx } from "./teams";

/** Seats count against the limit while a registration is pending or approved. */
const HOLDS_SEAT: RegistrationStatus[] = ["PENDING", "APPROVED"];

export type SignUpInput = {
  motivation?: string | null;
  experience?: string;
  phone?: string | null;
  /** Answers to the event's own questions, by question id. */
  answers?: Record<string, string>;
};

export async function registerForHackathon(user: CurrentUser, hackathonId: string, input: SignUpInput & { teamName?: string | null }) {
  return locked(eventLock(hackathonId), async (tx) => {
    const h = await tx.hackathon.findUnique({ where: { id: hackathonId } });
    const registration = await registerTx(tx, user, h, input);
    // Team registration: create the team in the same step (not for the waitlist).
    if (h && input.teamName && registration.status !== "WAITLISTED") {
      await createTeamTx(tx, user, h, { name: input.teamName });
    }
    await confirmRegistration(tx, user, h!, registration.status);
    return registration;
  });
}

/**
 * Registers someone for an event. Call it while holding the event's lock, and
 * confirmRegistration once nothing else can fail: emails can't be taken back.
 */
export async function registerTx(tx: Prisma.TransactionClient, user: CurrentUser, h: Omit<Hackathon, "displayKey" | "screenState"> | null, input: SignUpInput) {
  if (user.role !== "PARTICIPANT") {
    throw forbidden("Only participant accounts can register. Staff join events through an admin.");
  }
  if (!h || h.status !== "PUBLISHED") throw notFound("This hackathon isn't open.");
  if (!isRegistrationOpen(h)) throw badRequest("Registration is not open for this hackathon.");

  const hackathonId = h.id;
  const existing = await tx.registration.findUnique({
    where: { hackathonId_userId: { hackathonId, userId: user.id } },
  });
  if (existing && existing.status !== "CANCELLED") {
    throw conflict("You're already registered for this hackathon.");
  }

  const answers = checkSignUp(h, input);
  const seatsTaken = h.maxParticipants
    ? await tx.registration.count({ where: { hackathonId, status: { in: HOLDS_SEAT } } })
    : 0;
  const full = h.maxParticipants != null && seatsTaken >= h.maxParticipants;
  const status: RegistrationStatus = full ? "WAITLISTED" : h.requireApproval ? "PENDING" : "APPROVED";

  const data = {
    status,
    motivation: input.motivation ?? null,
    experience: input.experience ?? null,
    ...answers,
    decidedAt: status === "APPROVED" ? new Date() : null,
    decidedById: null,
    decisionNote: null,
  };
  return existing
    ? await tx.registration.update({ where: { id: existing.id }, data })
    : await tx.registration.create({ data: { ...data, hackathonId, userId: user.id, checkInCode: checkInCode() } });
}

export async function confirmRegistration(tx: Prisma.TransactionClient, user: CurrentUser, h: { title: string; slug: string }, status: RegistrationStatus) {
  const messages: Record<string, string> = {
    APPROVED: "You're in! Your registration is confirmed.",
    PENDING: "Thanks for registering. An organiser will review it shortly.",
    WAITLISTED: "The event is full, so you're on the waitlist. We'll let you know if a spot opens.",
  };
  await notify(
    user.id,
    { type: "REGISTRATION", title: `${h.title}: ${status.toLowerCase()}`, body: messages[status], link: `/hackathons/${h.slug}`, email: true },
    tx,
  );
}

export async function cancelRegistration(user: CurrentUser, hackathonId: string) {
  const reg = await prisma.registration.findUnique({
    where: { hackathonId_userId: { hackathonId, userId: user.id } },
    include: { hackathon: true },
  });
  if (!reg || reg.status === "CANCELLED") throw notFound("You aren't registered for this hackathon.");
  if (new Date() > reg.hackathon.endsAt) throw badRequest("This hackathon has already ended.");

  await locked(eventLock(hackathonId), async (tx) => {
    // Cancelling would take the only login off the team, or delete the team with its project.
    if (await tx.team.count({ where: { hackathonId, leaderId: user.id, oneLogin: true } })) {
      throw badRequest("This login runs your whole team, so it can't cancel. Ask an organiser if your team can't come.");
    }
    const done = await tx.registration.updateMany({ where: { id: reg.id, status: { not: "CANCELLED" } }, data: { status: "CANCELLED" } });
    if (!done.count) return;
    await leaveAllTeamsTx(tx, user.id, hackathonId);
    await promoteFromWaitlist(tx, hackathonId);
  });
}

/** Removes a user from their teams in an event, handing leadership on or deleting empty teams. */
export async function leaveAllTeamsTx(tx: Prisma.TransactionClient, userId: string, hackathonId: string) {
  const memberships = await tx.teamMember.findMany({
    where: { userId, hackathonId },
    include: { team: { include: { members: { orderBy: { joinedAt: "asc" } }, submission: true } } },
  });
  for (const m of memberships) {
    const others = m.team.members.filter((x) => x.userId !== userId);
    if (others.length === 0) {
      await tx.team.delete({ where: { id: m.teamId } });
      continue;
    }
    await tx.teamMember.delete({ where: { id: m.id } });
    if (m.team.leaderId === userId) {
      const next = others[0]!;
      await tx.team.update({ where: { id: m.teamId }, data: { leaderId: next.userId } });
      await tx.teamMember.update({ where: { id: next.id }, data: { role: "LEADER" } });
      await notify(next.userId, { type: "TEAM", title: `You now lead ${m.team.name}`, link: `/teams/${m.teamId}` }, tx);
    }
  }
}

/** Moves the earliest waitlisted people into free seats. */
export async function promoteFromWaitlist(tx: Prisma.TransactionClient, hackathonId: string) {
  const h = await tx.hackathon.findUnique({ where: { id: hackathonId } });
  if (!h) return;
  const taken = await tx.registration.count({ where: { hackathonId, status: { in: HOLDS_SEAT } } });
  const free = h.maxParticipants == null ? Infinity : h.maxParticipants - taken;
  if (free <= 0) return;
  const waiting = await tx.registration.findMany({
    where: { hackathonId, status: "WAITLISTED" },
    orderBy: { createdAt: "asc" },
    take: free === Infinity ? undefined : free,
  });
  for (const r of waiting) {
    const status = h.requireApproval ? "PENDING" : "APPROVED";
    await tx.registration.update({
      where: { id: r.id },
      data: { status, decidedAt: status === "APPROVED" ? new Date() : null },
    });
    await notify(
      r.userId,
      {
        type: "REGISTRATION",
        title: `A spot opened at ${h.title}`,
        email: true,
        body: status === "APPROVED" ? "You've been moved off the waitlist and you're in." : "You're off the waitlist and awaiting approval.",
        link: `/hackathons/${h.slug}`,
      },
      tx,
    );
  }
}

export async function decideRegistrations(
  actor: CurrentUser,
  hackathonId: string,
  ids: string[],
  status: "APPROVED" | "REJECTED" | "WAITLISTED" | "PENDING",
  note?: string | null,
) {
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId } });
  if (!h) throw notFound("Hackathon not found.");

  const updated = await locked(eventLock(hackathonId), async (tx) => {
    const regs = await tx.registration.findMany({ where: { id: { in: ids }, hackathonId } });
    if (status === "APPROVED" && h.maxParticipants != null) {
      const approved = await tx.registration.count({ where: { hackathonId, status: "APPROVED" } });
      const adding = regs.filter((r) => r.status !== "APPROVED").length;
      if (approved + adding > h.maxParticipants) {
        throw badRequest(`Approving these would exceed the limit of ${h.maxParticipants} participants.`);
      }
    }
    for (const r of regs) {
      await tx.registration.update({
        where: { id: r.id },
        data: { status, decidedById: actor.id, decidedAt: new Date(), decisionNote: note ?? null },
      });
      if (status === "REJECTED") await leaveAllTeamsTx(tx, r.userId, hackathonId);
    }
    const titles: Record<string, string> = {
      APPROVED: `You're approved for ${h.title}`,
      REJECTED: `Update on your ${h.title} registration`,
      WAITLISTED: `You're on the waitlist for ${h.title}`,
      PENDING: `Your ${h.title} registration is under review`,
    };
    await notify(
      regs.map((r) => r.userId),
      {
        type: "REGISTRATION",
        title: titles[status]!,
        email: true,
        body: note ?? (status === "APPROVED" ? "Next step: form or join a team." : undefined),
        link: `/hackathons/${h.slug}`,
      },
      tx,
    );
    if (status === "REJECTED") await promoteFromWaitlist(tx, hackathonId);
    return regs.length;
  });
  await audit(actor.id, `registration.${status.toLowerCase()}`, "Hackathon", hackathonId, { ids, note });
  return updated;
}

export async function listRegistrations(
  hackathonId: string,
  filters: { status?: RegistrationStatus; q?: string } = {},
) {
  return prisma.registration.findMany({
    where: {
      hackathonId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.q
        ? {
            user: {
              OR: [
                { name: { contains: filters.q, mode: "insensitive" } },
                { email: { contains: filters.q, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    },
    orderBy: { createdAt: "asc" },
    // Admin pages and exports only.
    omit: { phone: false, formAnswers: false },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          organization: true,
          skills: true,
          teamMemberships: { where: { hackathonId }, select: { team: { select: { name: true } } } },
        },
      },
    },
  });
}

export async function getMyRegistration(userId: string, hackathonId: string) {
  return prisma.registration.findUnique({ where: { hackathonId_userId: { hackathonId, userId } } });
}

/** The phone number someone gave last time, to save them typing it again. */
export async function lastPhone(userId: string) {
  const last = await prisma.registration.findFirst({ where: { userId, phone: { not: null } }, orderBy: { createdAt: "desc" }, select: { phone: true } });
  return last?.phone ?? null;
}
