import Link from "next/link";
import { CalendarDays, MapPin, Users } from "lucide-react";
import { PhaseBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { humanize, safeUrl } from "@/lib/utils";
import type { HackathonWithCounts } from "@/services/hackathons";

export function HackathonCard({ h }: { h: HackathonWithCounts }) {
  const banner = safeUrl(h.bannerUrl);
  return (
    <Link href={`/hackathons/${h.slug}`} className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card transition-all hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop">
      <div className="relative h-32 overflow-hidden bg-night">
        {banner ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={banner} alt="" className="h-full w-full object-cover opacity-90 transition-transform group-hover:scale-[1.02]" />
        ) : (
          <div className="flex h-full items-end bg-[radial-gradient(circle_at_80%_20%,#1f6b5b_0,transparent_45%)] p-4">
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/50">{h.slug}</span>
          </div>
        )}
        <div className="absolute left-3 top-3"><PhaseBadge hackathon={h} /></div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-semibold leading-snug tracking-tight">{h.title}</h3>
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
