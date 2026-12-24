/**
 * The path to go to after signing in, or the dashboard when it isn't on this site.
 * Parsed the way the browser will, because "/\\evil.com" and "/<tab>/evil.com"
 * look like paths but lead to another site.
 */
export function sameSitePath(raw: string | null | undefined) {
  try {
    const base = "https://same-site.invalid";
    const url = new URL(raw ?? "", base);
    // "/.//evil.com" stays on this site, but tidies up to the path "//evil.com", which leads away again.
    if (raw?.startsWith("/") && url.origin === base) return url.pathname.replace(/^\/+/, "/") + url.search + url.hash;
  } catch {
    /* fall through */
  }
  return "/dashboard";
}
