import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { checkInCode, randomCode, tempPassword } from "@/lib/codes";
import type { CurrentUser } from "@/lib/auth/session";
import { eventLock, locked } from "@/lib/tx";
import type { createTeamLoginsSchema } from "@/lib/validations/team-import";
import { GENERATED_LOGIN_DOMAIN, isGeneratedLogin } from "./staff-accounts";
import { generatedLogin, HOLDS_SEAT, importableEvent } from "./team-import";

/**
 * Teams with one login each. The organisers hand it to the team lead, who
 * names the team, lists teammates by name and submits for everyone. Teammates
 * still get a registration of their own, so check-in, meals and certificates
 * work per person.
 */

const TEMP_BCRYPT_ROUNDS = 10;

/**
 * True while a team lead is still called "Team 07 lead", because the organisers
 * had no name when they made the login. It would end up on the certificate, so
 * the first sign-in asks for the real one.
 */
export async function hasStandInName(user: { id: string; name: string }) {
  return / lead$/.test(user.name) && (await prisma.team.count({ where: { leaderId: user.id, oneLogin: true } })) > 0;
}

async function assertSeats(tx: Prisma.TransactionClient, h: { id: string; maxParticipants: number | null }, needed: number, full: string) {
  if (h.maxParticipants == null) return;
  const taken = await tx.registration.count({ where: { hackathonId: h.id, status: { in: HOLDS_SEAT } } });
  if (taken + needed > h.maxParticipants) throw badRequest(full);
}

/** Makes the teams and their leads' accounts. Returns the plain passwords exactly once. */
export async function createTeamLogins(actor: CurrentUser, hackathonId: string, input: z.infer<typeof createTeamLoginsSchema>) {
  const issued = await Promise.all(
    input.teams.map(async (t) => {
      const password = tempPassword();
      return { ...t, login: t.email || `team-${randomCode(6).toLowerCase()}@${GENERATED_LOGIN_DOMAIN}`, password, hash: await bcrypt.hash(password, TEMP_BCRYPT_ROUNDS) };
    }),
  );
  const repeated = (list: string[]) => list.find((v, i) => v && list.indexOf(v) !== i);
  const twiceEmail = repeated(issued.map((t) => t.email));
  if (twiceEmail) throw badRequest(`This email appears twice in the list: ${twiceEmail}`);
  const twiceName = repeated(issued.map((t) => t.name.toLowerCase()));
  if (twiceName) throw badRequest(`Two teams in the list are called "${twiceName}".`);

  const result = await locked(eventLock(hackathonId), async (tx) => {
    const h = await importableEvent(tx, hackathonId);
    await assertSeats(tx, h, issued.length, `The event doesn't have ${issued.length} seats left. Raise the limit in Details first.`);
    const taken = await tx.user.findMany({ where: { email: { in: issued.map((t) => t.login) } }, select: { email: true } });
    if (taken.length) throw conflict(`Already has an account: ${taken.map((u) => u.email).join(", ")}. Leave the email out to give that team a new login.`);
    const existing = await tx.team.findMany({ where: { hackathonId }, select: { name: true } });
    const names = new Set([...existing.map((t) => t.name.toLowerCase())]);
    const clash = issued.find((t) => t.name && names.has(t.name.toLowerCase()));
    if (clash) throw conflict(`There's already a team called "${clash.name}".`);
    issued.forEach((t) => t.name && names.add(t.name.toLowerCase()));

    let next = 1;
    const standIn = () => {
      for (;;) {
        const name = `Team ${String(next++).padStart(2, "0")}`;
        if (!names.has(name.toLowerCase())) return name;
      }
    };
    const rows = issued.map((t) => {
      const teamName = t.name || standIn();
      return { ...t, teamName, leadName: t.lead || `${teamName} lead` };
    });
    const users = await tx.user.createManyAndReturn({
      data: rows.map((r) => ({ name: r.leadName, email: r.login, password: r.hash, role: "PARTICIPANT" as const, mustChangePassword: true })),
      select: { id: true, email: true },
    });
    const idOf = new Map(users.map((u) => [u.email, u.id]));
    await tx.registration.createMany({
      data: users.map((u) => ({ hackathonId, userId: u.id, status: "APPROVED" as const, decidedById: actor.id, decidedAt: new Date(), decisionNote: "Team login made by an organiser", checkInCode: checkInCode() })),
    });
    const at = Date.now();
    const teams = await tx.team.createManyAndReturn({
      // A moment apart, so lists keep the order they were typed in.
      data: rows.map((r, i) => ({ hackathonId, name: r.teamName, needsName: !r.name, leaderId: idOf.get(r.login)!, oneLogin: true, createdAt: new Date(at + i) })),
      select: { id: true, leaderId: true },
    });
    await tx.teamMember.createMany({ data: teams.map((t) => ({ teamId: t.id, hackathonId, userId: t.leaderId, role: "LEADER" as const })) });
    return {
      hackathon: { id: h.id, title: h.title, slug: h.slug },
      credentials: rows.map((r) => ({ id: idOf.get(r.login)!, name: r.leadName, email: r.login, password: r.password, role: "PARTICIPANT" as const, team: r.teamName })),
    };
  });
  await audit(actor.id, "teams.create_logins", "Hackathon", hackathonId, { teams: result.credentials.length });
  return result;
}

