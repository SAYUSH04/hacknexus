import type { Hackathon, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError, badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { randomCode } from "@/lib/codes";
import { eventLock, locked } from "@/lib/tx";
import { notify } from "./notifications";
import { dropNamedRegistration } from "./team-logins";
import { confirmRegistration, promoteFromWaitlist, registerTx, type SignUpInput } from "./registrations";

/** A registration that lets you be on a team. Rejected/cancelled/waitlisted people can't. */
const TEAM_ELIGIBLE = ["PENDING", "APPROVED"] as const;

/** An event as queries return it: without the projector secrets. */
type TeamEvent = Omit<Hackathon, "displayKey" | "screenState">;

async function assertEligible(tx: Prisma.TransactionClient, userId: string, h: TeamEvent) {
  const reg = await tx.registration.findUnique({ where: { hackathonId_userId: { hackathonId: h.id, userId } } });
  if (!reg || !TEAM_ELIGIBLE.includes(reg.status as (typeof TEAM_ELIGIBLE)[number])) {
    throw badRequest(`You must be registered for ${h.title} (pending or approved) to join a team.`);
  }
  if (!h.allowMultipleTeams) {
    const other = await tx.teamMember.findFirst({ where: { userId, hackathonId: h.id }, include: { team: true } });
    if (other) throw conflict(`You're already on team "${other.team.name}" for this event.`);
  }
}

function assertTeamsOpen(h: TeamEvent) {
  if (h.status !== "PUBLISHED") throw badRequest("This hackathon isn't accepting team changes.");
  if (new Date() > h.submissionDeadline) throw badRequest("Teams are locked after the submission deadline.");
}

export async function createTeamTx(
  tx: Prisma.TransactionClient,
  user: CurrentUser,
  h: TeamEvent,
  input: { name: string; description?: string | null; trackId?: string | null; lookingForMembers?: boolean },
) {
  assertTeamsOpen(h);
  await assertEligible(tx, user.id, h);
  const taken = await tx.team.findFirst({
    where: { hackathonId: h.id, name: { equals: input.name, mode: "insensitive" } },
  });
  if (taken) throw conflict("A team with that name already exists in this hackathon.");
  if (input.trackId && !(await tx.track.findFirst({ where: { id: input.trackId, hackathonId: h.id } }))) {
    throw badRequest("That track doesn't belong to this hackathon.");
  }
  return tx.team.create({
    data: {
      hackathonId: h.id,
      name: input.name,
      description: input.description ?? null,
      trackId: input.trackId ?? null,
      lookingForMembers: input.lookingForMembers ?? false,
      leaderId: user.id,
      members: { create: { userId: user.id, hackathonId: h.id, role: "LEADER" } },
    },
  });
}

export async function createTeam(
  user: CurrentUser,
  input: { hackathonId: string; name: string; description?: string | null; trackId?: string | null; lookingForMembers?: boolean },
) {
  const h = await prisma.hackathon.findUnique({ where: { id: input.hackathonId } });
  if (!h) throw notFound("Hackathon not found.");
  return locked(eventLock(h.id), (tx) => createTeamTx(tx, user, h, input));
}

async function loadTeam(teamId: string, db: Prisma.TransactionClient = prisma) {
  const team = await db.team.findUnique({
    where: { id: teamId },
    include: { hackathon: true, members: true },
  });
  if (!team) throw notFound("Team not found.");
  return team;
}

function assertLeader(team: { leaderId: string }, user: CurrentUser) {
  if (team.leaderId !== user.id && user.role !== "ADMIN") throw forbidden("Only the team leader can do that.");
}

export async function updateTeam(
  user: CurrentUser,
  teamId: string,
  input: { name?: string; description?: string | null; trackId?: string | null; lookingForMembers?: boolean },
) {
  const team = await loadTeam(teamId);
  assertLeader(team, user);
  assertTeamsOpen(team.hackathon);
  if (input.name && input.name.toLowerCase() !== team.name.toLowerCase()) {
    const taken = await prisma.team.findFirst({
      where: { hackathonId: team.hackathonId, name: { equals: input.name, mode: "insensitive" }, NOT: { id: teamId } },
    });
    if (taken) throw conflict("A team with that name already exists in this hackathon.");
  }
  if (input.trackId && !(await prisma.track.findFirst({ where: { id: input.trackId, hackathonId: team.hackathonId } }))) {
    throw badRequest("That track doesn't belong to this hackathon.");
  }
  // Choosing a name replaces the stand-in an imported team started with.
  const renamed = input.name !== undefined && input.name !== team.name;
  return prisma.team.update({ where: { id: teamId }, data: { ...input, ...(renamed ? { needsName: false } : {}) } });
}

export async function inviteToTeam(
  user: CurrentUser,
  teamId: string,
  target: { email?: string; userId?: string },
  message?: string | null,
) {
  const team = await loadTeam(teamId);
  assertLeader(team, user);
  assertTeamsOpen(team.hackathon);

  const invitee = target.userId
    ? // Inviting by id comes from teammate suggestions, which only list people who opted in.
      await prisma.user.findFirst({ where: { id: target.userId, lookingForTeam: true, isActive: true } })
    : await prisma.user.findFirst({ where: { email: target.email ?? "", isActive: true } });
  // One answer for "no account", "not registered" and "already on another team",
  // so the invite box can't be used to look people up or see who is on which team.
  const cantInvite = () =>
    badRequest("We couldn't invite that person. They need a HackNexus account, a registration for this event, and not to be on another team yet.");
  if (!invitee) throw target.userId ? notFound("That person isn't open to invites right now.") : cantInvite();
  if (team.members.some((m) => m.userId === invitee.id)) throw conflict(`${invitee.name} is already on your team.`);

  const pendingCount = await prisma.teamInvitation.count({ where: { teamId, status: "PENDING" } });
  if (team.members.length + pendingCount >= team.hackathon.maxTeamSize) {
    throw badRequest(`Teams can have at most ${team.hackathon.maxTeamSize} members (including pending invites).`);
  }
  try {
    await prisma.$transaction(async (tx) => assertEligible(tx, invitee.id, team.hackathon));
  } catch (e) {
    if (e instanceof AppError) throw cantInvite();
    throw e;
  }

  const dup = await prisma.teamInvitation.findFirst({ where: { teamId, invitedUserId: invitee.id, status: "PENDING" } });
  if (dup) throw conflict(`${invitee.name} already has a pending invite.`);

  const invite = await prisma.teamInvitation.create({
    data: { teamId, invitedUserId: invitee.id, invitedById: user.id, message: message ?? null },
  });
  await notify(invitee.id, {
    type: "TEAM",
    title: `${user.name} invited you to join ${team.name}`,
    email: true,
    body: message ?? `For ${team.hackathon.title}.`,
    link: "/teams",
  });
  return invite;
}

export async function respondToInvite(user: CurrentUser, inviteId: string, accept: boolean) {
  const invite = await prisma.teamInvitation.findUnique({
    where: { id: inviteId },
    include: { team: { include: { hackathon: true, members: true } } },
  });
  if (!invite || invite.invitedUserId !== user.id) throw notFound("Invitation not found.");
  if (invite.status !== "PENDING") throw badRequest("This invitation has already been answered.");

  if (!accept) {
    await prisma.teamInvitation.update({ where: { id: inviteId }, data: { status: "DECLINED", respondedAt: new Date() } });
    await notify(invite.invitedById, { type: "TEAM", title: `${user.name} declined your invite to ${invite.team.name}`, link: `/teams/${invite.teamId}` });
    return;
  }

  const { team } = invite;
  assertTeamsOpen(team.hackathon);
  await locked(eventLock(team.hackathonId), async (tx) => {
    // Claim it first: the leader may have cancelled it a moment ago.
    const claimed = await tx.teamInvitation.updateMany({ where: { id: inviteId, status: "PENDING" }, data: { status: "ACCEPTED", respondedAt: new Date() } });
    if (!claimed.count) throw badRequest("This invitation is no longer open.");
    await assertEligible(tx, user.id, team.hackathon);
    const size = await tx.teamMember.count({ where: { teamId: team.id } });
    if (size >= team.hackathon.maxTeamSize) throw badRequest("This team is already full.");
    await tx.teamMember.create({ data: { teamId: team.id, userId: user.id, hackathonId: team.hackathonId } });
    if (!team.hackathon.allowMultipleTeams) {
      // One team per event: close any other open invites for this event.
      await tx.teamInvitation.updateMany({
        where: { invitedUserId: user.id, status: "PENDING", team: { hackathonId: team.hackathonId } },
        data: { status: "CANCELLED", respondedAt: new Date() },
      });
    }
    await notify(
      team.members.map((m) => m.userId),
      { type: "TEAM", title: `${user.name} joined ${team.name}`, link: `/teams/${team.id}` },
      tx,
    );
  });
}

export async function cancelInvite(user: CurrentUser, inviteId: string) {
  const invite = await prisma.teamInvitation.findUnique({ where: { id: inviteId }, include: { team: true } });
  if (!invite || invite.status !== "PENDING") throw notFound("Invitation not found.");
  assertLeader(invite.team, user);
  const done = await prisma.teamInvitation.updateMany({ where: { id: inviteId, status: "PENDING" }, data: { status: "CANCELLED", respondedAt: new Date() } });
  if (!done.count) throw conflict("They just answered this invitation. Reload the page.");
}

export async function removeMember(user: CurrentUser, teamId: string, memberUserId: string) {
  const { hackathonId } = await loadTeam(teamId);
  const self = memberUserId === user.id;
  await locked(eventLock(hackathonId), async (tx) => {
    const team = await loadTeam(teamId, tx);
    if (!self) assertLeader(team, user);
    assertTeamsOpen(team.hackathon);
    const member = team.members.find((m) => m.userId === memberUserId);
    if (!member) throw notFound("That person isn't on this team.");
    const others = team.members.filter((m) => m.userId !== memberUserId);
    if (self && team.oneLogin && team.leaderId === user.id) throw badRequest("This login runs the whole team, so it can't leave. Ask an organiser if someone else should lead.");
    if (others.length === 0) {
      await tx.team.delete({ where: { id: teamId } });
      return;
    }
    await tx.teamMember.delete({ where: { id: member.id } });
    // Someone who was removed may still have the join link, so it stops working.
    if (!self) await tx.team.update({ where: { id: teamId }, data: { joinCode: null } });
    if (!self && team.oneLogin && user.role !== "ADMIN") {
      await dropNamedRegistration(tx, hackathonId, memberUserId);
      await promoteFromWaitlist(tx, hackathonId);
    }
    if (team.leaderId === memberUserId) {
      const next = others.sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())[0]!;
      await tx.team.update({ where: { id: teamId }, data: { leaderId: next.userId } });
      await tx.teamMember.update({ where: { id: next.id }, data: { role: "LEADER" } });
    }
    await notify(
      self ? others.map((m) => m.userId) : [memberUserId],
      self
        ? { type: "TEAM", title: `${user.name} left ${team.name}`, link: `/teams/${teamId}` }
        : { type: "TEAM", title: `You were removed from ${team.name}`, link: "/teams" },
      tx,
    );
  });
}

