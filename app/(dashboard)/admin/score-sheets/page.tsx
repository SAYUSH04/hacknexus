import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/common/page";
import { Window } from "@/components/common/retro";
import { SheetAssistant } from "@/components/score-sheets/SheetAssistant";

export const metadata = { title: "Score sheet assistant" };

export default async function ScoreSheetsPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  await requireRole("ADMIN");
  const { event } = await searchParams;
  const events = await prisma.hackathon.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { startsAt: "desc" }, take: 6, select: { slug: true, title: true } });
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Score sheet assistant" description="Answer a few questions and get a printable PDF: one page per team for each judge, with tick boxes HackNexus can read back." />
      <Window title="score_sheets.exe" tone="mint">
        <SheetAssistant key={event ?? ""} events={events} startWith={typeof event === "string" ? event.slice(0, 120) : null} />
      </Window>
    </div>
  );
}
