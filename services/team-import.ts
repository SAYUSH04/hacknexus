import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import type { Prisma, RegistrationStatus } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { checkInCode, randomCode, tempPassword } from "@/lib/codes";
import type { CurrentUser } from "@/lib/auth/session";
import { readAnswers } from "@/lib/registration-questions";
import { sheetCsvUrl, type Table } from "@/lib/spreadsheet";
import { guessColumns, nameKey, readAnswer, TARGET_PATTERN, type ColumnTarget, type FormPerson } from "@/lib/team-form";
import { eventLock, locked } from "@/lib/tx";
import type { adminMemberSchema, importPlanSchema, importTeamsSchema } from "@/lib/validations/team-import";
import { notify } from "./notifications";
import { GENERATED_LOGIN_DOMAIN, isGeneratedLogin } from "./staff-accounts";

/**
 * Registering teams from a Google Form's answers. One answer is one team: a
 * leader and their members. Forms often don't ask for a team name, so those
 * teams get a stand-in ("Team 07") that an admin or the leader changes later.
 */

type Plan = z.infer<typeof importPlanSchema>;
type Db = Prisma.TransactionClient;
export const HOLDS_SEAT: RegistrationStatus[] = ["PENDING", "APPROVED"];
const TEMP_BCRYPT_ROUNDS = 10;

export type PreviewTeam = {
  /** Position in the sheet's answers, from 0. */
  row: number;
  /** ready: can be registered. done: already here. blocked: needs fixing in the sheet first. */
  state: "ready" | "done" | "blocked";
  teamName: string | null;
  people: (FormPerson & { hasAccount: boolean })[];
  /** People who don't hold a seat in the event yet. */
  newSeats: number;
  messages: string[];
  /** Looks like a team that is already here, so it isn't ticked until an admin says it's a different one. */
  repeat: boolean;
};
type PlannedTeam = PreviewTeam & { importKey: string; notes: { q: string; a: string }[] };

export async function importableEvent(db: Db, hackathonId: string) {
  const h = await db.hackathon.findUnique({ where: { id: hackathonId } });
  if (!h) throw notFound("Hackathon not found.");
  if (h.status === "ARCHIVED") throw badRequest("This hackathon is archived.");
  if (new Date() > h.submissionDeadline) throw badRequest("Teams are locked after the submission deadline. Move the deadline in Details to add more.");
  return h;
}

/** The same answer always gives the same key, so importing a sheet again only adds new teams. */
function keyOf(hackathonId: string, people: FormPerson[]) {
  const lead = people[0]!;
  const who = lead.email || lead.phone.replace(/\D/g, "") || people.map((p) => nameKey(p.name)).join("|");
  return createHash("sha256").update(`${hackathonId}:${who}`).digest("base64url");
}

