import { timingSafeEqual } from "node:crypto";
import { sendDueReminders } from "@/services/reminders";
import { tidyDecks } from "@/services/decks";

/**
 * Daily backstop for submission reminders, called by Vercel Cron
 * (see vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET`.
 * Reminders are also sent while anyone has the app open, so this only
 * matters for quiet periods. Also clears out unfinished PPT uploads.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set." }, { status: 503 });
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const reminded = await sendDueReminders();
  await tidyDecks().catch((e) => console.error("[cron] tidying uploads", e));
  return Response.json({ reminded });
}
