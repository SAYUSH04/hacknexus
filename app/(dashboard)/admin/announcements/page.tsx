import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/common/page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RelativeTime } from "@/components/common/date-time";
import { Badge } from "@/components/ui/badge";
import { AnnouncementComposer, DeleteAnnouncement } from "@/components/ops/AnnouncementComposer";
import { humanize } from "@/lib/utils";

export const metadata = { title: "Announcements" };

export default async function AdminAnnouncementsPage() {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const [hackathons, items] = await Promise.all([
    prisma.hackathon.findMany({ where: { status: { not: "ARCHIVED" } }, select: { id: true, title: true }, orderBy: { startsAt: "desc" } }),
    prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { hackathon: { select: { title: true } } } }),
  ]);
  return (
    <>
      <PageHeader title="Announcements" description="Post to one event or the whole platform. Recipients get an in-app notification." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[400px_1fr]">
        <Card className="h-fit"><CardHeader><CardTitle>New announcement</CardTitle></CardHeader><CardContent><AnnouncementComposer hackathons={hackathons} /></CardContent></Card>
        <Card>
          <CardHeader><CardTitle>Recent</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {items.length === 0 && <p className="text-sm text-muted">Nothing posted yet.</p>}
            {items.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-3 border-b border-line pb-3 last:border-0">
                <div>
                  <p className="text-sm font-medium">{a.title} {a.pinned && <Badge tone="brand">Pinned</Badge>}</p>
                  <p className="line-clamp-2 text-[13px] text-muted">{a.body}</p>
                  <p className="mt-1 text-xs text-faint">{a.hackathon?.title ?? "Platform"} · {humanize(a.audience)} · <RelativeTime value={a.createdAt} /></p>
                </div>
                <DeleteAnnouncement id={a.id} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
