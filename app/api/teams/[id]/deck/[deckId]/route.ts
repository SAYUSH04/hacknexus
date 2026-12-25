import { ok, route } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { finishDeck } from "@/services/decks";

/** Every piece is sent: check the file and make it the team's PPT. */
export const POST = route<{ params: Promise<{ id: string; deckId: string }> }>(async (_req, { params }) => {
  const user = await apiUser();
  const { id, deckId } = await params;
  await finishDeck(user, id, deckId);
  return ok();
});
