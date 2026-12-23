import { signOut } from "@/lib/auth/auth";
import { getCurrentUser } from "@/lib/auth/session";

/**
 * Where pages send a visitor whose session cookie is still signed but no longer
 * accepted (password changed on another device, account switched off or
 * deleted). Pages can't clear cookies, and with the cookie left in place
 * proxy.ts would bounce /login back to /dashboard forever.
 */
export async function GET(req: Request) {
  const to = (path: string) => new Response(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store" } });

  // Background prefetches must not sign anyone out: they can still be in flight
  // when a new sign-in finishes. The router answers a non-page response with a
  // full page load, which then comes through here properly.
  // (Accept, not Sec-Fetch-Dest: page loads that pass through the service worker lose the latter.)
  if (!req.headers.get("accept")?.includes("text/html")) return new Response("Session ended.", { headers: { "Cache-Control": "no-store" } });

  // Still signed in: a link from another site can't use this to sign people out.
  if (await getCurrentUser()) return to("/dashboard");

  await signOut({ redirect: false });
  return to("/login?ended=1");
}
