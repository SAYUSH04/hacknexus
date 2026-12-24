"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** True when the server can be reached. navigator.onLine alone also says yes on Wi-Fi without internet. */
async function reachable() {
  if (!navigator.onLine) return false;
  return fetch("/icons/badge-96.png", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
}

/**
 * Re-fetches server data on an interval while the tab is visible, for live desks and boards.
 * Checks the connection first: when a refresh fails, Next.js reloads the whole page, which
 * would close a volunteer's camera and wipe what they were typing every few seconds.
 */
export function LiveRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.visibilityState === "visible" && (await reachable())) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className="relative flex size-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-success" /></span>
      Live
    </span>
  );
}
