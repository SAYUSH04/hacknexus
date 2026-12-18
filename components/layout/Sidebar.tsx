"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award, Bell, Building2, Compass, Gavel, GraduationCap, LayoutGrid, Megaphone, ScanLine, ScrollText, Ticket, Trophy, User, Users, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/common/logo";
import type { NavGroup } from "./nav";

const ICONS = {
  layout: LayoutGrid, trophy: Trophy, users: Users, megaphone: Megaphone, scroll: ScrollText, gavel: Gavel,
  scan: ScanLine, compass: Compass, bell: Bell, user: User, ticket: Ticket, award: Award, building: Building2, graduation: GraduationCap,
} as const;

export function Sidebar({ groups, open, onClose, roleLabel }: { groups: NavGroup[]; open: boolean; onClose: () => void; roleLabel: string }) {
  const pathname = usePathname();
  return (
    <>
      <div className={cn("fixed inset-0 z-40 bg-ink/40 lg:hidden", open ? "block" : "hidden")} onClick={onClose} aria-hidden />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-night text-white transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center justify-between px-5">
          <Logo href="/dashboard" invert />
          <button onClick={onClose} className="rounded p-1 text-white/60 hover:text-white lg:hidden" aria-label="Close menu">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-5 pb-3">
          <span className="rounded-full border border-night-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-white/50">
            {roleLabel}
          </span>
        </div>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-3">
          {groups.map((g, i) => (
            <div key={i}>
              {g.label && <p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-white/35">{g.label}</p>}
              <ul className="space-y-0.5">
                {g.items.map((item) => {
                  const Icon = ICONS[item.icon as keyof typeof ICONS] ?? LayoutGrid;
                  const active = item.match ? pathname.startsWith(item.match) : pathname === item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13.5px] transition-colors",
                          active ? "bg-white/10 text-white" : "text-white/60 hover:bg-white/5 hover:text-white",
                        )}
                      >
                        <Icon className={cn("size-4", active ? "text-[#2bd4a4]" : "")} />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-night-line px-5 py-4 text-[11px] text-white/35">HackNexus · Hackathon OS</div>
      </aside>
    </>
  );
}
