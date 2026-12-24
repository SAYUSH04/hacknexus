import type { AttendanceType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { locked } from "@/lib/tx";
import { badRequest, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";

/** Nothing to change: the person is already in, or already out. A scan sent again after a lost answer ends here. */
const ALREADY = { code: "ALREADY" };

/** QR codes contain "hnx:<checkInCode>"; plain codes typed by hand work too. */
export function parseScannedCode(raw: string) {
  const trimmed = raw.trim();
  return trimmed.startsWith("hnx:") ? trimmed.slice(4) : trimmed;
}

export async function lookupAttendee(hackathonId: string, rawCode: string, db: Prisma.TransactionClient = prisma) {
  const code = parseScannedCode(rawCode);
  const reg = await db.registration.findUnique({
    where: { checkInCode: code },
    include: {
      user: { select: { id: true, name: true, organization: true, teamMemberships: { where: { hackathonId }, select: { team: { select: { name: true } } } } } },
      attendance: { orderBy: { createdAt: "desc" }, take: 10, include: { recordedBy: { select: { name: true } } } },
    },
  });
  if (!reg || reg.hackathonId !== hackathonId) throw notFound("This code doesn't match a registration for this event.");
  const last = reg.attendance[0];
  return {
    registrationId: reg.id,
    status: reg.status,
    user: { id: reg.user.id, name: reg.user.name, organization: reg.user.organization, team: reg.user.teamMemberships[0]?.team.name ?? null },
    isInside: last?.type === "CHECK_IN",
    history: reg.attendance.map((a) => ({ type: a.type, at: a.createdAt, by: a.recordedBy.name })),
    entries: reg.attendance.filter((a) => a.type === "CHECK_IN").length,
  };
}

/**
 * Records a check-in or check-out. Without an explicit type it toggles.
 * Prevents double check-ins and check-outs without a matching check-in,
 * and only approved registrations may enter.
 */
export async function recordAttendance(
  actor: CurrentUser,
  hackathonId: string,
  rawCode: string,
  type?: AttendanceType,
  note?: string | null,
  scannedAt?: Date,
) {
  if (scannedAt) {
    const age = Date.now() - scannedAt.getTime();
    if (age < -2 * 60_000 || age > 24 * 3_600_000) throw badRequest("Offline scans must be synced within 24 hours.");
  }
  // One scan of a pass at a time, so two desks can't both check the same person in.
  const { info, next, rec } = await locked(`pass:${parseScannedCode(rawCode)}`, async (tx) => {
    const info = await lookupAttendee(hackathonId, rawCode, tx);
    if (info.status !== "APPROVED") throw badRequest(`Registration is ${info.status.toLowerCase()}, not approved. Don't admit.`);
    const next: AttendanceType = type ?? (info.isInside ? "CHECK_OUT" : "CHECK_IN");
    if (next === "CHECK_IN" && info.isInside) throw badRequest(`${info.user.name} is already checked in.`, ALREADY);
    if (next === "CHECK_OUT" && !info.isInside) throw badRequest(`${info.user.name} isn't checked in.`, ALREADY);

    const rec = await tx.attendance.create({
      data: {
        hackathonId, registrationId: info.registrationId, userId: info.user.id, type: next, recordedById: actor.id,
        note: note ?? (scannedAt ? "Scanned offline" : null),
        ...(scannedAt ? { createdAt: scannedAt } : {}),
      },
    });
    return { info, next, rec };
  });
  await audit(actor.id, `attendance.${next.toLowerCase()}`, "Registration", info.registrationId, scannedAt ? { offline: true } : undefined);
  return { ...info, isInside: next === "CHECK_IN", recorded: rec, reentry: next === "CHECK_IN" && info.entries > 0 };
}

export async function attendanceSummary(hackathonId: string) {
  const [approved, records] = await Promise.all([
    prisma.registration.count({ where: { hackathonId, status: "APPROVED" } }),
    prisma.attendance.findMany({
      where: { hackathonId },
      orderBy: { createdAt: "asc" },
      select: { registrationId: true, type: true },
    }),
  ]);
  const lastByReg = new Map<string, AttendanceType>();
  for (const r of records) lastByReg.set(r.registrationId, r.type);
  const everCheckedIn = new Set(records.filter((r) => r.type === "CHECK_IN").map((r) => r.registrationId));
  const inside = [...lastByReg.values()].filter((t) => t === "CHECK_IN").length;
  return { approved, attended: everCheckedIn.size, inside, rate: approved ? Math.round((everCheckedIn.size / approved) * 100) : 0 };
}

export async function recentAttendance(hackathonId: string, take = 25) {
  return prisma.attendance.findMany({
    where: { hackathonId },
    orderBy: { createdAt: "desc" },
    take,
    include: { user: { select: { name: true } }, recordedBy: { select: { name: true } } },
  });
}
