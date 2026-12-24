import { requireRole } from "@/lib/auth/session";
import { orNotFound } from "@/lib/page";
import Link from "next/link";
import { getHackathonForAdmin } from "@/services/hackathons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { VolunteerLogins } from "@/components/admin/VolunteerLogins";
import { DUTIES, type Duty } from "@/lib/duties";
import { StaffManager } from "@/components/admin/StaffManager";

export default async function PeoplePage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const h = await orNotFound(getHackathonForAdmin(id));
  const have = Object.fromEntries(DUTIES.map((d) => [d, h.staff.filter((s) => s.duty === d).length])) as Record<Duty, number>;
  return (
    <>
      <p className="mb-5 text-[13px] text-muted">Add people by their account email. They need the matching role first, which you can set in <Link href="/admin/users" className="underline">Users & roles</Link>. To make new judge or volunteer logins in bulk, use <Link href="/admin/staff" className="underline">Judges & volunteers</Link>. Judges open this event with the hackathon ID <code className="rounded bg-butter px-1.5 py-0.5 font-mono font-semibold text-ink">{h.slug}</code>.</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>Judges</CardTitle><CardDescription>Only these people can score this event&apos;s projects.</CardDescription></div></CardHeader>
          <CardContent><StaffManager hackathonId={id} staff={h.staff} role="JUDGE" /></CardContent>
        </Card>
        <Card>
          <CardHeader><div><CardTitle>Volunteers</CardTitle><CardDescription>They can check people in, take tasks and answer help requests. Their duty decides what comes first and which requests alert them.</CardDescription></div></CardHeader>
          <CardContent className="space-y-4"><VolunteerLogins hackathonId={id} have={have} /><StaffManager hackathonId={id} staff={h.staff} role="VOLUNTEER" /></CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><div><CardTitle>Mentors</CardTitle><CardDescription>They publish office-hour slots and pick up help requests from teams. Add their expertise so teams know who to ask.</CardDescription></div></CardHeader>
          <CardContent><StaffManager hackathonId={id} staff={h.staff} role="MENTOR" /></CardContent>
        </Card>
      </div>
    </>
  );
}
