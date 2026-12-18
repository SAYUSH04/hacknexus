import type { Metadata } from "next";
import { Search, Trophy } from "lucide-react";
import { listPublicHackathons } from "@/services/hackathons";
import { HackathonCard } from "@/components/public/HackathonCard";
import { EmptyState } from "@/components/common/page";
import { Input } from "@/components/ui/input";
import { getPhase } from "@/lib/phase";

export const metadata: Metadata = { title: "Hackathons" };

export default async function HackathonsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const all = await listPublicHackathons({ q: q?.slice(0, 80) });
  const now = new Date();
  const open = all.filter((h) => ["registration", "upcoming"].includes(getPhase(h, now)));
  const rest = all.filter((h) => !open.includes(h)).sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Hackathons</h1>
          <p className="mt-1.5 text-muted">Find an event, register, and start building.</p>
        </div>
        <form className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input name="q" defaultValue={q} placeholder="Search by name" className="pl-9" aria-label="Search hackathons" />
        </form>
      </div>

      {all.length === 0 ? (
        <EmptyState className="mt-10" icon={Trophy} title={q ? `No hackathons match "${q}"` : "No hackathons published yet"} description="Check back soon." />
      ) : (
        <>
          {open.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-4 text-sm font-medium text-muted">Open or opening soon</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{open.map((h) => <HackathonCard key={h.id} h={h} />)}</div>
            </section>
          )}
          {rest.length > 0 && (
            <section className="mt-12">
              <h2 className="mb-4 text-sm font-medium text-muted">In progress and past</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{rest.map((h) => <HackathonCard key={h.id} h={h} />)}</div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
