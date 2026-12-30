import { createHash } from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { tempPassword } from "@/lib/codes";
import { emailEnabled, isRealMailbox, sendEmails, type Email } from "@/lib/email";
import { badRequest, notFound } from "@/lib/errors";
import { renderPassesPdf } from "@/lib/passes-pdf";
import { slugify } from "@/lib/utils";
import type { CurrentUser } from "@/lib/auth/session";
import { passesHeldByLead } from "./team-logins";

/**
 * Before the event, each team lead gets one email: how to sign in, and a PDF with
 * the team's entry passes. A lead who already chose a password only gets the passes.
 */

const TEMP_BCRYPT_ROUNDS = 10;
const ACTION = "team.email_lead";
/** What one event asks of its teams on arrival, by hackathon ID. There is no field for this in Details. */
const ARRIVAL: Record<string, string> = { "npm-run-build": "Registration starts at 8:15 am, so please reach the venue by then." };

export type LeadEmailResult = { teamId: string; state: "sent" | "no-email" | "failed"; error?: string };

/** Tells whether the address has changed since, without writing addresses into the audit log. */
const fingerprint = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("base64url").slice(0, 16);

/** When each team's current lead was last emailed. Correcting the address or changing the lead starts over. */
export async function leadsEmailed(hackathonId: string): Promise<Record<string, string>> {
  const teams = await prisma.team.findMany({ where: { hackathonId }, select: { id: true, leader: { select: { email: true } } } });
  const log = await prisma.auditLog.findMany({
    where: { action: ACTION, entityType: "Team", entityId: { in: teams.map((t) => t.id) } },
    orderBy: { createdAt: "asc" },
    select: { entityId: true, createdAt: true, metadata: true },
  });
  const now = new Map(teams.map((t) => [t.id, fingerprint(t.leader.email)]));
  return Object.fromEntries(log.filter((l) => (l.metadata as { to?: string } | null)?.to === now.get(l.entityId!)).map((l) => [l.entityId!, l.createdAt.toISOString()]));
}

/** The passes a team's lead holds, for an organiser to send another way. */
export async function passesPdf(teamId: string) {
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { name: true, hackathon: { select: { title: true, startsAt: true, endsAt: true, location: true, mode: true } } } });
  if (!team) throw notFound("Team not found.");
  const passes = await passesHeldByLead(teamId, true);
  if (!passes.length) throw badRequest("Nobody on this team has an approved registration yet, so there are no passes.");
  return { bytes: await renderPassesPdf({ event: team.hackathon, team: team.name, passes }), filename: `passes-${slugify(team.name) || "team"}.pdf` };
}

