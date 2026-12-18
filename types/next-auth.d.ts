import type { Role } from "@prisma/client";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: { id: string; role: Role; pv: number } & DefaultSession["user"];
  }
  interface User {
    role: Role;
    /** Password version: when the password last changed. */
    pv?: number;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id: string;
    role: Role;
    pv?: number;
  }
}
