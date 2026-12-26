import type { Hackathon, Prisma, StaffRole } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { DUTY_LABEL, type Duty } from "@/lib/duties";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { slugify } from "@/lib/utils";
import { randomCode } from "@/lib/codes";
import type { HackathonInput, criterionSchema, problemSchema, trackSchema } from "@/lib/validations/hackathon";
import type { CurrentUser } from "@/lib/auth/session";
import { notify } from "./notifications";

export const DEFAULT_CRITERIA = [
  { name: "Innovation", description: "How original and creative is the idea?", weight: 25, maxScore: 10 },
  { name: "Technical implementation", description: "Quality, complexity and completeness of the build.", weight: 25, maxScore: 10 },
  { name: "Problem relevance", description: "How well does it address a real problem?", weight: 20, maxScore: 10 },
  { name: "Design and usability", description: "Is it intuitive and pleasant to use?", weight: 15, maxScore: 10 },
  { name: "Presentation", description: "Clarity of the demo and pitch.", weight: 15, maxScore: 10 },
];

async function uniqueSlug(title: string, ignoreId?: string) {
  const base = slugify(title) || "hackathon";
  let slug = base;
  while (await prisma.hackathon.findFirst({ where: { slug, NOT: ignoreId ? { id: ignoreId } : undefined } })) {
    slug = `${base}-${randomCode(4).toLowerCase()}`;
  }
  return slug;
}

/** "Completed" goes by the event's own dates, so it can't close an event that is still to come or running. */
function assertOver(endsAt: Date) {
  if (endsAt > new Date()) throw badRequest("Completed is for events that are over, and this one hasn't ended yet. Check the Event ends date.");
}

export async function createHackathon(actor: CurrentUser, input: HackathonInput & { status?: "DRAFT" | "PUBLISHED" | "COMPLETED" }) {
  if (input.status === "COMPLETED") assertOver(input.endsAt);
  const hackathon = await prisma.hackathon.create({
    data: {
      ...input,
      slug: await uniqueSlug(input.title),
      createdById: actor.id,
      criteria: { create: DEFAULT_CRITERIA.map((c, order) => ({ ...c, order })) },
    },
  });
  await audit(actor.id, "hackathon.create", "Hackathon", hackathon.id, { title: hackathon.title, status: hackathon.status });
  return hackathon;
}

export async function updateHackathon(actor: CurrentUser, id: string, input: HackathonInput) {
  const existing = await prisma.hackathon.findUnique({ where: { id } });
  if (!existing) throw notFound("Hackathon not found.");
  if (existing.status === "COMPLETED") assertOver(input.endsAt);
  const hackathon = await prisma.hackathon.update({ where: { id }, data: input });
  await audit(actor.id, "hackathon.update", "Hackathon", id);
  if (hackathon.submissionDeadline.getTime() !== existing.submissionDeadline.getTime()) await tellNewDeadline(hackathon, existing.submissionDeadline);
  return hackathon;
}

/** The deadline moved while teams are building: tell them, and let the reminders count down to the new one. */
async function tellNewDeadline(h: Hackathon, before: Date) {
  await prisma.submissionReminder.deleteMany({ where: { team: { hackathonId: h.id } } });
  const now = new Date();
  if (h.status !== "PUBLISHED" || h.resultsPublishedAt || now < h.startsAt || h.submissionDeadline <= now) return;
  // Teams whose own extra time runs longer aren't affected.
  const members = await prisma.teamMember.findMany({ where: { hackathonId: h.id, team: { OR: [{ extendedUntil: null }, { extendedUntil: { lte: h.submissionDeadline } }] } }, select: { userId: true } });
  const at = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  await notify(members.map((m) => m.userId), {
    type: "SUBMISSION",
    title: `New submission deadline: ${at(h.submissionDeadline)}`,
    body: `Submissions for ${h.title} close ${h.submissionDeadline > before ? "later" : "earlier"} than planned. The deadline was ${at(before)}.`,
    link: `/hackathons/${h.slug}`,
    push: true,
  });
}

export async function setHackathonStatus(actor: CurrentUser, id: string, status: "DRAFT" | "PUBLISHED" | "COMPLETED" | "ARCHIVED") {
  if (status === "COMPLETED") {
    const h = await prisma.hackathon.findUnique({ where: { id }, select: { endsAt: true } });
    if (!h) throw notFound("Hackathon not found.");
    assertOver(h.endsAt);
  }
  const hackathon = await prisma.hackathon.update({ where: { id }, data: { status } });
  await audit(actor.id, `hackathon.${status.toLowerCase()}`, "Hackathon", id);
  return hackathon;
}

