import Link from "next/link";
import { CalendarDays, MapPin, Users } from "lucide-react";
import { PhaseBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { humanize, fileHref } from "@/lib/utils";
import type { HackathonWithCounts } from "@/services/hackathons";

const PASTELS = ["var(--color-brand-soft)", "var(--color-pink)", "var(--color-mint)", "var(--color-butter)", "var(--color-peach)", "var(--color-lilac)"];
function hashOf(s: string) {
  let n = 0;
  for (const c of s) n = (n * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(n);
}

export function HackathonCard({ h }: { h: HackathonWithCounts }) {
  const banner = fileHref(h.bannerUrl);
  return (
    <Link href={`/hackathons/${h.slug}`} className="group flex flex-col overflow-hidden rounded-lg border-[1.5px] border-frame/85 bg-surface shadow-card transition-all hover:-translate-y-0.5 hover:shadow-pop">
      <div className="relative h-32 overflow-hidden border-b-[1.5px] border-frame/85 bg-sunken">
        {banner ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={banner} alt="" className="h-full w-full object-cover opacity-90 transition-transform group-hover:scale-[1.02]" />
        ) : (
          <div className="bg-grid flex h-full items-end p-4" style={{ backgroundColor: PASTELS[hashOf(h.slug) % PASTELS.length] }}>
            <span className="font-pixel text-[13px] text-ink/60">{h.slug}.exe</span>
          </div>
        )}
        <div className="absolute left-3 top-3"><PhaseBadge hackathon={h} /></div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-display text-lg font-bold leading-snug tracking-tight">{h.title}</h3>
        {h.tagline && <p className="mt-1 line-clamp-2 text-[13px] text-muted">{h.tagline}</p>}
        <div className="mt-auto space-y-1.5 pt-4 text-[12.5px] text-muted">
          <p className="flex items-center gap-1.5"><CalendarDays className="size-3.5" /><DateTime value={h.startsAt} format="date" /> – <DateTime value={h.endsAt} format="date" /></p>
          <p className="flex items-center gap-1.5"><MapPin className="size-3.5" />{h.mode === "ONLINE" ? "Online" : h.location ?? humanize(h.mode)}</p>
          <p className="flex items-center gap-1.5"><Users className="size-3.5" />{h._count.registrations} participants · {h._count.teams} teams</p>
        </div>
      </div>
    </Link>
  );
}