/** The lead of a one-login team adds a teammate by name. The teammate gets a pass, but no login. */
export async function addTeammate(user: CurrentUser, teamId: string, name: string) {
  const found = await prisma.team.findUnique({ where: { id: teamId }, select: { hackathonId: true } });
  if (!found) throw notFound("Team not found.");
  const { hackathonId } = found;
  // Nobody ever sees this secret, so the account can't be signed in to.
  const unusable = await bcrypt.hash(randomBytes(32).toString("base64url"), TEMP_BCRYPT_ROUNDS);
  return locked(eventLock(hackathonId), async (tx) => {
    const team = await tx.team.findUnique({ where: { id: teamId }, include: { hackathon: true, members: { select: { user: { select: { name: true } } } }, _count: { select: { invitations: { where: { status: "PENDING" } } } } } });
    if (!team) throw notFound("Team not found.");
    if (team.leaderId !== user.id) throw forbidden("Only the team leader can do that.");
    if (!team.oneLogin) throw forbidden("Teammates join this team with their own accounts. Send them your join link.");
    const h = team.hackathon;
    if (h.status !== "PUBLISHED") throw badRequest("This hackathon isn't accepting team changes.");
    if (new Date() > h.submissionDeadline) throw badRequest("Teams are locked after the submission deadline.");
    if (team.members.length + team._count.invitations >= h.maxTeamSize) throw badRequest(`Teams here can have at most ${h.maxTeamSize} members.`);
    if (team.members.some((m) => m.user.name.toLowerCase() === name.toLowerCase())) throw conflict(`${name} is already on your team.`);
    await assertSeats(tx, h, 1, "The event is full. Ask an organiser.");
    const mate = await tx.user.create({ data: { name, email: generatedLogin(), password: unusable, role: "PARTICIPANT", mustChangePassword: true, lookingForTeam: false }, select: { id: true } });
    await tx.registration.create({ data: { hackathonId, userId: mate.id, status: "APPROVED", decidedAt: new Date(), decisionNote: "Added by their team lead", checkInCode: checkInCode() } });
    await tx.teamMember.create({ data: { teamId, hackathonId, userId: mate.id } });
    return { userId: mate.id };
  });
}

/** Frees the seat of someone a team lead took off the team, if they were only ever a name on it. */
export async function dropNamedRegistration(tx: Prisma.TransactionClient, hackathonId: string, userId: string) {
  const u = await tx.user.findUnique({ where: { id: userId }, select: { email: true, mustChangePassword: true } });
  if (!u?.mustChangePassword || !isGeneratedLogin(u.email)) return;
  await tx.registration.updateMany({ where: { hackathonId, userId }, data: { status: "CANCELLED" } });
}

/**
 * The QR codes a team's lead may hold: their own and, on a one-login team, those of
 * teammates. Someone who signs in for themselves keeps their pass to themselves.
 */
export async function passesHeldByLead(teamId: string, oneLogin?: boolean) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { hackathonId: true, leaderId: true, oneLogin: true, members: { orderBy: { joinedAt: "asc" }, select: { user: { select: { id: true, name: true, mustChangePassword: true } } } } },
  });
  if (!team) return [];
  const people = team.members.map((m) => m.user).filter((u) => u.id === team.leaderId || ((oneLogin ?? team.oneLogin) && u.mustChangePassword));
  const regs = await prisma.registration.findMany({ where: { hackathonId: team.hackathonId, status: "APPROVED", userId: { in: people.map((p) => p.id) } }, select: { userId: true, checkInCode: true } });
  const code = new Map(regs.map((r) => [r.userId, r.checkInCode]));
  return people.flatMap((p) => (code.has(p.id) ? [{ id: p.id, name: p.name, code: code.get(p.id)! }] : []));
}

/** Everyone's QR code on a one-login team, for its leader: teammates have no login to open their own. */
export async function teamPasses(user: CurrentUser, teamId: string) {
  const runsIt = await prisma.team.count({ where: { id: teamId, leaderId: user.id, oneLogin: true } });
  return runsIt ? passesHeldByLead(teamId) : [];
}
