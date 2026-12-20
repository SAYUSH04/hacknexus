import "server-only";
import webpush from "web-push";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { appUrl } from "@/lib/email";

/**
 * Web Push: alerts that reach a phone even when the site is closed
 * (Android browsers, desktop browsers, and iPhones once the site is added to
 * the Home Screen).
 *
 * VAPID keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY when set. Without
 * them the server generates a pair once and keeps it in the AppSetting table,
 * so push works with no setup. Keep the pair stable: changing it silently
 * invalidates every existing subscription.
 */
type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

export async function vapidKeys(): Promise<Keys> {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return cached;
  }
  const existing = await prisma.appSetting.findUnique({ where: { key: "vapid" } });
  if (existing) return (cached = JSON.parse(existing.value) as Keys);
  const fresh = webpush.generateVAPIDKeys();
  try {
    await prisma.appSetting.create({ data: { key: "vapid", value: JSON.stringify(fresh) } });
    return (cached = fresh);
  } catch (e) {
    // Two servers raced: use the pair that won.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const row = await prisma.appSetting.findUniqueOrThrow({ where: { key: "vapid" } });
      return (cached = JSON.parse(row.value) as Keys);
    }
    throw e;
  }
}

function subject() {
  const from = process.env.EMAIL_FROM?.match(/<([^>]+)>/)?.[1] ?? process.env.EMAIL_FROM;
  if (from && from.includes("@")) return `mailto:${from}`;
  const url = appUrl();
  return url.startsWith("https://") ? url : "mailto:admin@hacknexus.dev";
}

export type PushPayload = { title: string; body?: string; link?: string; urgent?: boolean; tag?: string };

/** Sends one push message to every device of the given users. Dead subscriptions are removed. */
export async function sendPush(userIds: string[], payload: PushPayload) {
  if (userIds.length === 0) return { sent: 0, failed: 0 };
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: userIds }, user: { isActive: true } } });
  if (subs.length === 0) return { sent: 0, failed: 0 };
  const keys = await vapidKeys();
  const options = {
    vapidDetails: { subject: subject(), publicKey: keys.publicKey, privateKey: keys.privateKey },
    TTL: payload.urgent ? 60 * 60 : 6 * 60 * 60,
    urgency: (payload.urgent ? "high" : "normal") as "high" | "normal",
    timeout: 8000,
  };
  const body = JSON.stringify({ title: payload.title, body: payload.body ?? "", link: payload.link ?? "/dashboard", urgent: !!payload.urgent, tag: payload.tag });
  let sent = 0;
  const dead: string[] = [];
  const alive: string[] = [];
  // Small batches keep a big audience from opening hundreds of sockets at once.
  for (let i = 0; i < subs.length; i += 20) {
    await Promise.all(
      subs.slice(i, i + 20).map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, options);
          sent++;
          alive.push(s.id);
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410 || status === 403) dead.push(s.id);
          else console.error("[push] failed", status ?? (e as Error).message);
        }
      }),
    );
  }
  if (dead.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: dead } } });
  if (alive.length) await prisma.pushSubscription.updateMany({ where: { id: { in: alive } }, data: { lastUsedAt: new Date() } });
  return { sent, failed: subs.length - sent };
}
