import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import type { hackathonSponsorSchema, hackathonSponsorUpdateSchema, sponsorSchema } from "@/lib/validations/extras";
import { notify } from "./notifications";

export const TIER_ORDER = ["TITLE", "PLATINUM", "GOLD", "SILVER", "BRONZE", "PARTNER"] as const;

// ── Organisations (admin) ─────────────────────────────────────────────

export function listSponsors() {
  return prisma.sponsor.findMany({
    orderBy: { name: "asc" },
    include: {
      members: { select: { id: true, name: true, email: true } },
      hackathons: { include: { hackathon: { select: { id: true, title: true, slug: true } } } },
    },
  });
}

export async function createSponsor(actor: CurrentUser, input: z.infer<typeof sponsorSchema>) {
  const sponsor = await prisma.sponsor.create({ data: input });
  await audit(actor.id, "sponsor.create", "Sponsor", sponsor.id, { name: sponsor.name });
  return sponsor;
}

export async function updateSponsor(actor: CurrentUser, sponsorId: string, input: z.infer<typeof sponsorSchema>) {
  const isAdmin = actor.role === "ADMIN";
  if (!isAdmin) {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { sponsorId: true } });
    if (actor.role !== "SPONSOR" || me?.sponsorId !== sponsorId) throw forbidden();
  }
  const sponsor = await prisma.sponsor.update({ where: { id: sponsorId }, data: input });
  await audit(actor.id, "sponsor.update", "Sponsor", sponsorId);
  return sponsor;
}

export async function deleteSponsor(actor: CurrentUser, sponsorId: string) {
  await prisma.sponsor.delete({ where: { id: sponsorId } });
  await audit(actor.id, "sponsor.delete", "Sponsor", sponsorId);
}

/** Links an account to a sponsor so they can use the sponsor portal. */
export async function addSponsorMember(actor: CurrentUser, sponsorId: string, email: string) {
  const [user, sponsor] = await Promise.all([
    prisma.user.findUnique({ where: { email } }),
    prisma.sponsor.findUnique({ where: { id: sponsorId } }),
  ]);
  if (!sponsor) throw notFound("Sponsor not found.");
  if (!user) throw notFound("No account uses that email. Ask them to sign up first.");
  if (user.role !== "SPONSOR") throw badRequest(`${user.name} needs the sponsor role first. Change it under Users & roles.`);
  if (user.sponsorId && user.sponsorId !== sponsorId) throw conflict(`${user.name} already represents another sponsor.`);
  await prisma.user.update({ where: { id: user.id }, data: { sponsorId } });
  await notify(user.id, { type: "SYSTEM", title: `You now represent ${sponsor.name}`, body: "Open the sponsor portal to update your profile.", link: "/sponsor" });
  await audit(actor.id, "sponsor.member_add", "Sponsor", sponsorId, { userId: user.id });
}

export async function removeSponsorMember(actor: CurrentUser, sponsorId: string, userId: string) {
  await prisma.user.update({ where: { id: userId, sponsorId }, data: { sponsorId: null } });
  await audit(actor.id, "sponsor.member_remove", "Sponsor", sponsorId, { userId });
}

// ── Event sponsorships ────────────────────────────────────────────────

export async function attachSponsor(actor: CurrentUser, hackathonId: string, input: z.infer<typeof hackathonSponsorSchema>) {
  const order = await prisma.hackathonSponsor.count({ where: { hackathonId } });
  const hs = await prisma.hackathonSponsor.create({ data: { ...input, hackathonId, order } });
  await audit(actor.id, "sponsor.attach", "Hackathon", hackathonId, { sponsorId: input.sponsorId, tier: input.tier });
  return hs;
}

export async function updateSponsorship(actor: CurrentUser, hackathonId: string, id: string, input: z.infer<typeof hackathonSponsorUpdateSchema>) {
  const hs = await prisma.hackathonSponsor.update({ where: { id, hackathonId }, data: input });
  await audit(actor.id, "sponsor.update_sponsorship", "Hackathon", hackathonId, { id });
  return hs;
}