/** What would happen to every answer. Reads only; the preview and the import share it. */
async function planTeams(db: Db, hackathonId: string, plan: Plan) {
  const h = await importableEvent(db, hackathonId);
  const answers = plan.rows.map((row) => readAnswer(plan.headers, row, plan.columns));
  const emails = [...new Set(answers.flatMap((a) => a.people.map((p) => p.email)).filter(Boolean))];
  const [users, teams, seats] = await Promise.all([
    db.user.findMany({
      where: { email: { in: emails } },
      select: {
        id: true, email: true, role: true, isActive: true,
        registrations: { where: { hackathonId }, select: { status: true } },
        teamMemberships: { where: { hackathonId }, select: { role: true, team: { select: { name: true } } } },
      },
    }),
    db.team.findMany({ where: { hackathonId }, select: { name: true, importKey: true, leader: { select: { name: true, email: true } } } }),
    db.registration.count({ where: { hackathonId, status: { in: HOLDS_SEAT } } }),
  ]);
  const userByEmail = new Map(users.map((u) => [u.email, u]));
  const doneKeys = new Map(teams.filter((t) => t.importKey).map((t) => [t.importKey!, t.name]));
  const names = new Set(teams.map((t) => t.name.toLowerCase()));
  // Teams that didn't come from a form: made with "Create team logins", or by participants on the site.
  const madeHere = new Map(teams.filter((t) => !t.importKey && nameKey(t.name)).map((t) => [nameKey(t.name), t.name]));

  const keys = answers.map((a) => (a.people[0]?.name ? keyOf(hackathonId, a.people) : ""));
  const claimed = new Map<string, number>(); // email → answer that already uses it
  const out: PlannedTeam[] = [];
  answers.forEach((a, row) => {
    const messages = [...a.warnings];
    const people = a.people.map((p) => ({ ...p, hasAccount: userByEmail.has(p.email) }));
    const team: PlannedTeam = { row, state: "ready", teamName: null, people, newSeats: 0, messages, repeat: false, importKey: keys[row]!, notes: a.notes };
    out.push(team);
    const stop = (state: "done" | "blocked", why: string) => {
      team.state = state;
      messages.push(why);
    };

    const lead = people[0];
    if (!lead?.name) return stop("blocked", "There's no leader name in this answer.");
    const existing = doneKeys.get(team.importKey);
    if (existing) return stop("done", `Already registered as ${existing}.`);
    const leadsTeam = userByEmail.get(lead.email)?.teamMemberships.find((m) => m.role === "LEADER");
    if (leadsTeam && !h.allowMultipleTeams) return stop("done", `Already registered as ${leadsTeam.team.name}.`);
    // Someone who answered twice was usually fixing a mistake: use their last answer.
    const later = keys.lastIndexOf(team.importKey);
    if (later > row) return stop("done", `${lead.name} answered again further down. That later answer (row ${later + 2}) is used.`);

    const sameName = madeHere.get(nameKey(a.teamName));
    if (sameName) return stop("blocked", `A team called ${sameName} is already here, and it didn't come from the form. If it's the same team, there's nothing to do. If it isn't, change one of the names first.`);

    if (people.length > h.maxTeamSize) return stop("blocked", `${people.length} people, but teams here can have at most ${h.maxTeamSize}. Raise the team size in Details if that's fine.`);
    for (const p of people) {
      if (p.name.length < 2) return stop("blocked", `"${p.name}" is too short to be a name.`);
      const u = userByEmail.get(p.email);
      if (!h.allowMultipleTeams) {
        const other = claimed.get(p.email);
        if (p.email && other !== undefined) return stop("blocked", `${p.name}'s email is also in row ${other + 2}.`);
        const on = u?.teamMemberships[0];
        if (on) return stop("blocked", `${p.name} is already on ${on.team.name}.`);
      }
      if (u && u.role !== "PARTICIPANT") return stop("blocked", `${p.name}'s email belongs to a staff account.`);
      if (u && !u.isActive) return stop("blocked", `${p.name}'s account is switched off.`);
      if (u?.registrations[0]?.status === "REJECTED") return stop("blocked", `${p.name}'s registration was rejected earlier.`);
    }
    for (const p of people) {
      if (p.email) claimed.set(p.email, row);
      if (!HOLDS_SEAT.includes(userByEmail.get(p.email)?.registrations[0]?.status as RegistrationStatus)) team.newSeats++;
    }

    // Two real emails tell namesakes apart. A made-up login on either side can't.
    const namesake = teams.find((t) => (!lead.email || isGeneratedLogin(t.leader.email)) && nameKey(t.leader.name) === nameKey(lead.name));
    if (namesake) {
      team.repeat = true;
      messages.push(`Someone called ${lead.name} already leads ${namesake.name}, so this row isn't ticked. Tick it only if this is a different person.`);
    }
    if (people.length < h.minTeamSize) messages.push(`Only ${people.length} of at least ${h.minTeamSize} people. They can register, but can't submit until they have enough.`);
    const wanted = a.teamName.replace(/[^\p{L}\p{N} _.'&-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 50).trim();
    if (wanted.length < 2) {
      if (a.teamName) messages.push(`"${a.teamName}" can't be used as a team name, so they get a stand-in.`);
    } else if (names.has(wanted.toLowerCase())) {
      messages.push(`The name "${wanted}" is taken, so they get a stand-in.`);
    } else {
      if (wanted !== a.teamName) messages.push(`Team name shortened to letters and numbers: "${wanted}".`);
      names.add(wanted.toLowerCase());
      team.teamName = wanted;
    }
  });
  return { h, teams: out, seatsLeft: h.maxParticipants == null ? null : Math.max(0, h.maxParticipants - seats), names, userByEmail };
}

/** First look at a sheet: what each column seems to hold, or what was chosen last time. */
export async function describeSheet(hackathonId: string, table: Table) {
  await importableEvent(prisma, hackathonId);
  const saved = await prisma.formImport.findUnique({ where: { hackathonId } });
  const remembered = (saved?.columns ?? {}) as Record<string, string>;
  const guess = guessColumns(table.headers);
  // Repeated headings can't be told apart by name, so only reuse the choices when every heading is unique and known.
  const known = new Set(table.headers).size === table.headers.length && table.headers.every((h) => TARGET_PATTERN.test(remembered[h] ?? ""));
  return { ...table, columns: known ? table.headers.map((h) => remembered[h] as ColumnTarget) : guess };
}

export async function previewImport(hackathonId: string, plan: Plan) {
  const { teams, seatsLeft } = await planTeams(prisma, hackathonId, plan);
  return { seatsLeft, teams: teams.map(({ row, state, teamName, people, newSeats, messages, repeat }): PreviewTeam => ({ row, state, teamName, people, newSeats, messages, repeat })) };
}

export async function importTeams(actor: CurrentUser, hackathonId: string, input: z.infer<typeof importTeamsSchema>) {
  if (input.sheetUrl) sheetCsvUrl(input.sheetUrl); // refuses anything but a Google Sheet
  // New accounts can't be signed in to until an admin issues login details, so
  // they share the hash of a random secret nobody ever sees.
  const unusable = await bcrypt.hash(randomBytes(32).toString("base64url"), TEMP_BCRYPT_ROUNDS);
  const status: RegistrationStatus = input.approve ? "APPROVED" : "PENDING";

  const result = await locked(eventLock(hackathonId), async (tx) => {
    // Planned again inside the lock: someone may have registered since the preview.
    const { h, teams, seatsLeft, names, userByEmail } = await planTeams(tx, hackathonId, input.plan);
    const picked = new Set(input.pick);
    const chosen = teams.filter((t) => picked.has(t.row));
    const go = chosen.filter((t) => t.state === "ready");
    if (go.length === 0) throw badRequest("None of those teams can be registered. Look at the notes next to them.");
    const seats = go.reduce((n, t) => n + t.newSeats, 0);
    if (seatsLeft !== null && seats > seatsLeft) {
      throw badRequest(`These teams need ${seats} seats, but the event has ${seatsLeft} left. Raise the limit in Details or pick fewer teams.`);
    }

    // Accounts. People without an email get a made-up login, like staff do.
    const people = go.flatMap((t) => t.people.map((p, i) => ({ ...p, team: t, isLeader: i === 0, login: p.email || generatedLogin() })));
    const logins = [...new Set(people.map((p) => p.login))].filter((l) => !userByEmail.has(l));
    const created = await tx.user.createManyAndReturn({
      data: logins.map((email) => {
        const p = people.find((x) => x.login === email)!;
        return { name: p.name, email, organization: p.organization || null, password: unusable, role: "PARTICIPANT" as const, mustChangePassword: true };
      }),
      select: { id: true, email: true },
    });
    const idOf = new Map([...userByEmail.values(), ...created].map((u) => [u.email, u.id]));

    // Registrations. Anyone already pending, waitlisted or cancelled is brought up to date.
    const userIds = [...new Set(people.map((p) => idOf.get(p.login)!))];
    const decided = { status, decidedById: input.approve ? actor.id : null, decidedAt: input.approve ? new Date() : null, decisionNote: "Registered from the Google Form" };
    const before = await tx.registration.findMany({ where: { hackathonId, userId: { in: userIds } }, select: { id: true, userId: true, status: true, phone: true, formAnswers: true } });
    const regOf = new Map(before.map((r) => [r.userId, r]));
    const seen = new Set<string>();
    const fresh: Prisma.RegistrationCreateManyInput[] = [];
    for (const p of people) {
      const userId = idOf.get(p.login)!;
      if (seen.has(userId)) continue;
      seen.add(userId);
      const details = { phone: p.phone || null, formAnswers: p.isLeader && p.team.notes.length ? p.team.notes : undefined };
      const old = regOf.get(userId);
      if (!old) fresh.push({ ...decided, ...details, hackathonId, userId, checkInCode: checkInCode() });
      else {
        const keep = old.status === "APPROVED" || (old.status === "PENDING" && !input.approve);
        // What they answered when they signed up here stays; the form's answers join it.
        const answered = readAnswers(old.formAnswers);
        const added = details.formAnswers?.filter((n) => !answered.some((x) => x.q === n.q));
        await tx.registration.update({ where: { id: old.id }, data: { ...(keep ? {} : decided), phone: old.phone ?? details.phone, formAnswers: added?.length ? [...answered, ...added] : undefined } });
      }
    }
    await tx.registration.createMany({ data: fresh });

    // Teams, with a stand-in name where the form had none.
    let next = 1;
    const standIn = () => {
      for (;;) {
        const name = `Team ${String(next++).padStart(2, "0")}`;
        if (!names.has(name.toLowerCase())) return name;
      }
    };
    const rows = go.map((t) => ({ team: t, name: t.teamName ?? standIn(), leaderId: idOf.get(people.find((p) => p.team === t)!.login)! }));
    const made = await tx.team.createManyAndReturn({
      data: rows.map((r) => ({ hackathonId, name: r.name, needsName: !r.team.teamName, leaderId: r.leaderId, importKey: r.team.importKey })),
      select: { id: true, name: true },
    });
    const teamId = new Map(made.map((t) => [t.name, t.id]));
    const joinedAt = Date.now();
    await tx.teamMember.createMany({
      data: rows.flatMap((r) =>
        people
          .filter((p) => p.team === r.team)
          // Members are listed by the time they joined, so keep the form's order.
          .map((p, i) => ({ teamId: teamId.get(r.name)!, hackathonId, userId: idOf.get(p.login)!, role: p.isLeader ? ("LEADER" as const) : ("MEMBER" as const), joinedAt: new Date(joinedAt + i) })),
      ),
    });
    if (!h.allowMultipleTeams) {
      await tx.teamInvitation.updateMany({ where: { invitedUserId: { in: userIds }, status: "PENDING", team: { hackathonId } }, data: { status: "CANCELLED", respondedAt: new Date() } });
    }

    const columns = Object.fromEntries(input.plan.headers.map((head, i) => [head, input.plan.columns[i]!]));
    const link = input.sheetUrl ? { sheetUrl: input.sheetUrl } : {};
    await tx.formImport.upsert({ where: { hackathonId }, create: { hackathonId, columns, lastImportAt: new Date(), ...link }, update: { columns, lastImportAt: new Date(), ...link } });

    // In the app only. No emails: people who filled in a form may not expect one from here.
    await notify(userIds, { type: "REGISTRATION", title: `You're registered for ${h.title}`, body: "An organiser added you from the sign-up form. Your QR pass is on the event page.", link: `/hackathons/${h.slug}` }, tx);
    return { teams: made, people: userIds.length, needNames: rows.filter((r) => !r.team.teamName).length, skipped: chosen.length - go.length };
  });

  await audit(actor.id, "teams.import", "Hackathon", hackathonId, { teams: result.teams.length, people: result.people, from: input.sheetUrl ? "google_sheet" : "file" });
  return result;
}

export const generatedLogin = () => `member-${randomCode(8).toLowerCase()}@${GENERATED_LOGIN_DOMAIN}`;

export async function forgetSheet(actor: CurrentUser, hackathonId: string) {
  await prisma.formImport.updateMany({ where: { hackathonId }, data: { sheetUrl: null } });
  await audit(actor.id, "teams.import_unlink", "Hackathon", hackathonId);
}

/**
 * New temporary passwords for the members of these teams who have never chosen
 * their own, or only for the leader where a team has one login. Anyone who already signs in keeps their password and is left out.
 */
export async function issueTeamLogins(actor: CurrentUser, hackathonId: string, teamIds: string[], who?: "lead" | "everyone") {
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { id: true, title: true, slug: true } });
  if (!h) throw notFound("Hackathon not found.");
  if (who) await prisma.team.updateMany({ where: { hackathonId, id: { in: teamIds } }, data: { oneLogin: who === "lead" } });
  const members = await prisma.teamMember.findMany({
    where: { hackathonId, teamId: { in: teamIds }, OR: [{ team: { oneLogin: false } }, { role: "LEADER" }] },
    orderBy: [{ team: { name: "asc" } }, { joinedAt: "asc" }],
    select: { team: { select: { name: true } }, user: { select: { id: true, name: true, email: true, role: true, isActive: true, mustChangePassword: true } } },
  });
  const waiting = members.filter((m) => m.user.mustChangePassword && m.user.isActive && m.user.role === "PARTICIPANT");
  const credentials = [];
  for (const m of new Map(waiting.map((w) => [w.user.id, w])).values()) {
    const password = tempPassword();
    const hash = await bcrypt.hash(password, TEMP_BCRYPT_ROUNDS);
    // Checked again on write: they may have chosen a password a moment ago.
    const done = await prisma.user.updateMany({ where: { id: m.user.id, mustChangePassword: true, role: "PARTICIPANT" }, data: { password: hash, passwordChangedAt: new Date() } });
    if (done.count) credentials.push({ id: m.user.id, name: m.user.name, email: m.user.email, password, role: "PARTICIPANT" as const, team: m.team.name });
  }
  if (credentials.length) await audit(actor.id, "teams.issue_logins", "Hackathon", hackathonId, { teamIds, accounts: credentials.length });
  return { credentials, hackathon: h, alreadyIn: members.length - waiting.length };
}

