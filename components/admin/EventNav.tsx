"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { extras } from "@/lib/features";

export function EventNav({ id, pending }: { id: string; pending: number }) {
  const pathname = usePathname();
  const base = `/admin/hackathons/${id}`;
  const items = [
    { href: base, label: "Overview" },
    { href: `${base}/edit`, label: "Details" },
    { href: `${base}/setup`, label: "Tracks & criteria" },
    { href: `${base}/people`, label: "People" },
    { href: `${base}/schedule`, label: "Schedule & FAQ" },
    { href: `${base}/registrations`, label: "Registrations", count: pending || undefined },
    { href: `${base}/teams`, label: "Teams" },
    { href: `${base}/submissions`, label: "Submissions" },
    ...(extras.similarity ? [{ href: `${base}/similarity`, label: "Similarity" }] : []),
    { href: `${base}/judging`, label: "Judging & results" },
    { href: `${base}/operations`, label: "Operations" },
    { href: `${base}/screen`, label: "Projector" },
    { href: `${base}/sponsors`, label: "Sponsors" },
    { href: `${base}/certificates`, label: "Certificates" },
  ];
  return (
    <nav className="-mx-1 mb-7 flex gap-1 overflow-x-auto border-b-[1.5px] border-frame/25 px-1">
      {items.map((i) => {
        const on = pathname === i.href || (i.href !== base && pathname.startsWith(`${i.href}/`));
        return (
          <Link key={i.href} href={i.href} data-tour={`nav-${i.href.split("/").pop()}`} className={cn("relative -mb-[1.5px] whitespace-nowrap rounded-t-md border-[1.5px] px-3 py-2 text-[13px] font-medium transition-colors", on ? "border-frame/60 border-b-canvas bg-canvas font-semibold text-ink" : "border-transparent text-muted hover:bg-sunken hover:text-ink")}>
            {i.label}
            {i.count != null && <span className="ml-1.5 rounded-full bg-warning-soft px-1.5 py-px text-[11px] text-warning tabular">{i.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
