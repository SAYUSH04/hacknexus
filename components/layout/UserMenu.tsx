"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { LogOut, User, Bell, Route } from "lucide-react";
import { Avatar } from "@/components/ui/misc";
import { startTour } from "@/components/nexi/NexiTour";
import { clearDeviceData } from "@/components/pwa/device";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function UserMenu({ name, email, tour = false }: { name: string; email: string; tour?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-full p-0.5 pr-2 hover:bg-sunken" aria-label="Account menu" data-tour="account">
        <Avatar name={name} />
        <span className="hidden max-w-32 truncate text-[13px] font-medium sm:block">{name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>
          <span className="block text-sm font-medium text-ink">{name}</span>
          <span className="block truncate">{email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile"><User /> Profile & security</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/notifications"><Bell /> Notifications</Link>
        </DropdownMenuItem>
        {tour && <DropdownMenuItem onSelect={startTour}><Route /> Take the tour</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={async () => { await clearDeviceData(); await signOut({ callbackUrl: "/login" }); }}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