export async function transferLeadership(user: CurrentUser, teamId: string, newLeaderId: string) {
  const { hackathonId } = await loadTeam(teamId);
  const team = await locked(eventLock(hackathonId), async (tx) => {
    const team = await loadTeam(teamId, tx);
    assertLeader(team, user);
    const target = team.members.find((m) => m.userId === newLeaderId);
    if (!target) throw notFound("That person isn't on this team.");
    if (team.oneLogin && user.role !== "ADMIN" && (await tx.user.count({ where: { id: newLeaderId, mustChangePassword: true } }))) {
      throw badRequest("They don't have a login, so the team would be locked out. Ask an organiser to change the leader.");
    }
    await tx.teamMember.updateMany({ where: { teamId }, data: { role: "MEMBER" } });
    await tx.teamMember.update({ where: { id: target.id }, data: { role: "LEADER" } });
    await tx.team.update({ where: { id: teamId }, data: { leaderId: newLeaderId } });
    return team;
  });
  await notify(newLeaderId, { type: "TEAM", title: `You now lead ${team.name}`, link: `/teams/${teamId}` });
}

// ── Join link ─────────────────────────────────────────────────────────

/** Makes a new join link for the team; any earlier link stops working. */
export async function createJoinLink(user: CurrentUser, teamId: string) {
  const team = await loadTeam(teamId);
  assertLeader(team, user);
  assertTeamsOpen(team.hackathon);
  const joinCode = randomCode(16);
  await prisma.team.update({ where: { id: teamId }, data: { joinCode } });
  return joinCode;
}