export async function deleteHackathon(actor: CurrentUser, id: string) {
  const h = await prisma.hackathon.findUnique({ where: { id }, include: { _count: { select: { registrations: true } } } });
  if (!h) throw notFound("Hackathon not found.");
  if ((h.status === "PUBLISHED" || h.status === "COMPLETED") && h._count.registrations > 0) {
    throw badRequest("This event has registrations. Archive it instead of deleting it.");
  }
  await prisma.$transaction([
    prisma.storedFile.deleteMany({ where: { certificateTemplate: { hackathonId: id } } }),
    prisma.hackathon.delete({ where: { id } }),
  ]);
  await audit(actor.id, "hackathon.delete", "Hackathon", id, { title: h.title });
}

// ── Public reads ──────────────────────────────────────────────────────

export async function listPublicHackathons(opts: { q?: string; take?: number } = {}) {
  return prisma.hackathon.findMany({
    where: {
      status: { in: ["PUBLISHED", "COMPLETED"] },
      ...(opts.q ? { title: { contains: opts.q, mode: "insensitive" } } : {}),
    },
    orderBy: { startsAt: "asc" },
    take: opts.take,
    include: {
      tracks: { orderBy: { order: "asc" }, select: { id: true, name: true } },
      _count: { select: { registrations: { where: { status: "APPROVED" } }, teams: true } },
    },
  });
}

export async function getHackathonBySlug(slug: string, viewer: CurrentUser | null) {
  const h = await prisma.hackathon.findUnique({
    where: { slug },
    include: {
      tracks: { orderBy: { order: "asc" } },
      problemStatements: { orderBy: { order: "asc" }, include: { track: { select: { name: true } } } },
      criteria: { orderBy: { order: "asc" } },
      _count: { select: { registrations: { where: { status: "APPROVED" } }, teams: true, submissions: { where: { status: "SUBMITTED" } } } },
    },
  });
  if (!h) return null;
  // Drafts are only visible to admins.
  if (h.status === "DRAFT" && viewer?.role !== "ADMIN") return null;
  return h;
}

