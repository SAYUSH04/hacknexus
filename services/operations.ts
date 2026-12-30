import type { AnnouncementAudience, HelpKind, HelpRequestStatus, Prisma, TaskStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { HELP_GOES_TO } from "@/lib/duties";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { notify } from "./notifications";
import { canActAs } from "./hackathons";

// ── Announcements ─────────────────────────────────────────────────────

export async function createAnnouncement(
  actor: CurrentUser,
  input: { hackathonId?: string | null; title: string; body: string; audience: AnnouncementAudience; pinned: boolean; notify: boolean; urgent?: boolean },
  { tx = prisma, link: ownLink }: { tx?: Prisma.TransactionClient; link?: string } = {},
) {
  let link = "/dashboard";
  if (input.hackathonId) {
    const h = await tx.hackathon.findUnique({ where: { id: input.hackathonId } });
    if (!h) throw notFound("Hackathon not found.");
    link = `/hackathons/${h.slug}`;
  }
  const a = await tx.announcement.create({
    data: { hackathonId: input.hackathonId ?? null, authorId: actor.id, title: input.title, body: input.body, audience: input.audience, pinned: input.pinned || !!input.urgent, urgent: !!input.urgent },
  });
  // Urgent notices always notify, whatever the checkbox says.
  if (input.notify || input.urgent) {
    const recipients = await audienceUserIds(input.hackathonId ?? null, input.audience, tx);
    await notify(recipients, {
      type: "ANNOUNCEMENT",
      title: input.urgent ? `⚠ ${input.title}` : input.title,
      body: input.body.slice(0, input.urgent ? 500 : 200),
      link: ownLink ?? link,
      urgent: !!input.urgent,
    }, tx);
  }
  await audit(actor.id, input.urgent ? "announcement.urgent" : "announcement.create", "Announcement", a.id, { hackathonId: input.hackathonId, audience: input.audience });
  return a;
}

async function audienceUserIds(hackathonId: string | null, audience: AnnouncementAudience, tx: Prisma.TransactionClient = prisma) {
  const ids = new Set<string>();
  const wantParticipants = audience === "EVERYONE" || audience === "PARTICIPANTS";
  const staffRoles = audience === "EVERYONE" ? (["JUDGE", "VOLUNTEER", "MENTOR"] as const) : audience === "JUDGES" ? (["JUDGE"] as const) : audience === "VOLUNTEERS" ? (["VOLUNTEER"] as const) : audience === "MENTORS" ? (["MENTOR"] as const) : ([] as const);
  if (hackathonId) {
    if (wantParticipants) {
      const regs = await tx.registration.findMany({ where: { hackathonId, status: { in: ["APPROVED", "PENDING"] } }, select: { userId: true } });
      regs.forEach((r) => ids.add(r.userId));
    }
    if (staffRoles.length) {
      const staff = await tx.eventStaff.findMany({ where: { hackathonId, role: { in: [...staffRoles] } }, select: { userId: true } });
      staff.forEach((s) => ids.add(s.userId));
    }
  } else {
    const roles = [...(wantParticipants ? ["PARTICIPANT" as const] : []), ...staffRoles];
    const users = await tx.user.findMany({ where: { isActive: true, role: { in: roles } }, select: { id: true } });
    users.forEach((u) => ids.add(u.id));
  }
  return [...ids];
}

export async function deleteAnnouncement(actor: CurrentUser, id: string) {
  await prisma.announcement.delete({ where: { id } });
  await audit(actor.id, "announcement.delete", "Announcement", id);
}

/** Announcements a user should see: global ones plus those of events they're part of, filtered by audience. */
export async function announcementsFor(user: CurrentUser, opts: { hackathonId?: string; take?: number } = {}) {
  const [regs, staff] = await Promise.all([
    prisma.registration.findMany({ where: { userId: user.id, status: { in: ["APPROVED", "PENDING"] } }, select: { hackathonId: true } }),
    prisma.eventStaff.findMany({ where: { userId: user.id }, select: { hackathonId: true, role: true } }),
  ]);
  const audiences: AnnouncementAudience[] = ["EVERYONE"];
  if (user.role === "PARTICIPANT") audiences.push("PARTICIPANTS");
  if (user.role === "JUDGE") audiences.push("JUDGES");
  if (user.role === "VOLUNTEER") audiences.push("VOLUNTEERS");
  if (user.role === "MENTOR") audiences.push("MENTORS");
  const eventIds = [...new Set([...regs.map((r) => r.hackathonId), ...staff.map((s) => s.hackathonId)])];

  const isAdmin = user.role === "ADMIN";
  return prisma.announcement.findMany({
    where: opts.hackathonId
      ? { hackathonId: opts.hackathonId, ...(isAdmin ? {} : { audience: { in: eventIds.includes(opts.hackathonId) ? audiences : ["EVERYONE"] } }) }
      : isAdmin
        ? {}
        : { audience: { in: audiences }, OR: [{ hackathonId: null }, { hackathonId: { in: eventIds } }] },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: opts.take ?? 20,
    include: { hackathon: { select: { title: true, slug: true } }, author: { select: { name: true } } },
  });
}

/** Public event page: only announcements meant for everyone. */
export async function publicAnnouncements(hackathonId: string) {
  return prisma.announcement.findMany({
    where: { hackathonId, audience: "EVERYONE" },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 10,
  });
}

// ── Volunteer tasks ───────────────────────────────────────────────────

export async function createTask(
  actor: CurrentUser,
  hackathonId: string,
  input: { title: string; description?: string | null; assigneeId?: string | null; dueAt?: Date | null },
) {
  if (input.assigneeId) {
    const staff = await prisma.eventStaff.findFirst({ where: { hackathonId, userId: input.assigneeId, role: "VOLUNTEER" } });
    if (!staff) throw badRequest("Tasks can only be assigned to this event's volunteers.");
  }
  const task = await prisma.volunteerTask.create({ data: { ...input, hackathonId, createdById: actor.id } });
  if (input.assigneeId) {
    await notify(input.assigneeId, { type: "VOLUNTEER", title: `New task: ${input.title}`, link: `/volunteer/${hackathonId}`, push: true });
  }
  await audit(actor.id, "task.create", "VolunteerTask", task.id, { hackathonId });
  return task;
}

export async function updateTask(actor: CurrentUser, taskId: string, input: { status?: TaskStatus; assigneeId?: string | null }) {
  const task = await prisma.volunteerTask.findUnique({ where: { id: taskId } });
  if (!task) throw notFound("Task not found.");
  const isAdmin = actor.role === "ADMIN";
  if (!isAdmin) {
    // Volunteers may only move their own tasks along (or claim an unassigned one).
    if (input.assigneeId !== undefined && input.assigneeId !== actor.id) throw forbidden();
    if (task.assigneeId && task.assigneeId !== actor.id) throw forbidden("This task belongs to another volunteer.");
    if (!(await canActAs(actor, task.hackathonId, "VOLUNTEER"))) throw forbidden();
  }
  // Claiming counts only while the task is still free, so two volunteers can't both take it.
  const claiming = !isAdmin && !task.assigneeId;
  // Starting a free task takes it, so the others can see who is on it.
  if (claiming) input = { ...input, assigneeId: actor.id };
  const { count } = await prisma.volunteerTask.updateMany({ where: { id: taskId, ...(claiming ? { assigneeId: null } : {}) }, data: input });
  if (!count) throw conflict("Someone else just took this task.");
  return { ...task, ...input };
}

export async function deleteTask(actor: CurrentUser, taskId: string) {
  await prisma.volunteerTask.delete({ where: { id: taskId } });
  await audit(actor.id, "task.delete", "VolunteerTask", taskId);
}

export async function listTasks(hackathonId: string) {
  return prisma.volunteerTask.findMany({
    where: { hackathonId },
    orderBy: [{ status: "asc" }, { dueAt: "asc" }, { createdAt: "asc" }],
    include: { assignee: { select: { id: true, name: true } } },
  });
}

// ── Help requests ─────────────────────────────────────────────────────

export async function createHelpRequest(user: CurrentUser, hackathonId: string, input: { title: string; description: string; location?: string | null; kind: HelpKind }) {
  const reg = await prisma.registration.findUnique({ where: { hackathonId_userId: { hackathonId, userId: user.id } } });
  if (!reg || reg.status !== "APPROVED") throw forbidden("Only approved participants can request help.");
  const team = await prisma.teamMember.findFirst({ where: { userId: user.id, hackathonId }, select: { teamId: true } });
  const req = await prisma.helpRequest.create({
    data: { ...input, hackathonId, requesterId: user.id, teamId: team?.teamId ?? null },
  });
  await alertVolunteers(req);
  return req;
}

/** Tells the volunteers whose duty covers this request. */
async function alertVolunteers(req: { hackathonId: string; title: string; location: string | null; kind: HelpKind }, exceptId?: string) {
  const volunteers = (await prisma.eventStaff.findMany({ where: { hackathonId: req.hackathonId, role: "VOLUNTEER" }, select: { userId: true, duty: true } })).filter((v) => v.userId !== exceptId);
  const onDuty = volunteers.filter((v) => !v.duty || HELP_GOES_TO[req.kind].includes(v.duty));
  // Nobody with the right duty: everyone hears about it, so no request goes unseen.
  await notify((onDuty.length ? onDuty : volunteers).map((v) => v.userId), {
    type: "VOLUNTEER",
    title: `${req.kind === "TECHNICAL" ? "Technical help" : "Help"} needed: ${req.title}`,
    body: req.location ? `At ${req.location}` : undefined,
    link: `/volunteer/${req.hackathonId}`,
    push: true,
  });
}

export async function updateHelpRequest(actor: CurrentUser, id: string, input: { status?: HelpRequestStatus; claim?: boolean; release?: boolean }) {
  const req = await prisma.helpRequest.findUnique({ where: { id }, include: { assignee: { select: { name: true } } } });
  if (!req) throw notFound("Help request not found.");
  const isStaff = await canActAs(actor, req.hackathonId, "VOLUNTEER");
  const isOwner = req.requesterId === actor.id;
  if (!isStaff && !(isOwner && input.status === "RESOLVED" && !input.claim && !input.release)) throw forbidden();

  if (input.release) {
    // Only whoever is on it, or an organiser, can hand it back.
    const { count } = await prisma.helpRequest.updateMany({
      where: { id, status: "IN_PROGRESS", ...(actor.role === "ADMIN" ? {} : { assigneeId: actor.id }) },
      data: { status: "OPEN", assigneeId: null },
    });
    if (!count) throw conflict("This request isn't yours to hand back any more.");
    await alertVolunteers(req, actor.id);
    await notify(req.requesterId, { type: "VOLUNTEER", title: "We're finding someone else to help you", body: req.title, push: true });
    return { ...req, status: "OPEN" as const, assigneeId: null };
  }
  if (input.claim) {
    // The first tap wins, so two volunteers don't walk to the same table.
    const { count } = await prisma.helpRequest.updateMany({ where: { id, status: "OPEN" }, data: { status: "IN_PROGRESS", assigneeId: actor.id } });
    if (!count) throw conflict(req.status === "RESOLVED" ? "This request is already resolved." : `${req.assignee?.name ?? "Someone else"} is already on it.`);
    if (!isOwner) await notify(req.requesterId, { type: "VOLUNTEER", title: `${actor.name} is on the way to help`, body: req.title, push: true });
    return { ...req, status: "IN_PROGRESS" as const, assigneeId: actor.id };
  }
  const data: { status?: HelpRequestStatus; assigneeId?: null; resolvedAt?: Date | null } = {};
  if (input.status) {
    data.status = input.status;
    data.resolvedAt = input.status === "RESOLVED" ? new Date() : null;
    if (input.status === "OPEN") data.assigneeId = null;
  }
  return prisma.helpRequest.update({ where: { id }, data });
}

export async function listHelpRequests(hackathonId: string) {
  return prisma.helpRequest.findMany({
    where: { hackathonId },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    include: {
      requester: { select: { name: true } },
      team: { select: { name: true } },
      assignee: { select: { id: true, name: true } },
    },
  });
}
