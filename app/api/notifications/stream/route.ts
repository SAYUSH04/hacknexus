import { getCurrentUser } from "@/lib/auth/session";
import { liveSnapshot, onNotification, type LiveNotification, type LiveUpdate } from "@/services/live";
import { maybeSendReminders } from "@/services/reminders";

export const maxDuration = 120;

const OPEN_MS = 110_000;
const PING_MS = 25_000;

/**
 * Server-Sent Events stream of the signed-in user's unread count.
 * The browser keeps one connection open and gets a push within a few seconds
 * of any new notification. All streams on a server share one database check
 * (services/live.ts), so a full room costs about the same as one open tab.
 * Each stream closes after about 2 minutes (serverless-friendly) and
 * EventSource reconnects automatically.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  // Every open tab keeps this stream alive, so it doubles as a cheap clock
  // for deadline reminders (throttled, and each reminder is sent once).
  maybeSendReminders();

  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      let unsubscribe = () => {};
      stop = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(ping);
        clearTimeout(end);
        try {
          controller.close();
        } catch {
          /* the browser already closed it */
        }
      };
      const write = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const send = (unread: number, newest: LiveNotification | null) => write(`event: update\ndata: ${JSON.stringify({ unread, newest })}\n\n`);

      const ping = setInterval(() => write(": ping\n\n"), PING_MS);
      const end = setTimeout(stop, OPEN_MS);
      req.signal.addEventListener("abort", stop);
      write("retry: 3000\n\n");

      // Listen before looking, so nothing that arrives in between is missed.
      const known = new Set<string>();
      let early: LiveUpdate[] | null = [];
      const deliver = ({ unread, items }: LiveUpdate) => {
        const newest = items.find((n) => !known.has(n.id));
        if (!newest) return;
        for (const n of items) known.add(n.id);
        send(unread, newest);
      };
      unsubscribe = onNotification(user.id, (u) => (early ? early.push(u) : deliver(u)));
      if (closed) unsubscribe();
      try {
        const now = await liveSnapshot(user.id);
        for (const n of now.items) known.add(n.id);
        const newest = now.items[0];
        // Someone who just opened the site isn't told about old notifications,
        // except an unread urgent one from the last 2 hours.
        const pendingUrgent = newest?.urgent && !newest.readAt && Date.now() - newest.createdAt.getTime() < 2 * 3600_000;
        send(now.unread, pendingUrgent ? newest : null);
        const waiting = early;
        early = null;
        waiting.forEach(deliver);
      } catch {
        stop(); // the browser tries again in a few seconds
      }
    },
    cancel() {
      stop();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
