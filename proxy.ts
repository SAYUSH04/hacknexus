import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/lib/auth/auth.config";

const { auth } = NextAuth(authConfig);

// Optimistic check only: send signed-out visitors to /login before rendering.
// Real authorization happens on the server in every page and route handler.
const PROTECTED = ["/dashboard", "/admin", "/judge", "/volunteer", "/profile", "/my", "/teams", "/notifications", "/mentor", "/sponsor", "/set-password"];
const AUTH_PAGES = ["/login", "/register"];

const guard = auth((req) => {
  const { pathname, search } = req.nextUrl;
  const signedIn = !!req.auth?.user;

  if (!signedIn && PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const url = new URL("/login", req.nextUrl);
    url.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(url);
  }
  if (signedIn && AUTH_PAGES.includes(pathname)) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl));
  }
  return NextResponse.next();
}) as unknown as (req: NextRequest, event: NextFetchEvent) => Promise<Response>;

/**
 * Auth.js re-issues the session cookie on every response that passes through
 * here. A slow background prefetch sent before a sign-in could then land after
 * it and put the old, rejected session back. So the proxy only reads the
 * session; sign-in and /api/auth/session (called by signed-in pages) renew it.
 */
export default async function proxy(req: NextRequest, event: NextFetchEvent) {
  const res = await guard(req, event);
  const cookies = res.headers.getSetCookie();
  if (cookies.length) {
    res.headers.delete("set-cookie");
    for (const c of cookies) if (!/^(__Secure-)?authjs\.session-token/.test(c)) res.headers.append("set-cookie", c);
  }
  return res;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};
