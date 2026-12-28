"use client";

import Link from "next/link";
import { ArrowRight, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { useAction } from "@/hooks/use-action";
import type { Todo } from "@/services/event-day";

const TONE: Record<Todo["tone"], { badge: BadgeTone; label: string }> = {
  now: { badge: "danger", label: "Now" },
  soon: { badge: "warning", label: "To do" },
  done: { badge: "success", label: "Ready" },
  info: { badge: "neutral", label: "Good to know" },
};

export function RemindTeams({ hackathonId, size = "sm" }: { hackathonId: string; size?: "sm" | "default" }) {
  const { run, busy } = useAction();
  return (
    <Button
      size={size}
      variant="brand"
      loading={busy}
      onClick={() => run<{ teams: number }>(`/api/hackathons/${hackathonId}/remind`, { method: "POST", success: "Reminder sent to every team that hasn't submitted" })}
    >
      <BellRing /> Remind them
    </Button>
  );
}

export function EventTodos({ hackathonId, todos }: { hackathonId: string; todos: Todo[] }) {
  return (
    <section data-tour="todos" aria-labelledby="todo-title" className="mb-8 rounded-lg border-[1.5px] border-frame bg-surface shadow-[3px_3px_0_var(--color-shade)]">
      <h2 id="todo-title" className="border-b-[1.5px] border-frame/25 bg-butter/60 px-4 py-2.5 text-[15px] font-bold">What needs you now</h2>
      {todos.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted">Nothing right now. This list updates by itself.</p>
      ) : (
        <ul className="divide-y divide-line">
          {todos.map((t) => (
            <li key={t.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold"><Badge tone={TONE[t.tone].badge}>{TONE[t.tone].label}</Badge>{t.title}</p>
                {t.detail && <p className="mt-0.5 text-[13px] text-muted">{t.detail}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {t.remind && <RemindTeams hackathonId={hackathonId} />}
                <Button asChild size="sm" variant="outline"><Link href={t.href}>{t.action} <ArrowRight /></Link></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
