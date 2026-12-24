import bcrypt from "bcryptjs";
import { z } from "zod";
import { route, parseBody } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { auditHourly } from "@/lib/audit";
import { forbidden } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { dumpDatabase } from "@/services/full-backup";

const schema = z.object({ password: z.string().min(1).max(200) });

/**
 * A copy of the whole database for the Backups page, which encrypts it before
 * saving. It holds password hashes, so a signed-in browser isn't enough: it
 * asks for the admin's password every time.
 */
export const POST = route(async (req) => {
  const admin = await apiRole("ADMIN");
  const { password } = await parseBody(req, schema);
  await rateLimit(`full-backup:${admin.id}`, 40, 60 * 60 * 1000);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: admin.id }, select: { password: true } });
  if (!(await bcrypt.compare(password, user.password))) throw forbidden("That password is incorrect.");
  const data = await dumpDatabase();
  await auditHourly(admin.id, "export.full_backup", "Database", null, { bytes: data.length });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "application/octet-stream" } });
});
