import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { loginSchema } from "@/lib/validations/auth";
import { rateLimit } from "@/lib/rate-limit";
import { authConfig } from "./auth.config";

const DUMMY_HASH = bcrypt.hashSync("timing-equaliser", 10);

class InvalidLogin extends CredentialsSignin {
  code = "invalid_credentials";
}
class TooManyAttempts extends CredentialsSignin {
  code = "rate_limited";
}
class AccountDisabled extends CredentialsSignin {
  code = "account_disabled";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) throw new InvalidLogin();
        const { email, password } = parsed.data;

        const ip = request?.headers?.get("x-forwarded-for")?.split(",")[0] ?? "local";
        try {
          await rateLimit(`login:${ip}:${email}`, 8, 10 * 60 * 1000);
          // Also cap attempts on one account from any number of addresses.
          await rateLimit(`login-account:${email}`, 30, 15 * 60 * 1000);
        } catch {
          throw new TooManyAttempts();
        }

        const user = await prisma.user.findUnique({ where: { email } });
        // Compare even when the user doesn't exist so timing doesn't reveal which emails are registered.
        const hash = user?.password ?? DUMMY_HASH;
        const valid = await bcrypt.compare(password, hash);
        if (!user || !valid) throw new InvalidLogin();
        if (!user.isActive) throw new AccountDisabled();

        return { id: user.id, name: user.name, email: user.email, role: user.role, pv: user.passwordChangedAt?.getTime() ?? 0 };
      },
    }),
  ],
});
