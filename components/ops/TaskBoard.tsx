"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { useAction } from "@/hooks/use-action";
import { localToIso } from "@/lib/client";

type Task = { id: string; title: string; description: string | null; status: "TODO" | "IN_PROGRESS" | "DONE"; dueAt: string | Date | null; assignee: { id: string; name: string } | null };

export function TaskBoard({ hackathonId, tasks, volunteers, meId, isAdmin }: { hackathonId: string; tasks: Task[]; volunteers: { id: string; name: string }[]; meId: string; isAdmin: boolean }) {
  const { run, busy } = useAction();
  const columns: Task["status"][] = ["TODO", "IN_PROGRESS", "DONE"];
  const next: Record<Task["status"], Task["status"] | null> = { TODO: "IN_PROGRESS", IN_PROGRESS: "DONE", DONE: null };
  return (
    <div className="space-y-4">
      {isAdmin && (
        <form className="grid gap-2 md:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={async (e) => {
          e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
          const ok = await run(`/api/hackathons/${hackathonId}/tasks`, { body: { title: f.get("title"), assigneeId: f.get("assigneeId") || null, dueAt: f.get("dueAt") ? localToIso(String(f.get("dueAt"))) : null }, success: "Task created" });
          if (ok) form.reset();
        }}>
          <Input name="title" placeholder="New task, e.g. Set up the registration desk" required minLength={3} aria-label="Task title" />
          <Select name="assigneeId" defaultValue="" aria-label="Assignee"><option value="">Unassigned</option>{volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
          <Input name="dueAt" type="datetime-local" aria-label="Due" />
          <Button type="submit" variant="outline" loading={busy}><Plus /> Add</Button>
        </form>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {columns.map((col) => (
          <div key={col} className="rounded-lg bg-sunken/70 p-2.5">
            <div className="mb-2 flex items-center justify-between px-1"><StatusBadge status={col} /><span className="text-xs text-muted tabular">{tasks.filter((t) => t.status === col).length}</span></div>
            <ul className="space-y-2">
              {tasks.filter((t) => t.status === col).map((t) => {
                const mine = t.assignee?.id === meId;
                const canMove = isAdmin || mine || !t.assignee;
                return (
                  <li key={t.id} className="rounded-md border border-line bg-surface p-3 text-sm shadow-card">
                    <p className="font-medium">{t.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{t.assignee ? t.assignee.name : "Unassigned"}{t.dueAt && <> · due <DateTime value={t.dueAt} format="time" /></>}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {!t.assignee && !isAdmin && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(`/api/tasks/${t.id}`, { method: "PATCH", body: { assigneeId: meId }, success: "Task claimed" })}>Claim</Button>}
                      {next[t.status] && canMove && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(`/api/tasks/${t.id}`, { method: "PATCH", body: { status: next[t.status] } })}>{t.status === "TODO" ? "Start" : "Done"}</Button>}
                      {isAdmin && <Button size="icon-sm" variant="ghost" aria-label="Delete task" disabled={busy} onClick={() => run(`/api/tasks/${t.id}`, { method: "DELETE", success: "Task deleted" })}><Trash2 /></Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
