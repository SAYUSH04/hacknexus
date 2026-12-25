import { ok, parseBody, route } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { deckStartSchema } from "@/lib/validations/deck";
import { openDeck, removeDeck, startDeck } from "@/services/decks";

type Ctx = { params: Promise<{ id: string }> };

/** Downloads the team's PPT. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await apiUser();
  // Neon's free plan allows 5 GB of downloads a month and stops the site past that. Organisers and judges open every team's.
  await rateLimit(`deck-open:${user.id}`, user.role === "PARTICIPANT" ? 20 : 100, 60 * 60 * 1000);
  const deck = await openDeck(user, (await params).id);
  return new Response(deck.body, {
    headers: {
      "Content-Type": deck.mimeType,
      "Content-Length": String(deck.size),
      // Always saved, never shown in the browser, so an upload can't run as a page.
      "Content-Disposition": `attachment; filename="${deck.filename.replace(/[^\w.\- ]+/g, "_")}"; filename*=UTF-8''${encodeURIComponent(deck.filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
});

/** Starts an upload, or says which pieces of it are already here. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser();
  await rateLimit(`deck:${user.id}`, 30, 60 * 60 * 1000);
  return ok(await startDeck(user, (await params).id, await parseBody(req, deckStartSchema)));
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await apiUser();
  await removeDeck(user, (await params).id);
  return ok();
});