export async function emailTeamLeads(actor: CurrentUser, hackathonId: string, teamIds: string[], site: string): Promise<LeadEmailResult[]> {
  if (!emailEnabled()) throw badRequest("Email isn't set up on this site yet, so nothing was sent.");
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { title: true, slug: true, startsAt: true, endsAt: true, location: true, mode: true, status: true } });
  if (!h) throw notFound("Hackathon not found.");
  if (h.status !== "PUBLISHED") throw badRequest("Publish the event first. Leads can't use their login before that.");
  const teams = await prisma.team.findMany({
    where: { hackathonId, id: { in: teamIds } },
    select: {
      id: true, name: true, needsName: true, oneLogin: true, leaderId: true,
      leader: { select: { name: true, email: true, role: true, isActive: true, mustChangePassword: true } },
      members: { select: { userId: true, user: { select: { mustChangePassword: true } } } },
    },
  });
  const when = h.startsAt.toLocaleString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

  const results: LeadEmailResult[] = [];
  const ready = [];
  for (const t of teams) {
    if (!t.leader.isActive || t.leader.role !== "PARTICIPANT") results.push({ teamId: t.id, state: "failed", error: "The lead's account is switched off or belongs to staff." });
    else if (!isRealMailbox(t.leader.email)) results.push({ teamId: t.id, state: "no-email", error: "That address isn't a real mailbox." });
    else {
      // Where a teammate already signs in for themselves, the team stays as it is.
      const oneLogin = t.oneLogin || (t.leader.mustChangePassword && t.members.every((m) => m.userId === t.leaderId || m.user.mustChangePassword));
      const password = t.leader.mustChangePassword ? tempPassword() : null;
      const passes = await passesHeldByLead(t.id, oneLogin);
      const email: Email = {
        to: t.leader.email,
        subject: `${h.title}: ${t.needsName ? "your team" : t.name} is in! Your ${password ? "login and " : ""}entry passes`,
        text: message({ event: h.title, details: `${site}/hackathons/${h.slug}`, when, place: h.location, arrival: ARRIVAL[h.slug], site, team: t, oneLogin, password, passes: passes.map((p) => p.name) }),
        attachments: passes.length ? [{ filename: `passes-${slugify(t.name) || "team"}.pdf`, content: await renderPassesPdf({ event: h, team: t.name, passes }), contentType: "application/pdf" }] : undefined,
      };
      ready.push({ team: t, oneLogin, email, hash: password ? await bcrypt.hash(password, TEMP_BCRYPT_ROUNDS) : null });
    }
  }

  const sent = await sendEmails(ready.map((r) => r.email));
  for (const [i, { team, oneLogin, hash }] of ready.entries()) {
    const { delivered, error } = sent[i]!;
    // Saved only once the email is on its way, so a failed one never breaks the login they already have.
    if (!delivered) {
      results.push({ teamId: team.id, state: "failed", error });
      continue;
    }
    try {
      if (oneLogin !== team.oneLogin) await prisma.team.update({ where: { id: team.id }, data: { oneLogin } });
      // Conditional: they may have chosen their own password a moment ago, and that one stays.
      if (hash) await prisma.user.updateMany({ where: { id: team.leaderId, mustChangePassword: true, role: "PARTICIPANT" }, data: { password: hash, passwordChangedAt: new Date() } });
    } catch (e) {
      console.error("[team-emails] couldn't save the emailed login", e);
      results.push({ teamId: team.id, state: "failed", error: "The email went out, but its password couldn't be saved. Send it again." });
      continue;
    }
    await audit(actor.id, ACTION, "Team", team.id, { to: fingerprint(team.leader.email), login: !!hash });
    results.push({ teamId: team.id, state: "sent" });
  }
  return results;
}

function message(m: { event: string; details: string; when: string; place: string | null; arrival?: string; site: string; team: { name: string; needsName: boolean; leader: { name: string; email: string } }; oneLogin: boolean; password: string | null; passes: string[] }) {
  const greeting = / lead$/.test(m.team.leader.name) ? "Hi," : `Hi ${m.team.leader.name},`;
  const before = [
    m.password ? "Sign in and check that all your teammates are listed." : "Check on your team page that all your teammates are listed.",
    m.passes.length > 0 && "Save the attached passes on your phone, and send each teammate theirs.",
    `Read the event details: ${m.details}`,
  ].filter(Boolean);
  return [
    greeting,
    `Congratulations! ${m.team.needsName ? "Your team" : `Your team, ${m.team.name},`} is officially part of ${m.event}. Thank you for signing up. We're excited to have you with us and can't wait to see what you build!`,
    `WHEN AND WHERE\n${m.when}${m.place ? `\n${m.place}` : ""}`,
    m.arrival,
    m.password
      ? `YOUR TEAM LOGIN\n${m.site}/login\nLogin: ${m.team.leader.email}\nPassword: ${m.password}\n\nYou'll choose your own password the first time. If you have more than one of these emails, use the password in the newest one.`
      : `YOUR TEAM LOGIN\n${m.site}/login\nLogin: ${m.team.leader.email}\nUse the password you chose. If you forgot it, press "Forgot password?" on that page.`,
    m.oneLogin && "This one login is for the whole team. You use it to manage your team.",
    m.team.needsName && `Your team is called ${m.team.name} for now. Sign in to give it a name.`,
    m.passes.length > 0 &&
      `YOUR ENTRY PASSES\nThe attached PDF has a ticket with a QR code for:\n${m.passes.map((n, i) => `${i + 1}. ${n}`).join("\n")}\n\nShow every pass at the registration desk. If you change your team, use the passes on your team page instead.`,
    `BEFORE YOU COME\n${before.map((b) => `- ${b}`).join("\n")}`,
    "Please keep this email private. Anyone who has it can sign in as you or use your passes.",
    `Good luck, and see you there!\nThe ${m.event} team`,
  ].filter(Boolean).join("\n\n");
}
