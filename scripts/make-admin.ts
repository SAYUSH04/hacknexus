/**
 * Promote an existing account to ADMIN.
 * Usage: npm run make-admin -- you@example.com
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run make-admin -- you@example.com");
  const user = await prisma.user.update({ where: { email }, data: { role: "ADMIN" } });
  console.log(`✔ ${user.email} is now an ADMIN. Sign out and back in to see the admin dashboard.`);
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
