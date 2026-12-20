import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { screenData } from "@/services/screen";
import { Window } from "@/components/common/retro";
import { ProjectorScreen } from "@/components/screen/ProjectorScreen";

export const metadata: Metadata = { title: "Projector", robots: { index: false, follow: false } };

export default async function ScreenPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ k?: string }> }) {
  const [{ slug }, { k }] = await Promise.all([params, searchParams]);
  const user = await getCurrentUser();
  const initial = await screenData(slug, { key: k ?? null, admin: user?.role === "ADMIN" });
  if (!initial) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-grid px-6">
        <Window title="screen.exe" tone="peach" className="w-full max-w-md">
          <div className="px-6 py-7 text-center">
            <h1 className="text-2xl font-extrabold tracking-tight">This screen link isn&apos;t valid</h1>
            <p className="mt-2 text-sm text-muted">Open the projector link from the event&apos;s Projector tab, or ask an organiser for a new one.</p>
          </div>
        </Window>
      </main>
    );
  }
  return <ProjectorScreen slug={slug} displayKey={k ?? null} initial={JSON.parse(JSON.stringify(initial))} />;
}
