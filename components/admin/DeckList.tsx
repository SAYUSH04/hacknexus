import { Download, Presentation } from "lucide-react";
import { Card } from "@/components/ui/card";
import { DateTime } from "@/components/common/date-time";
import { LiveRefresh } from "@/components/ops/LiveRefresh";
import { bucketAnswers, bucketOn } from "@/lib/bucket";
import { megabytes } from "@/lib/deck";
import { storageUse } from "@/lib/storage";
import { listDecks } from "@/services/decks";

/** Organisers' view of every team's PPT, and how much room is left for them. */
export async function DeckList({ hackathonId }: { hackathonId: string }) {
  const [teams, use, answers] = await Promise.all([listDecks(hackathonId), storageUse(), bucketOn() ? bucketAnswers() : true]);
  if (!teams.length) return null;
  const room = bucketOn() ? use.bucket : use.database;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Presentation className="size-4" /> PPTs: {teams.filter((t) => t.deck).length} of {teams.length} teams</h2>
        <LiveRefresh seconds={30} />
      </div>
      <p className="mt-0.5 text-xs text-muted">Each team can only see its own. You can open them all.</p>
      <ul className="mt-3 grid gap-2 md:grid-cols-2">
        {teams.map((t) => (
          <li key={t.id} className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-line px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{t.name}</p>
              <p className="truncate text-xs text-muted">{t.deck ? <>{t.deck.filename} · {megabytes(t.deck.size)} · <DateTime value={t.deck.finishedAt!} /></> : "No PPT yet"}</p>
            </div>
            {t.deck && <a href={`/api/teams/${t.id}/deck`} aria-label={`Download the PPT of ${t.name}`} className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium underline"><Download className="size-3.5" /> Download</a>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">Upload space used: {megabytes(room.used)} of {megabytes(room.max)}{bucketOn() ? ", in the storage bucket" : ""}.</p>
      {!answers && <p role="alert" className="mt-1 text-xs text-danger">The storage bucket isn&apos;t answering. New PPTs go into the database until it does; PPTs already in the bucket can&apos;t be opened. Check the BUCKET settings.</p>}
    </Card>
  );
}