export async function removeJoinLink(user: CurrentUser, teamId: string) {
  assertLeader(await loadTeam(teamId), user);
  await prisma.team.update({ where: { id: teamId }, data: { joinCode: null } });
}

/** The current join code, for the team's leader only. */
export async function getJoinCode(user: CurrentUser, teamId: string) {
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { joinCode: true, leaderId: true } });
  return team && (team.leaderId === user.id || user.role === "ADMIN") ? team.joinCode : null;
}

/** What someone holding a join link sees before joining. Null when the link doesn't work (any more). */
export async function findTeamByJoinCode(code: string) {
  return prisma.team.findUnique({
    where: { joinCode: code.trim().toUpperCase().slice(0, 40) },
    select: {
      id: true,
      name: true,
      _count: { select: { members: true, invitations: { where: { status: "PENDING" } } } },
      hackathon: {
        select: {
          id: true, slug: true, title: true, status: true, maxTeamSize: true, requireApproval: true, requirePhone: true, registrationQuestions: true,
          submissionDeadline: true, registrationOpensAt: true, registrationClosesAt: true, startsAt: true, endsAt: true,
        },
      },
    },
  });
}

/** Joins a team through its link, registering the person for the event first if they aren't yet. */
export async function joinByCode(user: CurrentUser, code: string, signUp: SignUpInput) {
  if (user.role !== "PARTICIPANT") throw forbidden("Only participant accounts can join a team.");
  const found = await findTeamByJoinCode(code);
  const gone = () => notFound("This join link doesn't work any more. Ask the team leader for a new one.");
  if (!found) throw gone();
  return locked(eventLock(found.hackathon.id), async (tx) => {
    const team = await tx.team.findFirst({
      // Checked again here: the leader may have turned the link off a moment ago.
      where: { id: found.id, joinCode: code.trim().toUpperCase() },
      include: { hackathon: true, members: true, invitations: { where: { status: "PENDING" } } },
    });
    if (!team) throw gone();
    const h = team.hackathon;
    assertTeamsOpen(h);
    if (team.members.some((m) => m.userId === user.id)) throw conflict("You're already on this team.");
    // A pending invite holds a seat, unless it's this person's own.
    const held = team.invitations.filter((i) => i.invitedUserId !== user.id).length;
    if (team.members.length + held >= h.maxTeamSize) throw badRequest("This team is already full.");

    const reg = await tx.registration.findUnique({ where: { hackathonId_userId: { hackathonId: h.id, userId: user.id } } });
    let made: Awaited<ReturnType<typeof registerTx>> | null = null;
    if (!reg || reg.status === "CANCELLED") {
      made = await registerTx(tx, user, h, signUp);
      // Undoes the registration too: joining the waitlist is a choice to make on the event page.
      if (made.status === "WAITLISTED") throw badRequest("This event is full, so you can't join a team yet. You can join the waitlist on the event page.");
    }
    await assertEligible(tx, user.id, h);
    await tx.teamMember.create({ data: { teamId: team.id, userId: user.id, hackathonId: h.id } });
    await tx.teamInvitation.updateMany({
      where: { invitedUserId: user.id, status: "PENDING", team: h.allowMultipleTeams ? { id: team.id } : { hackathonId: h.id } },
      data: { status: "CANCELLED", respondedAt: new Date() },
    });
    if (made) await confirmRegistration(tx, user, h, made.status);
    await notify(team.members.map((m) => m.userId), { type: "TEAM", title: `${user.name} joined ${team.name}`, body: "They used your team's join link.", link: `/teams/${team.id}` }, tx);
    return { teamId: team.id };
  });
}

