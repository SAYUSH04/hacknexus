import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { perkSchema } from "@/lib/validations/staff";
import { createPerk, listPerks } from "@/services/perks";
import { deskUser } from "../desk/_auth";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  await deskUser(id);
  return ok(await listPerks(id));
});

export const POST = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ perk: await createPerk(admin, id, await parseBody(req, perkSchema)) }, 201);
});
