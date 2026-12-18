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
