import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import type { mentorRequestSchema, mentorSlotsSchema } from "@/lib/validations/extras";
import { locked } from "@/lib/tx";
import { canActAs } from "./hackathons";
import { notify } from "./notifications";

const MAX_SLOTS_PER_BATCH = 24;
const MAX_UPCOMING_BOOKINGS_PER_TEAM = 2;

async function assertMentor(user: CurrentUser, hackathonId: string) {
  if (!(await canActAs(user, hackathonId, "MENTOR"))) throw forbidden("You're not a mentor for this event.");
}

async function teamOf(user: CurrentUser, teamId: string) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: { hackathon: true, members: { select: { userId: true } } },
  });
  if (!team) throw notFound("Team not found.");
  if (!team.members.some((m) => m.userId === user.id)) throw forbidden("You're not on that team.");
  return team;
}

const notifyTeam = (memberIds: string[], n: Parameters<typeof notify>[1]) => Promise.all(memberIds.map((id) => notify(id, n)));

// ── Roster ────────────────────────────────────────────────────────────

export async function listMentors(hackathonId: string) {
  const staff = await prisma.eventStaff.findMany({
    where: { hackathonId, role: "MENTOR" },
    include: { user: { select: { id: true, name: true, organization: true, bio: true, skills: true, githubUrl: true, linkedinUrl: true } } },
    orderBy: { createdAt: "asc" },
  });
  return staff.map((s) => ({ ...s.user, expertise: s.responsibilities }));
}

// ── Slots ─────────────────────────────────────────────────────────────

/** Splits a block of time into bookable slots. */
export async function createSlots(mentor: CurrentUser, hackathonId: string, input: z.infer<typeof mentorSlotsSchema>) {
  await assertMentor(mentor, hackathonId);
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId } });
  if (!h) throw notFound("Hackathon not found.");
  const day = 24 * 3_600_000;
  if (input.startsAt.getTime() < h.startsAt.getTime() - day || input.endsAt.getTime() > h.endsAt.getTime() + day) {
    throw badRequest("Office hours must be within a day of the event.");
  }
  const step = input.slotMinutes * 60_000;
  const slots: { startsAt: Date; endsAt: Date }[] = [];
  for (let t = input.startsAt.getTime(); t + step <= input.endsAt.getTime(); t += step) {
    slots.push({ startsAt: new Date(t), endsAt: new Date(t + step) });
  }
  if (!slots.length) throw badRequest("That block is shorter than one slot.");
  if (slots.length > MAX_SLOTS_PER_BATCH) throw badRequest(`That makes ${slots.length} slots. Add at most ${MAX_SLOTS_PER_BATCH} at a time.`);

  const clash = await prisma.mentorSession.findFirst({
    where: { mentorId: mentor.id, startsAt: { lt: input.endsAt }, endsAt: { gt: input.startsAt } },
  });
  if (clash) throw conflict("You already have office hours in that time.");

  await prisma.mentorSession.createMany({
    data: slots.map((s) => ({ ...s, hackathonId, mentorId: mentor.id, topic: input.topic ?? null, location: input.location ?? null })),
  });
  await audit(mentor.id, "mentor.slots", "Hackathon", hackathonId, { count: slots.length });
  return { created: slots.length };
}

export async function deleteSlot(mentor: CurrentUser, sessionId: string) {
  const s = await prisma.mentorSession.findUnique({ where: { id: sessionId }, include: { team: { include: { members: true } }, hackathon: true } });
  if (!s) throw notFound("Slot not found.");
  if (s.mentorId !== mentor.id && mentor.role !== "ADMIN") throw forbidden();
  await prisma.mentorSession.delete({ where: { id: sessionId } });
  if (s.team && s.startsAt > new Date()) {
    await notifyTeam(s.team.members.map((m) => m.userId), {
      type: "MENTORING",
      title: "A mentor session was cancelled",
      body: `${mentor.name} cancelled your session. Book another slot from your event page.`,
      link: `/my/events/${s.hackathon.slug}`,
    });
  }
}

