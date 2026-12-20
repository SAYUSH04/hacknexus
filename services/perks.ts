import type { PerkKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { AppError, badRequest, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { parseScannedCode } from "./attendance";

/** Meals, T-shirts, goodie bags... each with how many have been handed out. */
export async function listPerks(hackathonId: string) {
  const [perks, approved] = await Promise.all([
    prisma.perk.findMany({ where: { hackathonId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], include: { _count: { select: { redemptions: true } } } }),
    prisma.registration.count({ where: { hackathonId, status: "APPROVED" } }),
  ]);
  return { perks: perks.map((p) => ({ id: p.id, name: p.name, kind: p.kind, given: p._count.redemptions })), approved };
}

export async function createPerk(actor: CurrentUser, hackathonId: string, input: { name: string; kind: PerkKind }) {
  const count = await prisma.perk.count({ where: { hackathonId } });
  if (count >= 50) throw badRequest("An event can have at most 50 meals and swag items.");
  const perk = await prisma.perk.create({ data: { hackathonId, name: input.name, kind: input.kind, order: count } });
  await audit(actor.id, "perk.create", "Hackathon", hackathonId, { name: input.name });
  return perk;
}

export async function deletePerk(actor: CurrentUser, hackathonId: string, perkId: string) {
  const perk = await prisma.perk.delete({ where: { id: perkId, hackathonId } });
  await audit(actor.id, "perk.delete", "Hackathon", hackathonId, { name: perk.name });
}

/**
 * Scan a participant's QR pass at a food counter or swag table. Each person
 * gets each item once; a second scan says when and by whom it was handed out.
 */
export async function redeemPerk(actor: CurrentUser, hackathonId: string, perkId: string, rawCode: string) {
  const [perk, reg] = await Promise.all([
    prisma.perk.findFirst({ where: { id: perkId, hackathonId } }),
    prisma.registration.findUnique({
      where: { checkInCode: parseScannedCode(rawCode) },
      include: { user: { select: { id: true, name: true, teamMemberships: { where: { hackathonId }, select: { team: { select: { name: true } } } } } } },
    }),
  ]);
  if (!perk) throw notFound("Choose what you're handing out first.");
  if (!reg || reg.hackathonId !== hackathonId) throw notFound("This pass isn't for this event.");
  if (reg.status !== "APPROVED") throw badRequest(`${reg.user.name}'s registration is ${reg.status.toLowerCase()}, not approved.`);

  const previous = await prisma.perkRedemption.findUnique({
    where: { perkId_registrationId: { perkId, registrationId: reg.id } },
    include: { recordedBy: { select: { name: true } } },
  });
  if (previous) {
    const at = previous.createdAt.toISOString();
    throw new AppError(409, `${reg.user.name} already collected ${perk.name}.`, { at, by: previous.recordedBy.name });
  }
  const r = await prisma.perkRedemption.create({ data: { perkId, hackathonId, registrationId: reg.id, userId: reg.user.id, recordedById: actor.id } });
  return { redemptionId: r.id, name: reg.user.name, team: reg.user.teamMemberships[0]?.team.name ?? null, perk: perk.name };
}

/** Undo a scan made by mistake (only shortly after, and only by staff of the event). */
export async function undoRedemption(actor: CurrentUser, hackathonId: string, redemptionId: string) {
  const r = await prisma.perkRedemption.findFirst({ where: { id: redemptionId, hackathonId } });
  if (!r) throw notFound("Nothing to undo.");
  if (Date.now() - r.createdAt.getTime() > 10 * 60_000) throw badRequest("Scans can only be undone within 10 minutes. Ask an organiser.");
  await prisma.perkRedemption.delete({ where: { id: r.id } });
  await audit(actor.id, "perk.undo", "Registration", r.registrationId, { perkId: r.perkId });
}
