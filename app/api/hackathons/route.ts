import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { newHackathonSchema } from "@/lib/validations/hackathon";
import { createHackathon, listPublicHackathons } from "@/services/hackathons";

export const GET = route(async (req) => {
  const q = new URL(req.url).searchParams.get("q")?.slice(0, 80) ?? undefined;
  return ok({ hackathons: await listPublicHackathons({ q }) });
});

export const POST = route(async (req) => {
  const admin = await apiRole("ADMIN");
  const input = await parseBody(req, newHackathonSchema);
  return ok({ hackathon: await createHackathon(admin, input) }, 201);
});
