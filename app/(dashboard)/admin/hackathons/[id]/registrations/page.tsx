import { requireRole } from "@/lib/auth/session";
import Link from "next/link";
import { Download, Search, Users } from "lucide-react";
import type { RegistrationStatus } from "@prisma/client";
import { listRegistrations } from "@/services/registrations";
import { prisma } from "@/lib/prisma";
import { EmptyState } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RegistrationTable } from "@/components/admin/RegistrationTable";
import { cn } from "@/lib/utils";

const STATUSES: RegistrationStatus[] = ["PENDING", "APPROVED", "WAITLISTED", "REJECTED", "CANCELLED"];

export default async function RegistrationsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ status?: string; q?: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as RegistrationStatus) ? (sp.status as RegistrationStatus) : undefined;
  const q = sp.q?.slice(0, 80);
  const [rows, counts] = await Promise.all([
    listRegistrations(id, { status, q }),
    prisma.registration.groupBy({ by: ["status"], where: { hackathonId: id }, _count: true }),
  ]);
  const count = (s?: string) => (s ? counts.find((c) => c.status === s)?._count ?? 0 : counts.reduce((a, c) => a + c._count, 0));
  const href = (s?: string) => `?${new URLSearchParams({ ...(s ? { status: s } : {}), ...(q ? { q } : {}) })}`;

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {[undefined, ...STATUSES].map((s) => (
            <Link key={s ?? "all"} href={href(s)} className={cn("rounded-full border px-3 py-1 text-[13px]", status === s ? "border-frame bg-brand-pastel font-semibold text-ink" : "border-line bg-surface text-muted hover:text-ink")}>
              {s ? s[0] + s.slice(1).toLowerCase() : "All"} <span className="tabular opacity-70">{count(s)}</span>
            </Link>
          ))}
        </div>
        <div className="flex gap-2">
          <form className="relative">
            {status && <input type="hidden" name="status" value={status} />}
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <Input name="q" defaultValue={q} placeholder="Search name or email" className="w-60 pl-8" aria-label="Search registrations" />
          </form>
          <Button asChild variant="outline"><a href={`/api/hackathons/${id}/export?type=registrations${status ? `&status=${status}` : ""}`}><Download /> CSV</a></Button>
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={Users} title={q || status ? "No registrations match these filters" : "No registrations yet"} description={q || status ? undefined : "Publish the event and share its page to start taking sign-ups."} />
      ) : (
        <RegistrationTable hackathonId={id} rows={rows} />
      )}
    </>
  );
}
