import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Records an important administrative action. Never throws. */
export async function audit(
  actorId: string | null,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata?: Prisma.InputJsonValue,
) {
  try {
    await prisma.auditLog.create({ data: { actorId, action, entityType, entityId, metadata } });
  } catch (err) {
    console.error("[audit] failed to write log", err);
  }
}

/** For actions that repeat on a timer (automatic backups): at most one entry an hour, so they don't bury the rest of the log. */
export async function auditHourly(...args: Parameters<typeof audit>) {
  const [actorId, action, , entityId] = args;
  const recent = await prisma.auditLog
    .findFirst({ where: { actorId, action, entityId: entityId ?? null, createdAt: { gt: new Date(Date.now() - 3_600_000) } }, select: { id: true } })
    .catch(() => null);
  if (!recent) await audit(...args);
}
