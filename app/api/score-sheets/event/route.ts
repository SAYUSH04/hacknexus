import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { findEventForSheets } from "@/services/score-sheets";

/** The sheet assistant looks an event up by the hackathon ID the admin types. */
export const GET = route(async (req) => {
  await apiRole("ADMIN");
  return ok(await findEventForSheets((new URL(req.url).searchParams.get("code") ?? "").slice(0, 120)));
});
