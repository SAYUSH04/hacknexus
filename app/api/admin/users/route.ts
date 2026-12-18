import type { Role } from "@prisma/client";
import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { listUsers } from "@/services/users";

export const GET = route(async (req) => {
  await apiRole("ADMIN");
  const sp = new URL(req.url).searchParams;
  return ok(await listUsers({ q: sp.get("q")?.slice(0, 80) ?? undefined, role: (sp.get("role") as Role) ?? undefined }));
});
