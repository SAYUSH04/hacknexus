import type { NextAuthConfig } from "next-auth";

/**
 * The part of the Auth.js config that doesn't touch the database.
 * proxy.ts imports only this file, so it stays light and fast.
 */
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id!;
        token.role = user.role;
        token.pv = user.pv ?? 0;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id;
      session.user.role = token.role;
      session.user.pv = token.pv ?? 0;
      return session;
    },
  },
} satisfies NextAuthConfig;