export async function detachSponsor(actor: CurrentUser, hackathonId: string, id: string) {
  await prisma.hackathonSponsor.delete({ where: { id, hackathonId } });
  await audit(actor.id, "sponsor.detach", "Hackathon", hackathonId, { id });
}

/** Public list, best tier first. */
export async function eventSponsors(hackathonId: string) {
  const list = await prisma.hackathonSponsor.findMany({
    where: { hackathonId },
    include: { sponsor: { select: { id: true, name: true, description: true, websiteUrl: true, logoUrl: true, brandColor: true } } },
  });
  return list.sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || a.order - b.order);
}

// ── Engagement ────────────────────────────────────────────────────────

/** Anonymous counters only: no user id, no IP stored. */
export async function recordEngagement(hackathonSponsorIds: string[], kind: "view" | "click") {
  const valid = await prisma.hackathonSponsor.findMany({ where: { id: { in: hackathonSponsorIds } }, select: { id: true, hackathonId: true } });
  if (!valid.length) return;
  await prisma.sponsorEvent.createMany({ data: valid.map((v) => ({ hackathonSponsorId: v.id, hackathonId: v.hackathonId, kind })) });
}

/** For the sponsor portal: the sponsor's own events, engagement and opted-in participants. */
export async function sponsorPortal(user: CurrentUser) {
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { sponsorId: true } });
  if (!me?.sponsorId) return null;
  const sponsor = await prisma.sponsor.findUnique({
    where: { id: me.sponsorId },
    include: {
      members: { select: { id: true, name: true, email: true } },
      hackathons: {
        include: { hackathon: { select: { id: true, title: true, slug: true, status: true, startsAt: true, endsAt: true, registrationOpensAt: true, registrationClosesAt: true, submissionDeadline: true, resultsPublishedAt: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!sponsor) return null;
  const ids = sponsor.hackathons.map((h) => h.id);
  const counts = await prisma.sponsorEvent.groupBy({ by: ["hackathonSponsorId", "kind"], where: { hackathonSponsorId: { in: ids } }, _count: true });
  const stat = (id: string, kind: string) => counts.find((c) => c.hackathonSponsorId === id && c.kind === kind)?._count ?? 0;
  const events = await Promise.all(
    sponsor.hackathons.map(async (hs) => ({
      ...hs,
      views: stat(hs.id, "view"),
      clicks: stat(hs.id, "click"),
      optedIn: await prisma.registration.count({ where: { hackathonId: hs.hackathonId, status: "APPROVED", user: { shareWithSponsors: true } } }),
    })),
  );
  return { sponsor, events };
}

/** People who chose to share their profile with this event's sponsors. */
export async function sponsorTalent(user: CurrentUser, hackathonId: string) {
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { sponsorId: true } });
  if (user.role !== "ADMIN") {
    if (!me?.sponsorId) throw forbidden();
    const link = await prisma.hackathonSponsor.findUnique({ where: { hackathonId_sponsorId: { hackathonId, sponsorId: me.sponsorId } } });
    if (!link) throw forbidden("Your organisation doesn't sponsor this event.");
  }
  const regs = await prisma.registration.findMany({
    where: { hackathonId, status: "APPROVED", user: { shareWithSponsors: true, isActive: true } },
    include: {
      user: {
        select: {
          id: true, name: true, email: true, organization: true, skills: true, interests: true, experienceLevel: true, githubUrl: true, linkedinUrl: true,
          teamMemberships: { where: { hackathonId }, select: { team: { select: { name: true, submission: { select: { title: true, status: true, liveUrl: true, githubUrl: true } } } } } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  return regs.map((r) => {
    const team = r.user.teamMemberships[0]?.team;
    const sub = team?.submission?.status === "SUBMITTED" ? team.submission : null;
    return {
      id: r.user.id, name: r.user.name, email: r.user.email, organization: r.user.organization, skills: r.user.skills, interests: r.user.interests,
      experienceLevel: r.user.experienceLevel, githubUrl: r.user.githubUrl, linkedinUrl: r.user.linkedinUrl,
      team: team?.name ?? null, project: sub?.title ?? null, projectUrl: sub?.liveUrl ?? sub?.githubUrl ?? null,
    };
  });
}
