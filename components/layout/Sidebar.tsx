"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award, BadgeCheck, Printer, Bell, Building2, Compass, Gavel, GraduationCap, HardDriveDownload, LayoutGrid, Megaphone, ScanLine, ScrollText, Ticket, Trophy, User, Users, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/common/logo";
import { PixelIcon } from "@/components/common/retro";
import type { NavGroup } from "./nav";

const ICONS = {
  layout: LayoutGrid, trophy: Trophy, users: Users, megaphone: Megaphone, scroll: ScrollText, gavel: Gavel,
  scan: ScanLine, compass: Compass, bell: Bell, user: User, ticket: Ticket, award: Award, building: Building2, graduation: GraduationCap, badge: BadgeCheck, printer: Printer, drive: HardDriveDownload,
} as const;

export function Sidebar({ groups, open, onClose, roleLabel }: { groups: NavGroup[]; open: boolean; onClose: () => void; roleLabel: string }) {
  const pathname = usePathname();
  return (
    <>
      <div className={cn("fixed inset-0 z-40 bg-scrim/25 lg:hidden", open ? "block" : "hidden")} onClick={onClose} aria-hidden />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r-[1.5px] border-frame bg-[linear-gradient(180deg,#eceaff_0%,#f3eefc_100%)] dark:bg-[linear-gradient(180deg,#1e2260_0%,#15173a_100%)] transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center justify-between px-5">
          <Logo href="/dashboard" />
          <button onClick={onClose} className="rounded p-1 text-muted hover:text-ink lg:hidden" aria-label="Close menu">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-5 pb-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-frame/60 bg-surface px-2.5 py-0.5 font-pixel text-[12px] text-ink-2">
            <span className="size-1.5 rounded-full bg-[#7fcf9a]" aria-hidden />
            {roleLabel}.mode
          </span>
        </div>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
          {groups.map((g, i) => (
            <div key={i}>
              {g.label && <p className="mb-1.5 px-2 font-pixel text-[12px] text-faint">{g.label.toLowerCase()}/</p>}
              <ul className="space-y-0.5">
                {g.items.map((item) => {
                  const Icon = ICONS[item.icon as keyof typeof ICONS] ?? LayoutGrid;
                  const active = item.match ? pathname.startsWith(item.match) : pathname === item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md border-[1.5px] px-2 py-1.5 text-[13.5px] transition-colors",
                          active
                            ? "border-frame bg-surface font-semibold text-ink shadow-[2px_2px_0_var(--color-shade)]"
                            : "border-transparent text-ink-2 hover:bg-surface/60 hover:text-ink",
                        )}
                      >
                        <span className={cn("grid size-6 place-items-center rounded-[5px]", active ? "bg-lime" : "")}>
                          <Icon className="size-4" />
                        </span>
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-2 border-t border-dashed border-line-strong px-5 py-3 font-pixel text-[12px] text-faint">
          <PixelIcon name="heart" className="size-4" />
          hacknexus v2.0
        </div>
      </aside>
    </>
  );
}
