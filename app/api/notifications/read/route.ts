import { z } from "zod";
import { route, parseBody, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { markRead } from "@/services/notifications";

const schema = z.object({ ids: z.array(z.string()).max(100).optional() });

export const POST = route(async (req) => {
  const user = await apiUser();
  const { ids } = await parseBody(req, schema);
  await markRead(user.id, ids);
  return ok();
});
