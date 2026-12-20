import Link from "next/link";
import { Search } from "lucide-react";
import type { StaffRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/session";
import { listStaffAccounts, isGeneratedLogin } from "@/services/staff-accounts";
import { PageHeader, SubNav } from "@/components/common/page";
import { Window } from "@/components/common/retro";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { StaffAccountCreator, StaffAccountActions } from "@/components/admin/StaffAccounts";

export const metadata = { title: "Judges & volunteers" };
const ROLES: StaffRole[] = ["JUDGE", "VOLUNTEER", "MENTOR"];

export default async function StaffAccountsPage({ searchParams }: { searchParams: Promise<{ role?: string; q?: string; page?: string }> }) {
  await requireRole("ADMIN");
  const sp = await searchParams;
  const role = ROLES.includes(sp.role as StaffRole) ? (sp.role as StaffRole) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const [events, { users, total, byRole }] = await Promise.all([
    prisma.hackathon.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { startsAt: "desc" }, select: { id: true, title: true, slug: true } }),
    listStaffAccounts({ role, q: sp.q?.slice(0, 80), take: 50, skip: (page - 1) * 50 }),
  ]);
  const pages = Math.max(1, Math.ceil(total / 50));
  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ role, q: sp.q, ...o }).filter(([, v]) => v) as [string, string][]);
    return `?${p}`;
  };
  const all = (byRole.JUDGE ?? 0) + (byRole.VOLUNTEER ?? 0) + (byRole.MENTOR ?? 0);

  return (
    <>
      <PageHeader title="Judges & volunteers" description="Create login accounts in bulk, hand them out, and manage them. Each account only sees the events it's added to." />
      <Window title="new_accounts.exe" tone="lime" className="mb-10" bodyClassName="p-5 sm:p-6">
        <StaffAccountCreator events={events} />
      </Window>

      <SubNav
        active={qs({ page: undefined })}
        items={[
          { href: `?${new URLSearchParams(sp.q ? { q: sp.q } : {})}`, label: "All", count: all },
          { href: `?${new URLSearchParams({ role: "JUDGE", ...(sp.q ? { q: sp.q } : {}) })}`, label: "Judges", count: byRole.JUDGE ?? 0 },
          { href: `?${new URLSearchParams({ role: "VOLUNTEER", ...(sp.q ? { q: sp.q } : {}) })}`, label: "Volunteers", count: byRole.VOLUNTEER ?? 0 },
          { href: `?${new URLSearchParams({ role: "MENTOR", ...(sp.q ? { q: sp.q } : {}) })}`, label: "Mentors", count: byRole.MENTOR ?? 0 },
        ]}
      />
      <form className="my-4 flex flex-wrap gap-2">
        {role && <input type="hidden" name="role" value={role} />}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input name="q" defaultValue={sp.q} placeholder="Search name or login" className="w-64 pl-8" aria-label="Search accounts" />
        </div>
        <Button type="submit" variant="outline">Search</Button>
      </form>
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <Table>
          <THead><tr><TH>Account</TH><TH>Role</TH><TH>Events</TH><TH className="text-right">Activity</TH><TH>Status</TH><TH /></tr></THead>
          <TBody>
            {users.length === 0 && <TR><TD colSpan={6} className="py-8 text-center text-sm text-muted">No accounts yet. Create some above.</TD></TR>}
            {users.map((u) => (
              <TR key={u.id}>
                <TD><div className="flex items-center gap-2.5"><Avatar name={u.name} size="sm" /><div><p className="font-medium">{u.name}</p><p className="font-mono text-xs text-muted">{u.email}{isGeneratedLogin(u.email) && <span className="ml-1.5 font-sans text-faint">generated</span>}</p></div></div></TD>
                <TD><Badge tone={u.role === "JUDGE" ? "brand" : u.role === "VOLUNTEER" ? "success" : "neutral"}>{u.role.toLowerCase()}</Badge></TD>
                <TD>
                  <div className="flex max-w-xs flex-wrap gap-1">
                    {u.staffAssignments.length === 0 ? <span className="text-xs text-faint">Not on an event</span> : u.staffAssignments.map((s) => (
                      <Link key={s.id} href={`/admin/hackathons/${s.hackathon.id}/people`} className="rounded border border-line px-1.5 py-0.5 text-xs hover:bg-sunken">{s.hackathon.title}</Link>
                    ))}
                  </div>
                </TD>
                <TD className="text-right text-[13px] tabular text-muted">{u.role === "JUDGE" ? `${u._count.evaluations} scored` : u.role === "VOLUNTEER" ? `${u._count.attendanceRecorded} check-ins` : "—"}</TD>
                <TD>{u.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge tone="danger" dot>Deactivated</Badge>}</TD>
                <TD className="text-right"><StaffAccountActions userId={u.id} name={u.name} isActive={u.isActive} /></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          {page > 1 && <Button asChild variant="outline" size="sm"><a href={qs({ page: String(page - 1) })}>Previous</a></Button>}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages && <Button asChild variant="outline" size="sm"><a href={qs({ page: String(page + 1) })}>Next</a></Button>}
        </div>
      )}
    </>
  );
}