export async function getHackathonForAdmin(id: string) {
  const h = await prisma.hackathon.findUnique({
    where: { id },
    include: {
      tracks: { orderBy: { order: "asc" } },
      problemStatements: { orderBy: { order: "asc" } },
      criteria: { orderBy: { order: "asc" } },
      staff: { include: { user: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!h) throw notFound("Hackathon not found.");
  return h;
}

// ── Tracks, problem statements, judging criteria ─────────────────────

export async function addTrack(actor: CurrentUser, hackathonId: string, input: z.infer<typeof trackSchema>) {
  const order = await prisma.track.count({ where: { hackathonId } });
  const track = await prisma.track.create({ data: { ...input, hackathonId, order } });
  await audit(actor.id, "track.create", "Hackathon", hackathonId, { name: input.name });
  return track;
}

export async function removeTrack(actor: CurrentUser, hackathonId: string, trackId: string) {
  await prisma.track.delete({ where: { id: trackId, hackathonId } });
  await audit(actor.id, "track.delete", "Hackathon", hackathonId, { trackId });
}

export async function addProblem(actor: CurrentUser, hackathonId: string, input: z.infer<typeof problemSchema>) {
  if (input.trackId) {
    const track = await prisma.track.findFirst({ where: { id: input.trackId, hackathonId } });
    if (!track) throw badRequest("That track doesn't belong to this hackathon.");
  }
  const order = await prisma.problemStatement.count({ where: { hackathonId } });
  const p = await prisma.problemStatement.create({ data: { ...input, hackathonId, order } });
  await audit(actor.id, "problem.create", "Hackathon", hackathonId, { title: input.title });
  return p;
}

export async function removeProblem(actor: CurrentUser, hackathonId: string, problemId: string) {
  await prisma.problemStatement.delete({ where: { id: problemId, hackathonId } });
  await audit(actor.id, "problem.delete", "Hackathon", hackathonId, { problemId });
}

export async function addCriterion(actor: CurrentUser, hackathonId: string, input: z.infer<typeof criterionSchema>) {
  await assertCriteriaEditable(hackathonId);
  const order = await prisma.judgingCriterion.count({ where: { hackathonId } });
  const c = await prisma.judgingCriterion.create({ data: { ...input, hackathonId, order } });
  await audit(actor.id, "criterion.create", "Hackathon", hackathonId, { name: input.name });
  return c;
}

export async function updateCriterion(actor: CurrentUser, hackathonId: string, criterionId: string, input: z.infer<typeof criterionSchema>) {
  await assertCriteriaEditable(hackathonId);
  const c = await prisma.judgingCriterion.update({ where: { id: criterionId, hackathonId }, data: input });
  await audit(actor.id, "criterion.update", "Hackathon", hackathonId, { criterionId });
  return c;
}

export async function removeCriterion(actor: CurrentUser, hackathonId: string, criterionId: string) {
  await assertCriteriaEditable(hackathonId);
  await prisma.judgingCriterion.delete({ where: { id: criterionId, hackathonId } });
  await audit(actor.id, "criterion.delete", "Hackathon", hackathonId, { criterionId });
}

/** Changing criteria after judges have submitted scores would silently change results. */
async function assertCriteriaEditable(hackathonId: string) {
  const submitted = await prisma.evaluation.count({
    where: { status: "SUBMITTED", submission: { hackathonId } },
  });
  if (submitted > 0) throw badRequest("Judges have already submitted scores, so criteria are locked.");
}

// ── Staff (judges & volunteers) ───────────────────────────────────────

export async function assignStaff(
  actor: CurrentUser,
  hackathonId: string,
  input: { email: string; role: StaffRole; responsibilities?: string | null; duty?: Duty | null },
) {
  const [user, hackathon] = await Promise.all([
    prisma.user.findUnique({ where: { email: input.email } }),
    prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { title: true, slug: true } }),
  ]);
  if (!hackathon) throw notFound("Hackathon not found.");
  if (!user) throw notFound("No account uses that email. Ask them to sign up first.");
  const allowed = [input.role, "ADMIN"];
  if (!allowed.includes(user.role)) {
    throw badRequest(`${user.name} needs the ${input.role.toLowerCase()} role first. Change it under Users.`);
  }
  const existing = await prisma.eventStaff.findUnique({
    where: { hackathonId_userId_role: { hackathonId, userId: user.id, role: input.role } },
  });
  if (existing) throw conflict(`${user.name} is already a ${input.role.toLowerCase()} for this event.`);

  const staff = await prisma.eventStaff.create({
    data: { hackathonId, userId: user.id, role: input.role, responsibilities: input.responsibilities, duty: input.role === "VOLUNTEER" ? input.duty : null },
  });
  await notify(user.id, {
    type: input.role === "JUDGE" ? "JUDGING" : input.role === "MENTOR" ? "MENTORING" : "VOLUNTEER",
    title: `You're a ${input.role.toLowerCase()} for ${hackathon.title}`,
    body: input.responsibilities ?? undefined,
    link: input.role === "JUDGE" ? "/judge" : input.role === "MENTOR" ? `/mentor/${hackathonId}` : "/volunteer",
  });
  await audit(actor.id, "staff.assign", "Hackathon", hackathonId, { userId: user.id, role: input.role });
  return staff;
}

/** Moves a volunteer to another duty, e.g. from registration to support once everyone has arrived. */
export async function setVolunteerDuty(actor: CurrentUser, hackathonId: string, staffId: string, duty: Duty | null) {
  const staff = await prisma.eventStaff.findFirst({ where: { id: staffId, hackathonId, role: "VOLUNTEER" }, select: { userId: true, duty: true, hackathon: { select: { title: true } } } });
  if (!staff) throw notFound("Volunteer not found.");
  if (staff.duty === duty) return;
  await prisma.eventStaff.update({ where: { id: staffId }, data: { duty } });
  await notify(staff.userId, {
    type: "VOLUNTEER",
    title: duty ? `Your duty is now ${DUTY_LABEL[duty].toLowerCase()}` : "You no longer have a set duty",
    body: `For ${staff.hackathon.title}.`,
    link: `/volunteer/${hackathonId}`,
  });
  await audit(actor.id, "staff.duty", "Hackathon", hackathonId, { userId: staff.userId, duty });
}

export async function removeStaff(actor: CurrentUser, hackathonId: string, staffId: string) {
  const staff = await prisma.eventStaff.delete({ where: { id: staffId, hackathonId } });
  if (staff.role === "JUDGE") {
    // Drop unscored assignments so the judge's queue doesn't keep stale work.
    await prisma.judgeAssignment.deleteMany({
      where: { hackathonId, judgeId: staff.userId, OR: [{ evaluation: null }, { evaluation: { status: "DRAFT" } }] },
    });
  }
  await audit(actor.id, "staff.remove", "Hackathon", hackathonId, { userId: staff.userId, role: staff.role });
}

export async function isStaff(userId: string, hackathonId: string, role: StaffRole) {
  const s = await prisma.eventStaff.findUnique({ where: { hackathonId_userId_role: { hackathonId, userId, role } } });
  return !!s;
}

export async function listStaffHackathons(userId: string, role: StaffRole) {
  return prisma.hackathon.findMany({
    where: { staff: { some: { userId, role } }, status: { not: "DRAFT" } },
    orderBy: { startsAt: "desc" },
  });
}

export type HackathonWithCounts = Prisma.PromiseReturnType<typeof listPublicHackathons>[number];

/**
 * Admins can do anything a judge or volunteer can, for every event. Everyone
 * else needs the role today as well as the event assignment, so changing
 * someone's role ends their old access at once.
 */
export async function canActAs(user: CurrentUser, hackathonId: string, role: StaffRole) {
  if (user.role === "ADMIN") return true;
  return user.role === role && isStaff(user.id, hackathonId, role);
}