export async function bookSlot(user: CurrentUser, sessionId: string, teamId: string) {
  const team = await teamOf(user, teamId);
  const s = await prisma.mentorSession.findUnique({ where: { id: sessionId }, include: { mentor: { select: { id: true, name: true } } } });
  if (!s || s.hackathonId !== team.hackathonId) throw notFound("Slot not found.");
  if (s.startsAt < new Date()) throw badRequest("That slot has already started.");
  await locked(`bookings:${teamId}`, async (tx) => {
    const upcoming = await tx.mentorSession.count({ where: { teamId, startsAt: { gt: new Date() } } });
    if (upcoming >= MAX_UPCOMING_BOOKINGS_PER_TEAM) {
      throw badRequest(`Your team can hold ${MAX_UPCOMING_BOOKINGS_PER_TEAM} upcoming sessions at a time, so everyone gets a turn.`);
    }
    // Conditional update: only one team can take a free slot, even if two click at once.
    const taken = await tx.mentorSession.updateMany({ where: { id: sessionId, teamId: null }, data: { teamId, bookedAt: new Date() } });
    if (taken.count === 0) throw conflict("Someone just booked that slot. Pick another one.");
  });
  await notify(s.mentorId, {
    type: "MENTORING",
    title: `${team.name} booked a session with you`,
    body: `${user.name} booked ${s.startsAt.toISOString().slice(11, 16)} UTC${s.topic ? ` (${s.topic})` : ""}.`,
    link: `/mentor/${s.hackathonId}`,
  });
  await audit(user.id, "mentor.book", "MentorSession", sessionId, { teamId });
}

export async function cancelBooking(user: CurrentUser, sessionId: string) {
  const s = await prisma.mentorSession.findUnique({ where: { id: sessionId }, include: { team: { include: { members: true } } } });
  if (!s || !s.team) throw notFound("Booking not found.");
  const isMember = s.team.members.some((m) => m.userId === user.id);
  if (!isMember && s.mentorId !== user.id && user.role !== "ADMIN") throw forbidden();
  await prisma.mentorSession.update({ where: { id: sessionId }, data: { teamId: null, bookedAt: null } });
  if (isMember) {
    await notify(s.mentorId, { type: "MENTORING", title: `${s.team.name} cancelled their session`, body: "The slot is free again.", link: `/mentor/${s.hackathonId}` });
  } else {
    await notifyTeam(s.team.members.map((m) => m.userId), { type: "MENTORING", title: "Your mentor session was cancelled", body: "Book another slot from your event page." });
  }
  await audit(user.id, "mentor.unbook", "MentorSession", sessionId);
}

export function listSlots(hackathonId: string, opts: { mentorId?: string; from?: Date } = {}) {
  return prisma.mentorSession.findMany({
    where: { hackathonId, ...(opts.mentorId ? { mentorId: opts.mentorId } : {}), ...(opts.from ? { endsAt: { gt: opts.from } } : {}) },
    orderBy: { startsAt: "asc" },
    include: { mentor: { select: { id: true, name: true } }, team: { select: { id: true, name: true } } },
    take: 300,
  });
}

/**
 * What a participant may see: free slots and their own team's bookings. Other
 * teams' bookings never leave the server.
 */
export function listSlotsForTeam(hackathonId: string, teamId: string | null) {
  return prisma.mentorSession.findMany({
    where: { hackathonId, endsAt: { gt: new Date() }, OR: [{ teamId: null }, ...(teamId ? [{ teamId }] : [])] },
    orderBy: { startsAt: "asc" },
    include: { mentor: { select: { id: true, name: true } }, team: { select: { id: true, name: true } } },
    take: 300,
  });
}

// ── Requests ──────────────────────────────────────────────────────────

export async function createRequest(user: CurrentUser, hackathonId: string, input: z.infer<typeof mentorRequestSchema>) {
  const team = await teamOf(user, input.teamId);
  if (team.hackathonId !== hackathonId) throw badRequest("That team isn't in this event.");
  if (team.hackathon.status !== "PUBLISHED" || new Date() > team.hackathon.endsAt) throw badRequest("Mentoring is closed for this event.");
  const open = await prisma.mentorRequest.count({ where: { teamId: team.id, status: { in: ["OPEN", "ACCEPTED"] } } });
  if (open >= 3) throw badRequest("Your team already has 3 open requests. Resolve one first.");

  const mentors = await prisma.eventStaff.findMany({ where: { hackathonId, role: "MENTOR" }, select: { userId: true } });
  if (!mentors.length) throw badRequest("This event has no mentors yet.");
  if (input.mentorId && !mentors.some((m) => m.userId === input.mentorId)) throw badRequest("That person isn't a mentor for this event.");

  const req = await prisma.mentorRequest.create({
    data: { hackathonId, teamId: team.id, requesterId: user.id, mentorId: input.mentorId ?? null, topic: input.topic, details: input.details },
  });
  const recipients = input.mentorId ? [input.mentorId] : mentors.map((m) => m.userId);
  await Promise.all(
    recipients.map((id) =>
      notify(id, { type: "MENTORING", title: `${team.name} asked for mentoring`, body: input.topic, link: `/mentor/${hackathonId}` }),
    ),
  );
  return req;
}