// ── Extra time ────────────────────────────────────────────────────────

const MAX_EXTRA_MS = 7 * 24 * 60 * 60 * 1000;

/** Lets one team submit after the event's deadline. Null takes the extra time back. */
export async function setExtraTime(actor: CurrentUser, teamId: string, until: Date | null) {
  const team = await loadTeam(teamId);
  const h = team.hackathon;
  if (until) {
    if (h.status !== "PUBLISHED") throw badRequest("The hackathon isn't active.");
    if (h.resultsPublishedAt) throw badRequest("Results are already published. Unpublish them before giving extra time.");
    if (until <= h.submissionDeadline) throw badRequest("Pick a time after the event's submission deadline.");
    if (until <= new Date()) throw badRequest("Pick a time in the future.");
    if (until.getTime() - h.submissionDeadline.getTime() > MAX_EXTRA_MS) throw badRequest("Extra time can be at most 7 days after the deadline.");
  }
  await prisma.$transaction([
    prisma.team.update({ where: { id: teamId }, data: { extendedUntil: until } }),
    // Reminders already sent were for the old deadline, so send them again for the new one.
    prisma.submissionReminder.deleteMany({ where: { teamId } }),
  ]);
  await notify(team.members.map((m) => m.userId), {
    type: "SUBMISSION",
    title: until ? `${team.name} has extra time to submit` : `Extra time for ${team.name} was removed`,
    body: until ? "An organiser moved your team's deadline. The new time is on your submission page." : "The event's normal submission deadline applies again.",
    link: `/teams/${teamId}/submission`,
    email: true,
  });
  await audit(actor.id, "team.extra-time", "Team", teamId, { until });
}

