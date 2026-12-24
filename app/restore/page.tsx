import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Window } from "@/components/common/retro";
import { RestoreForm } from "@/components/backup/RestoreForm";
import { restoreEnabled } from "@/lib/restore-key";

export const metadata: Metadata = { title: "Restore a backup", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Loads a backup into this site. Exists only where RESTORE_KEY is set (the spare site). No sign-in: a new site has no accounts yet. */
export default function RestorePage() {
  if (!restoreEnabled()) notFound();
  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10">
      <Window title="restore.exe" tone="mint" className="w-full max-w-lg">
        <div className="px-6 py-6">
          <h1 className="text-2xl font-extrabold tracking-tight">Load a backup into this site</h1>
          <p className="mt-2 text-sm text-muted">Everything on this site is replaced by the backup. Your other sites aren&apos;t touched.</p>
          <RestoreForm />
        </div>
      </Window>
    </main>
  );
}
