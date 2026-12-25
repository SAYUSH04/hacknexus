import { ok, route } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { badRequest } from "@/lib/errors";
import { expectPart, savePart } from "@/services/decks";

/** Takes one piece of a PPT as the raw request body. */
export const PUT = route<{ params: Promise<{ id: string; deckId: string; part: string }> }>(async (req, { params }) => {
  const user = await apiUser();
  const { id, deckId, part } = await params;
  const size = await expectPart(user, id, deckId, Number(part));
  const wrong = () => badRequest("That piece of the file arrived incomplete.");
  if (Number(req.headers.get("content-length") ?? size) !== size) throw wrong();
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length !== size) throw wrong();
  await savePart(user, deckId, Number(part), data);
  return ok();
});
