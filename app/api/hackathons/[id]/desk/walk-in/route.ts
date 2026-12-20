import { route, parseBody, ok } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { walkInSchema } from "@/lib/validations/staff";
import { walkInRegister } from "@/services/desk";
import { deskUser } from "../_auth";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { id } = await params;
  const user = await deskUser(id);
  await rateLimit(`walk-in:${user.id}`, 120, 60 * 60_000);
  const res = ok(await walkInRegister(user, id, await parseBody(req, walkInSchema)), 201);
  res.headers.set("Cache-Control", "no-store");
  return res;
});
