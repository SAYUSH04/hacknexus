"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { SessionProvider } from "next-auth/react";
import { Sidebar } from "./Sidebar";
import { NotificationBell } from "./NotificationBell";
import { UserMenu } from "./UserMenu";
import type { NavGroup } from "./nav";
import { AlertsButton, InstallBanner, OfflineBanner } from "@/components/pwa/PhoneSetup";
import { ThemeToggle } from "@/components/common/theme";
import { NexiGuide } from "@/components/nexi/NexiGuide";
import { NexiTour } from "@/components/nexi/NexiTour";

/** The roles Nexi has a first-time tour for. */
const TOUR_ROLES = ["PARTICIPANT", "VOLUNTEER", "ADMIN"];

export function AppShell({
  user,
  groups,
  children,
}: {
  user: { id: string; name: string; email: string; role: string; tourSeen: boolean };
  groups: NavGroup[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <SessionProvider>
      <div className="min-h-screen">
        <div className="print:hidden"><Sidebar groups={groups} open={open} onClose={() => setOpen(false)} roleLabel={user.role.toLowerCase()} /></div>
        <div className="lg:pl-64 print:pl-0">
          <header className="sticky top-0 z-30 flex print:hidden h-14 items-center justify-between border-b-[1.5px] border-frame/15 bg-canvas/85 px-4 backdrop-blur sm:px-8">
            <button onClick={() => setOpen(true)} className="rounded-md p-2 text-muted hover:bg-sunken lg:hidden" aria-label="Open menu">
              <Menu className="size-5" />
            </button>
            <div className="hidden lg:block" />
            <div className="flex items-center gap-1.5">
              <AlertsButton />
              <ThemeToggle />
              <NotificationBell />
              <UserMenu name={user.name} email={user.email} tour={TOUR_ROLES.includes(user.role)} />
            </div>
          </header>
          {/* The space at the bottom lets the last row of a long page scroll clear of Nexi. */}
          <main className="mx-auto w-full max-w-[1200px] px-4 pt-8 pb-28 sm:px-8 print:max-w-none print:p-0"><InstallBanner />{children}</main>
          <OfflineBanner />
          <NexiGuide role={user.role} />
          <NexiTour userId={user.id} seen={user.tourSeen} />
        </div>
      </div>
    </SessionProvider>
  );
}