// ── Reads ─────────────────────────────────────────────────────────────

const memberInclude = {
  members: {
    orderBy: { joinedAt: "asc" as const },
    include: { user: { select: { id: true, name: true, email: true, skills: true, githubUrl: true } } },
  },
};

export async function getTeam(teamId: string, viewer: CurrentUser) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: {
      ...memberInclude,
      hackathon: true,
      track: true,
      submission: { select: { id: true, status: true, title: true, submittedAt: true, updatedAt: true } },
      invitations: {
        where: { status: "PENDING" },
        // No email: someone invited from the suggestions was promised it stays hidden.
        include: { invitedUser: { select: { name: true } } },
      },
    },
  });
  if (!team) throw notFound("Team not found.");
  const isMember = team.members.some((m) => m.userId === viewer.id);
  if (!isMember && viewer.role !== "ADMIN") throw forbidden("You aren't on this team.");
  return { team, isMember, isLeader: team.leaderId === viewer.id };
}

export async function listMyTeams(userId: string) {
  return prisma.team.findMany({
    where: { members: { some: { userId } } },
    orderBy: { createdAt: "desc" },
    include: {
      ...memberInclude,
      hackathon: { select: { id: true, title: true, slug: true, maxTeamSize: true, minTeamSize: true, submissionDeadline: true, status: true } },
      submission: { select: { status: true } },
    },
  });
}

export async function listMyInvitations(userId: string) {
  return prisma.teamInvitation.findMany({
    where: { invitedUserId: userId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    include: {
      invitedBy: { select: { name: true } },
      team: { include: { hackathon: { select: { title: true } }, _count: { select: { members: true } } } },
    },
  });
}

/** Teams that advertise open spots, so solo participants can find one. */
export async function listOpenTeams(hackathonId: string) {
  return prisma.team.findMany({
    where: { hackathonId, lookingForMembers: true },
    include: { members: { select: { user: { select: { skills: true } } } }, track: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/** A solo participant asks to join a team that's looking for members. The leader then sends an invite. */
export async function requestToJoin(user: CurrentUser, teamId: string) {
  const team = await loadTeam(teamId);
  if (!team.lookingForMembers) throw badRequest("This team isn't looking for members.");
  if (team.members.some((m) => m.userId === user.id)) throw conflict("You're already on this team.");
  if (team.members.length >= team.hackathon.maxTeamSize) throw badRequest("This team is full.");
  await prisma.$transaction(async (tx) => assertEligible(tx, user.id, team.hackathon));
  await notify(team.leaderId, {
    type: "TEAM",
    title: `${user.name} wants to join ${team.name}`,
    body: `Invite them from your team page using ${user.email}.`,
    link: `/teams/${team.id}`,
  });
}