// ── Admin: filling in and correcting teams ────────────────────────────

export async function listTeamsForAdmin(hackathonId: string) {
  const teams = await prisma.team.findMany({
    where: { hackathonId },
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    select: {
      id: true, name: true, needsName: true, trackId: true, lookingForMembers: true, leaderId: true, extendedUntil: true, oneLogin: true,
      track: { select: { name: true } },
      submission: { select: { status: true, title: true } },
      members: {
        orderBy: { joinedAt: "asc" },
        select: {
          role: true,
          user: {
            select: {
              id: true, name: true, email: true, organization: true, mustChangePassword: true,
              registrations: { where: { hackathonId }, select: { status: true, phone: true, formAnswers: true } },
            },
          },
        },
      },
    },
  });
  return teams.map(({ members, track, ...t }) => ({
    ...t,
    track: track?.name ?? null,
    members: members.map(({ role, user: { registrations: [reg], mustChangePassword, email, ...u } }) => ({
      ...u,
      email,
      noEmail: isGeneratedLogin(email),
      /** Their name and email can be corrected until they sign in and make the account their own. */
      editable: mustChangePassword,
      isLeader: role === "LEADER",
      status: reg?.status ?? null,
      phone: reg?.phone ?? null,
      answers: (reg?.formAnswers ?? []) as { q: string; a: string }[],
    })),
  }));
}
export type AdminTeam = Awaited<ReturnType<typeof listTeamsForAdmin>>[number];

