"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { RelativeTime } from "@/components/common/date-time";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { UrgentAlert, type UrgentItem } from "@/components/pwa/UrgentAlert";

type Item = { id: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };

export function NotificationBell() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [urgent, setUrgent] = useState<UrgentItem | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ items: Item[]; unread: number }>("/api/notifications?take=8");
      setItems(data.items);
      setUnread(data.unread);
    } catch {
      /* signed out or offline: ignore */
    }
  }, []);

  // Real-time: a Server-Sent Events stream pushes changes; polling is the fallback.
  useEffect(() => {
    queueMicrotask(load);
    let poll: ReturnType<typeof setInterval> | undefined;
    if (typeof EventSource === "undefined") {
      poll = setInterval(load, 30_000);
      return () => clearInterval(poll);
    }
    const onUpdate = (e: Event) => {
      const data = JSON.parse((e as MessageEvent).data) as { unread: number; newest: (UrgentItem & { urgent?: boolean; readAt?: string | null }) | null };
      setUnread(data.unread);
      if (data.newest) {
        if (data.newest.urgent) setUrgent(data.newest);
        else toast(data.newest.title, { description: data.newest.body ?? undefined });
        load();
        router.refresh();
      }
    };
    let es: EventSource | null = null;
    const connect = () => {
      if (es) return;
      es = new EventSource("/api/notifications/stream");
      es.addEventListener("update", onUpdate);
    };
    // A tab nobody has looked at for 2 minutes stops listening, and catches up when it's opened again.
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      clearTimeout(idle);
      if (document.visibilityState === "visible") {
        if (!es) load();
        connect();
      } else {
        idle = setTimeout(() => { es?.close(); es = null; }, 120_000);
      }
    };
    connect();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(idle);
      document.removeEventListener("visibilitychange", onVisibility);
      es?.close();
    };
  }, [load, router]);

  async function markAll() {
    await api("/api/notifications/read", { body: {} });
    load();
  }

  return (
    <>
    {urgent && (
      <UrgentAlert
        item={urgent}
        onClose={() => {
          const id = urgent.id;
          setUrgent(null);
          api("/api/notifications/read", { body: { ids: [id] } }).then(load, () => {});
        }}
      />
    )}
    <DropdownMenu onOpenChange={(o) => o && load()}>
      <DropdownMenuTrigger className="relative rounded-md p-2 text-muted hover:bg-sunken hover:text-ink" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
        <Bell className="size-[18px]" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white tabular">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[340px] p-0">
        <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
          <p className="text-sm font-semibold">Notifications</p>
          {unread > 0 && (
            <button onClick={markAll} className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink">
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          )}
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">You&apos;re all caught up.</li>}
          {items.map((n) => (
            <li key={n.id}>
              <button
                className={cn("flex w-full gap-2.5 px-3.5 py-3 text-left hover:bg-sunken", !n.readAt && "bg-brand-soft/40")}
                onClick={async () => {
                  if (!n.readAt) await api("/api/notifications/read", { body: { ids: [n.id] } });
                  if (n.link) router.push(n.link);
                  load();
                }}
              >
                <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-brand")} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-snug text-ink">{n.title}</span>
                  {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{n.body}</span>}
                  <span className="mt-1 block text-[11px] text-faint"><RelativeTime value={n.createdAt} /></span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <Link href="/notifications" className="block border-t border-line px-3.5 py-2.5 text-center text-xs font-medium text-muted hover:bg-sunken hover:text-ink">
          View all
        </Link>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}
