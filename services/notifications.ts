import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type NotifyInput = { type: NotificationType; title: string; body?: string; link?: string };

/** Sends the same in-app notification to one or many users. */
export async function notify(
  userIds: string | string[],
  input: NotifyInput,
  tx: Prisma.TransactionClient = prisma,
) {
  const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])];
  if (ids.length === 0) return;
  await tx.notification.createMany({ data: ids.map((userId) => ({ userId, ...input })) });
}

export async function listNotifications(userId: string, take = 30) {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, unread };
}

export async function markRead(userId: string, ids?: string[]) {
  await prisma.notification.updateMany({
    where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
}
