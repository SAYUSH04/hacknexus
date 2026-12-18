import Link from "next/link";
import { Bell } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { listNotifications } from "@/services/notifications";
import { PageHeader, EmptyState } from "@/components/common/page";
import { RelativeTime } from "@/components/common/date-time";
import { Badge } from "@/components/ui/badge";
import { MarkAllRead } from "@/components/common/MarkAllRead";
import { cn, humanize } from "@/lib/utils";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await requireUser();
  const { items, unread } = await listNotifications(user.id, 100);
  return (
    <>
      <PageHeader title="Notifications" description={unread ? `${unread} unread` : "You're all caught up."} actions={unread > 0 ? <MarkAllRead /> : undefined} />
      {items.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications yet" description="Registration updates, team invites and results will show up here." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {items.map((n) => {
            const body = (
              <div className={cn("flex gap-3 px-4 py-3.5", !n.readAt && "bg-brand-soft/40")}>
                <span className={cn("mt-2 size-1.5 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-brand")} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium">{n.title}</p>
                    <Badge>{humanize(n.type)}</Badge>
                  </div>
                  {n.body && <p className="mt-0.5 text-[13px] text-muted">{n.body}</p>}
                </div>
                <span className="shrink-0 text-xs text-faint"><RelativeTime value={n.createdAt} /></span>
              </div>
            );
            return <li key={n.id}>{n.link ? <Link href={n.link} className="block hover:bg-sunken/50">{body}</Link> : body}</li>;
          })}
        </ul>
      )}
    </>
  );
}
