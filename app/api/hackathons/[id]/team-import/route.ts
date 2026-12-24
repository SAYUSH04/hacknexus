import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { importTeamsSchema } from "@/lib/validations/team-import";
import { forgetSheet, importTeams } from "@/services/team-import";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok(await importTeams(admin, id, await parseBody(req, importTeamsSchema)), 201);
});

/** Forgets the linked Google Sheet. Teams already registered stay. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  await forgetSheet(admin, id);
  return ok();
});
