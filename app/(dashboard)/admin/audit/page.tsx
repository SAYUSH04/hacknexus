import { requireRole } from "@/lib/auth/session";
import { ScrollText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageHeader, EmptyState } from "@/components/common/page";
import { DateTime } from "@/components/common/date-time";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";

export const metadata = { title: "Audit log" };

export default async function AuditPage() {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { actor: { select: { name: true, email: true } } } });
  return (
    <>
      <PageHeader title="Audit log" description="The last 200 administrative actions. Entries can't be edited or deleted from the app." />
      {logs.length === 0 ? <EmptyState icon={ScrollText} title="No actions recorded yet" /> : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <Table>
            <THead><tr><TH>When</TH><TH>Who</TH><TH>Action</TH><TH>Target</TH><TH>Details</TH></tr></THead>
            <TBody>
              {logs.map((l) => (
                <TR key={l.id}>
                  <TD className="whitespace-nowrap text-[13px] text-muted"><DateTime value={l.createdAt} /></TD>
                  <TD className="text-[13px]">{l.actor?.name ?? "System"}</TD>
                  <TD><span className="rounded bg-sunken px-1.5 py-0.5 font-mono text-xs">{l.action}</span></TD>
                  <TD className="font-mono text-xs text-muted">{l.entityType}{l.entityId ? `:${l.entityId.slice(-6)}` : ""}</TD>
                  <TD className="max-w-xs truncate font-mono text-[11px] text-faint" title={l.metadata ? JSON.stringify(l.metadata) : ""}>{l.metadata ? JSON.stringify(l.metadata) : ""}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </>
  );
}
