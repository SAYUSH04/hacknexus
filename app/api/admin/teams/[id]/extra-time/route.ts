import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { extraTimeSchema } from "@/lib/validations/team";
import { setExtraTime } from "@/services/teams";

/** Moves the submission deadline for one team, or puts it back with { until: null }. */
export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { until } = await parseBody(req, extraTimeSchema);
  await setExtraTime(admin, id, until);
  return ok();
});
