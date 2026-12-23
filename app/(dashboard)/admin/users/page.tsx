import { Search } from "lucide-react";
import type { Role } from "@prisma/client";
import { requireRole } from "@/lib/auth/session";
import { listUsers } from "@/services/users";
import { PageHeader } from "@/components/common/page";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { DateTime } from "@/components/common/date-time";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { RoleSelect } from "@/components/admin/StaffManager";
import { UserRowActions } from "@/components/admin/UserRowActions";

export const metadata = { title: "Users" };
const ROLES: Role[] = ["PARTICIPANT", "VOLUNTEER", "JUDGE", "ADMIN"];

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; page?: string }> }) {
  const me = await requireRole("ADMIN");
  const sp = await searchParams;
  const role = ROLES.includes(sp.role as Role) ? (sp.role as Role) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const { users, total } = await listUsers({ q: sp.q?.slice(0, 80), role, take: 50, skip: (page - 1) * 50 });
  const pages = Math.max(1, Math.ceil(total / 50));
  const qs = (p: number) => `?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(role ? { role } : {}), page: String(p) })}`;

  return (
    <>
      <PageHeader title="Users & roles" description={`${total} accounts. Role changes apply on the user's next page load.`} />
      <form className="mb-4 flex flex-wrap gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input name="q" defaultValue={sp.q} placeholder="Search name or email" className="w-64 pl-8" aria-label="Search users" />
        </div>
        <Select name="role" defaultValue={role ?? ""} className="w-40" aria-label="Filter by role"><option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{r[0] + r.slice(1).toLowerCase()}</option>)}</Select>
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <Table>
          <THead><tr><TH>User</TH><TH>Role</TH><TH>Status</TH><TH className="text-right">Registrations</TH><TH>Joined</TH><TH /></tr></THead>
          <TBody>
            {users.map((u) => (
              <TR key={u.id}>
                <TD><div className="flex items-center gap-2.5"><Avatar name={u.name} size="sm" /><div><p className="font-medium">{u.name}{u.id === me.id && <span className="ml-1 text-xs font-normal text-muted">(you)</span>}</p><p className="text-xs text-muted">{u.email}</p></div></div></TD>
                <TD><RoleSelect userId={u.id} role={u.role} disabled={u.id === me.id} /></TD>
                <TD>{u.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge tone="danger" dot>Deactivated</Badge>}{u.totpEnabledAt && <Badge className="ml-1.5">Two-step on</Badge>}</TD>
                <TD className="text-right tabular">{u._count.registrations}</TD>
                <TD className="text-[13px] text-muted"><DateTime value={u.createdAt} format="date" /></TD>
                <TD className="text-right">{u.id !== me.id && <UserRowActions userId={u.id} isActive={u.isActive} twoStep={!!u.totpEnabledAt} />}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          {page > 1 && <Button asChild variant="outline" size="sm"><a href={qs(page - 1)}>Previous</a></Button>}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages && <Button asChild variant="outline" size="sm"><a href={qs(page + 1)}>Next</a></Button>}
        </div>
      )}
    </>
  );
}
