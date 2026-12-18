"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { SessionProvider } from "next-auth/react";
import { Sidebar } from "./Sidebar";
import { NotificationBell } from "./NotificationBell";
import { UserMenu } from "./UserMenu";
import type { NavGroup } from "./nav";

export function AppShell({
  user,
  groups,
  children,
}: {
  user: { name: string; email: string; role: string };
  groups: NavGroup[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <SessionProvider>
      <div className="min-h-screen">
        <Sidebar groups={groups} open={open} onClose={() => setOpen(false)} roleLabel={user.role.toLowerCase()} />
        <div className="lg:pl-64">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b-[1.5px] border-frame/15 bg-canvas/85 px-4 backdrop-blur sm:px-8">
            <button onClick={() => setOpen(true)} className="rounded-md p-2 text-muted hover:bg-sunken lg:hidden" aria-label="Open menu">
              <Menu className="size-5" />
            </button>
            <div className="hidden lg:block" />
            <div className="flex items-center gap-1.5">
              <NotificationBell />
              <UserMenu name={user.name} email={user.email} />
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8">{children}</main>
        </div>
      </div>
    </SessionProvider>
  );
}