async function teamForAdmin(db: Db, teamId: string) {
  const team = await db.team.findUnique({ where: { id: teamId }, include: { members: { select: { userId: true } } } });
  if (!team) throw notFound("Team not found.");
  return team;
}

export async function adminUpdateTeam(actor: CurrentUser, teamId: string, input: { name?: string; trackId?: string | null }) {
  const { hackathonId } = await teamForAdmin(prisma, teamId);
  const team = await locked(eventLock(hackathonId), async (tx) => {
    const now = await teamForAdmin(tx, teamId);
    if (input.name && (await tx.team.findFirst({ where: { hackathonId, name: { equals: input.name, mode: "insensitive" }, NOT: { id: teamId } }, select: { id: true } }))) {
      throw conflict("A team with that name already exists in this hackathon.");
    }
    if (input.trackId && !(await tx.track.findFirst({ where: { id: input.trackId, hackathonId }, select: { id: true } }))) {
      throw badRequest("That track doesn't belong to this hackathon.");
    }
    const renamed = input.name !== undefined && input.name !== now.name;
    return tx.team.update({ where: { id: teamId }, data: { ...input, ...(renamed ? { needsName: false } : {}) }, select: { id: true, name: true, needsName: true, trackId: true } });
  });
  await audit(actor.id, "team.update", "Team", teamId, input);
  return team;
}

