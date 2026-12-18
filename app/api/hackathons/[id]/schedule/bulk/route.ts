import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { scheduleBulkSchema } from "@/lib/validations/extras";
import { saveScheduleBulk } from "@/services/schedule";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { items, replace } = await parseBody(req, scheduleBulkSchema);
  await saveScheduleBulk(admin, id, items, replace);
  return ok({ saved: items.length }, 201);
});
