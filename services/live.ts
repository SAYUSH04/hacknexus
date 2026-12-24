import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * One shared watcher per server for new notifications. However many tabs are
 * connected, it runs one small query every few seconds and hands each new
 * notification to the tabs of the person it's for.
 */
const TICK_MS = 3000;
// Looks back a little, because a notification becomes visible only when its transaction ends.
const LOOK_BACK_MS = 30_000;

const select = { id: true, userId: true, title: true, body: true, link: true, urgent: true, readAt: true, createdAt: true } as const;
export type LiveNotification = { id: string; userId: string; title: string; body: string | null; link: string | null; urgent: boolean; readAt: Date | null; createdAt: Date };
export type LiveUpdate = { unread: number; items: LiveNotification[] };
type Listener = (update: LiveUpdate) => void;

const listeners = new Map<string, Set<Listener>>();
/** Notifications already handed out, with when they can be forgotten. */
const seen = new Map<string, number>();
let running = false;

async function unreadCounts(userIds: string[]) {
  const rows = await prisma.notification.groupBy({ by: ["userId"], where: { userId: { in: userIds }, readAt: null }, _count: true });
  return new Map(rows.map((r) => [r.userId, r._count]));
}

async function tick() {
  const now = Date.now();
  for (const [id, until] of seen) if (until < now) seen.delete(id);
  const recent = await prisma.notification.findMany({ where: { createdAt: { gt: new Date(now - LOOK_BACK_MS) } }, select: { id: true, userId: true } });
  const fresh = recent.filter((n) => !seen.has(n.id) && listeners.has(n.userId));
  if (!fresh.length) return;
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { id: { in: fresh.map((n) => n.id) } }, select, orderBy: { createdAt: "desc" } }),
    unreadCounts([...new Set(fresh.map((n) => n.userId))]),
  ]);
  for (const n of items) seen.set(n.id, now + 2 * LOOK_BACK_MS);
  for (const [userId, mine] of Map.groupBy(items, (n) => n.userId)) {
    for (const listener of listeners.get(userId) ?? []) listener({ unread: unread.get(userId) ?? 0, items: mine });
  }
}

async function run() {
  if (running) return;
  running = true;
  while (listeners.size) {
    await tick().catch((e) => console.error("[live] check failed", e));
    await new Promise((r) => setTimeout(r, TICK_MS));
  }
  running = false;
}

/** Calls `listener` when the user gets new notifications. Returns a function that stops it. */
export function onNotification(userId: string, listener: Listener) {
  const mine = listeners.get(userId) ?? new Set();
  mine.add(listener);
  listeners.set(userId, mine);
  void run();
  return () => {
    mine.delete(listener);
    if (!mine.size && listeners.get(userId) === mine) listeners.delete(userId);
  };
}

/** Where things stand right now: the unread count and the latest few notifications, newest first. */
export async function liveSnapshot(userId: string): Promise<LiveUpdate> {
  const [unread, items] = await Promise.all([
    prisma.notification.count({ where: { userId, readAt: null } }),
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20, select }),
  ]);
  return { unread, items };
}
