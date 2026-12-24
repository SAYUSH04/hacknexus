import { PrismaClient } from "@prisma/client";

// Reuse one PrismaClient across hot reloads in development.
// Without this, every file change would open a new pool of DB connections.
const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

/**
 * Secrets are left out of every query result unless a query selects them by
 * name, so a whole record can't carry one into an API response or a page:
 *  - User.password: the bcrypt hash, and the two-step sign-in secret and recovery codes
 *  - Registration.phone / formAnswers: personal details from the sign-up form, for organisers
 *  - Team.joinCode: anyone holding it can join the team
 *  - Hackathon.displayKey / screenState: the projector link's secret and its controls
 *  - Registration.phone / formAnswers: personal details from the sign-up form, for organisers
 *  - Team.importKey: derived from the leader's contact details
 */
function createClient() {
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    omit: {
      user: { password: true, totpSecret: true, totpLastStep: true, recoveryCodes: true },
      registration: { phone: true, formAnswers: true },
      team: { joinCode: true, importKey: true },
      hackathon: { displayKey: true, screenState: true },
    },
  });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
