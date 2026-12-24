/**
 * Last resort when the only admin has lost their phone and recovery codes.
 * Usage: npm run reset-two-step -- you@example.com
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run reset-two-step -- you@example.com");
  const user = await prisma.user.update({
    where: { email },
    data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] },
    select: { id: true, email: true },
  });
  await prisma.auditLog.create({ data: { action: "user.two_step_reset", entityType: "User", entityId: user.id, metadata: { via: "command line" } } });
  console.log(`✔ Two-step sign-in is off for ${user.email}. They can sign in with their password.`);
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
