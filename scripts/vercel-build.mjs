// Build entry for Vercel. Runs migrations when a database is configured.
// Preview deploys without DATABASE_URL still build (with a warning) so the PR
// check stays useful; production refuses to build without a database.
import { execSync } from "node:child_process";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });
const isProd = process.env.VERCEL_ENV === "production";

run("prisma generate");

if (process.env.DATABASE_URL) {
  if (!process.env.DIRECT_URL) process.env.DIRECT_URL = process.env.DATABASE_URL;
  run("prisma migrate deploy");
} else if (isProd) {
  console.error("DATABASE_URL is not set. Add it (and DIRECT_URL, AUTH_SECRET) in Vercel > Settings > Environment Variables.");
  process.exit(1);
} else {
  console.warn("WARNING: DATABASE_URL is not set; skipping migrations. This preview will build but cannot serve data.");
}

run("next build");