export async function updateRequest(
  user: CurrentUser,
  requestId: string,
  input: { action: "accept" | "resolve" | "cancel" | "reopen"; response?: string | null; sessionId?: string | null },
) {
  const r = await prisma.mentorRequest.findUnique({
    where: { id: requestId },
    include: { team: { include: { members: { select: { userId: true } } } }, hackathon: { select: { slug: true } } },
  });
  if (!r) throw notFound("Request not found.");
  const isMember = r.team.members.some((m) => m.userId === user.id);
  const isMentor = await canActAs(user, r.hackathonId, "MENTOR");
  const memberIds = r.team.members.map((m) => m.userId);
  const link = `/my/events/${r.hackathon.slug}`;

  switch (input.action) {
    case "accept": {
      if (!isMentor) throw forbidden();
      if (r.status !== "OPEN") throw conflict("This request was already picked up.");
      if (r.mentorId && r.mentorId !== user.id && user.role !== "ADMIN") throw forbidden("This request was sent to another mentor.");
      if (input.sessionId) {
        const s = await prisma.mentorSession.findUnique({ where: { id: input.sessionId } });
        if (!s || s.mentorId !== user.id) throw badRequest("Pick one of your own slots.");
        if (s.hackathonId !== r.hackathonId) throw badRequest("Pick a slot from this event.");
      }
      // Conditional update so two mentors can't both take the same request.
      await prisma.$transaction(async (tx) => {
        const res = await tx.mentorRequest.updateMany({
          where: { id: r.id, status: "OPEN" },
          data: { status: "ACCEPTED", mentorId: user.id, response: input.response ?? null, sessionId: input.sessionId ?? null },
        });
        if (res.count === 0) throw conflict("Another mentor just picked this up.");
        if (!input.sessionId) return;
        const slot = await tx.mentorSession.updateMany({
          where: { id: input.sessionId, OR: [{ teamId: null }, { teamId: r.teamId }] },
          data: { teamId: r.teamId, bookedAt: new Date() },
        });
        if (slot.count === 0) throw conflict("That slot is booked by another team.");
      });
      await notifyTeam(memberIds, { type: "MENTORING", title: `${user.name} will help with "${r.topic}"`, body: input.response ?? undefined, link });
      break;
    }
    case "resolve":
      if (!isMember && !isMentor) throw forbidden();
      await prisma.mentorRequest.update({ where: { id: r.id }, data: { status: "RESOLVED", ...(input.response ? { response: input.response } : {}) } });
      if (isMentor && !isMember) await notifyTeam(memberIds, { type: "MENTORING", title: `Mentoring request resolved: ${r.topic}`, link });
      break;
    case "cancel":
      if (!isMember) throw forbidden();
      if (r.status === "RESOLVED") throw badRequest("This request is already resolved.");
      await prisma.mentorRequest.update({ where: { id: r.id }, data: { status: "CANCELLED" } });
      if (r.mentorId) await notify(r.mentorId, { type: "MENTORING", title: `${r.team.name} cancelled "${r.topic}"`, link: `/mentor/${r.hackathonId}` });
      break;
    case "reopen":
      if (!isMember && !isMentor) throw forbidden();
      await prisma.mentorRequest.update({ where: { id: r.id }, data: { status: "OPEN", mentorId: isMentor && !isMember ? r.mentorId : null } });
      break;
  }
  await audit(user.id, `mentor_request.${input.action}`, "MentorRequest", r.id);
}

export function listRequestsForMentor(user: CurrentUser, hackathonId: string) {
  return prisma.mentorRequest.findMany({
    where: {
      hackathonId,
      ...(user.role === "ADMIN" ? {} : { OR: [{ mentorId: user.id }, { mentorId: null, status: "OPEN" }] }),
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    include: { team: { select: { id: true, name: true } }, requester: { select: { name: true } }, session: true },
    take: 200,
  });
}

export function listRequestsForTeam(teamId: string) {
  return prisma.mentorRequest.findMany({
    where: { teamId },
    orderBy: { createdAt: "desc" },
    include: { mentor: { select: { name: true } }, session: true },
    take: 20,
  });
}

export async function mentorStats(hackathonId: string) {
  const [slots, booked, open, accepted, resolved] = await Promise.all([
    prisma.mentorSession.count({ where: { hackathonId } }),
    prisma.mentorSession.count({ where: { hackathonId, teamId: { not: null } } }),
    prisma.mentorRequest.count({ where: { hackathonId, status: "OPEN" } }),
    prisma.mentorRequest.count({ where: { hackathonId, status: "ACCEPTED" } }),
    prisma.mentorRequest.count({ where: { hackathonId, status: "RESOLVED" } }),
  ]);
  return { slots, booked, open, accepted, resolved };
}