/** Adds someone to a team, making their account and registration when they have none. */
export async function adminAddMember(actor: CurrentUser, teamId: string, input: z.infer<typeof adminMemberSchema>) {
  const { hackathonId } = await teamForAdmin(prisma, teamId);
  const unusable = await bcrypt.hash(randomBytes(32).toString("base64url"), TEMP_BCRYPT_ROUNDS);
  const userId = await locked(eventLock(hackathonId), async (tx) => {
    const h = await importableEvent(tx, hackathonId);
    const team = await teamForAdmin(tx, teamId);
    if (team.members.length >= h.maxTeamSize) throw badRequest(`Teams here can have at most ${h.maxTeamSize} members.`);
    const found = input.email ? await tx.user.findUnique({ where: { email: input.email }, select: { id: true, name: true, role: true, isActive: true } }) : null;
    if (found && (found.role !== "PARTICIPANT" || !found.isActive)) throw badRequest("That email belongs to a staff account or one that's switched off.");
    if (found && team.members.some((m) => m.userId === found.id)) throw conflict(`${found.name} is already on this team.`);
    if (found && !h.allowMultipleTeams) {
      const other = await tx.teamMember.findFirst({ where: { hackathonId, userId: found.id }, select: { team: { select: { name: true } } } });
      if (other) throw conflict(`${found.name} is already on ${other.team.name}.`);
    }
    const reg = found ? await tx.registration.findUnique({ where: { hackathonId_userId: { hackathonId, userId: found.id } }, select: { id: true, status: true } }) : null;
    if (reg?.status === "REJECTED") throw badRequest("Their registration was rejected. Change that in Registrations first.");
    if (h.maxParticipants != null && !(reg && HOLDS_SEAT.includes(reg.status))) {
      const taken = await tx.registration.count({ where: { hackathonId, status: { in: HOLDS_SEAT } } });
      if (taken >= h.maxParticipants) throw badRequest(`The event is full (${h.maxParticipants} seats). Raise the limit in Details first.`);
    }
    const user =
      found ??
      (await tx.user.create({
        data: { name: input.name, email: input.email || generatedLogin(), organization: input.organization ?? null, password: unusable, role: "PARTICIPANT", mustChangePassword: true },
        select: { id: true },
      }));
    const data = { status: "APPROVED" as const, decidedById: actor.id, decidedAt: new Date(), decisionNote: "Added to a team by an organiser", ...(input.phone ? { phone: input.phone } : {}) };
    if (reg) await tx.registration.update({ where: { id: reg.id }, data });
    else await tx.registration.create({ data: { ...data, hackathonId, userId: user.id, checkInCode: checkInCode() } });
    await tx.teamMember.create({ data: { teamId, hackathonId, userId: user.id } });
    await notify(user.id, { type: "TEAM", title: `You were added to ${team.name}`, link: `/teams/${teamId}` }, tx);
    return user.id;
  });
  await audit(actor.id, "team.add_member", "Team", teamId, { userId });
  return { userId };
}

