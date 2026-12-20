import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { Window } from "@/components/common/retro";
import { RetryButton } from "./RetryButton";

export const metadata: Metadata = { title: "Offline" };

/** Served by the service worker when a page can't load and no saved copy exists. */
export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10">
      <Window title="connection.exe" className="w-full max-w-md">
        <div className="px-6 py-7 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full border-[1.5px] border-frame bg-butter"><WifiOff className="size-5" /></span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight">You&apos;re offline</h1>
          <p className="mt-2 text-sm text-muted">This page hasn&apos;t been saved on this device yet. Pages you&apos;ve opened before (your dashboard, judge queue, volunteer desk) still work without a connection.</p>
          <div className="mt-6 flex justify-center gap-2"><RetryButton /></div>
        </div>
      </Window>
    </main>
  );
}
