import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { maybeSendReminders } from "@/services/reminders";

/**
 * Server-Sent Events stream of the signed-in user's unread count.
 * The browser keeps one connection open and gets a push within ~3 seconds of
 * any new notification. Each stream closes after ~50s (serverless-friendly)
 * and EventSource reconnects automatically.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  // Every open tab keeps this stream alive, so it doubles as a cheap clock
  // for deadline reminders (throttled, and each reminder is sent once).
  maybeSendReminders();

  const encoder = new TextEncoder();
  let last = -1;
  let lastNewest = "";
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const started = Date.now();
      controller.enqueue(encoder.encode("retry: 3000\n\n"));
      while (!req.signal.aborted && Date.now() - started < 50_000) {
        try {
          const [unread, newest] = await Promise.all([
            prisma.notification.count({ where: { userId: user.id, readAt: null } }),
            prisma.notification.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, body: true, link: true, urgent: true, readAt: true, createdAt: true } }),
          ]);
          if (unread !== last || (newest && newest.id !== lastNewest)) {
            // Only toast for notifications that arrive while the page is open,
            // except an unread urgent one from the last 2 hours, which is
            // shown even to someone who just opened the site.
            const fresh = last >= 0 && newest && newest.id !== lastNewest;
            const pendingUrgent = last < 0 && newest?.urgent && !newest.readAt && Date.now() - newest.createdAt.getTime() < 2 * 3600_000;
            send("update", { unread, newest: fresh || pendingUrgent ? newest : null });
            last = unread;
            lastNewest = newest?.id ?? "";
          } else {
            controller.enqueue(encoder.encode(": ping\n\n"));
          }
        } catch {
          break;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
