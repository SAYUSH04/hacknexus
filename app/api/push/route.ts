import { route, parseBody, ok, clientIp } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { vapidKeys } from "@/lib/push";
import { pushEndpointSchema, pushSubscriptionSchema } from "@/lib/validations/push";

/** The public VAPID key the browser needs to subscribe. */
export const GET = route(async () => {
  await apiUser();
  const { publicKey } = await vapidKeys();
  return ok({ publicKey });
});

/** Saves this device's subscription for the signed-in user (a shared phone moves to whoever signed in last). */
export const POST = route(async (req) => {
  const user = await apiUser();
  await rateLimit(`push:${user.id}:${clientIp(req)}`, 20, 10 * 60_000);
  const sub = await parseBody(req, pushSubscriptionSchema);
  const userAgent = req.headers.get("user-agent")?.slice(0, 300) ?? null;
  await prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent },
    update: { userId: user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent, lastUsedAt: new Date() },
  });
  return ok({ ok: true }, 201);
});

/** Stops alerts on this device. Works signed out too, so sign-out can clean up after the session ends. */
export const DELETE = route(async (req) => {
  await rateLimit(`push-del:${clientIp(req)}`, 30, 10 * 60_000);
  const { endpoint } = await parseBody(req, pushEndpointSchema);
  // Knowing the endpoint (a long unguessable URL issued to this browser) is
  // proof of owning the device, so no session is needed.
  await prisma.pushSubscription.deleteMany({ where: { endpoint } });
  return ok();
});