/** Corrects a member's details. Once they have signed in, only the phone number is the organisers' to change. */
export async function adminUpdateMember(actor: CurrentUser, teamId: string, userId: string, input: z.infer<typeof adminMemberSchema>) {
  const { hackathonId } = await teamForAdmin(prisma, teamId);
  await locked(eventLock(hackathonId), async (tx) => {
    const team = await teamForAdmin(tx, teamId);
    if (!team.members.some((m) => m.userId === userId)) throw notFound("That person isn't on this team.");
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, organization: true, mustChangePassword: true, role: true } });
    // Leaving the email blank keeps a made-up login as it is.
    const email = input.email || (isGeneratedLogin(user.email) ? user.email : "");
    if (!email) throw badRequest("An email can be changed, but not removed.");
    const changed = input.name !== user.name || email !== user.email || (input.organization ?? null) !== user.organization;
    if (changed) {
      if (!user.mustChangePassword || user.role !== "PARTICIPANT") throw badRequest(`${user.name} has signed in, so only they can change their name, email and college.`);
      if (email !== user.email && (await tx.user.findUnique({ where: { email }, select: { id: true } }))) {
        throw conflict("Someone already has an account with that email. Remove this member and add that person instead.");
      }
      // Conditional, in case they sign in and take over the account right now.
      const done = await tx.user.updateMany({ where: { id: userId, mustChangePassword: true }, data: { name: input.name, email, organization: input.organization ?? null } });
      if (!done.count) throw conflict("They just signed in. Reload the page.");
      // A reset link sent to the old address must not open the account any more.
      if (email !== user.email) await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    }
    await tx.registration.updateMany({ where: { hackathonId, userId }, data: { phone: input.phone ?? null } });
  });
  await audit(actor.id, "team.update_member", "Team", teamId, { userId });
}
