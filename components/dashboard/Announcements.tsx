import Link from "next/link";
import { Megaphone, Pin } from "lucide-react";
import { RelativeTime } from "@/components/common/date-time";
import { EmptyState } from "@/components/common/page";

type A = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  urgent?: boolean;
  createdAt: Date;
  hackathon: { title: string; slug: string } | null;
  author?: { name: string };
};

export function AnnouncementList({ items, empty = "No announcements yet." }: { items: A[]; empty?: string }) {
  if (items.length === 0) return <EmptyState icon={Megaphone} title={empty} />;
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {items.map((a) => (
        <li key={a.id} className="px-4 py-3.5">
          <div className="flex items-center gap-2 text-[11.5px] text-muted">
            {a.urgent && <span className="rounded border border-danger/40 bg-danger-soft px-1.5 py-px font-semibold uppercase tracking-wide text-danger">Urgent</span>}
            {a.pinned && <Pin className="size-3 text-brand" aria-label="Pinned" />}
            {a.hackathon ? (
              <Link href={`/hackathons/${a.hackathon.slug}`} className="font-medium text-ink-2 hover:underline">
                {a.hackathon.title}
              </Link>
            ) : (
              <span className="font-medium text-ink-2">Platform</span>
            )}
            <span>·</span>
            <RelativeTime value={a.createdAt} />
          </div>
          <p className="mt-1 text-sm font-medium text-ink">{a.title}</p>
          <p className="prose-plain mt-0.5 line-clamp-3 text-[13px] text-muted">{a.body}</p>
        </li>
      ))}
    </ul>
  );
}
