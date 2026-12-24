import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateTime } from "@/components/common/date-time";
import { TimeLeft } from "@/components/common/TimeLeft";
import { HelpRequestDialog } from "@/components/participant/HelpRequestForm";
import type { NextStep } from "@/lib/next-step";

/** The top of a participant's dashboard: what to do now, how long is left, and a way to get help. */
export function NextStepCard({ step, event, team, canAskHelp }: { step: NextStep; event: { id: string; title: string }; team: string | null; canAskHelp: boolean }) {
  return (
    <section aria-labelledby={`next-${event.id}`} className="mb-6 rounded-lg border-[1.5px] border-frame bg-lime-soft p-4 shadow-[3px_3px_0_var(--color-shade)] sm:p-5">
      <p className="text-xs font-medium text-muted">{event.title}{team ? ` · ${team}` : ""}</p>
      <div className="mt-1 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 id={`next-${event.id}`} className="text-xl font-extrabold leading-tight tracking-tight">{step.title}</h2>
          <p className="mt-1 text-sm text-ink-2">{step.detail}</p>
          {step.until && <p className="mt-2 text-[13px]"><TimeLeft until={step.until} /><span className="text-muted">until <DateTime value={step.until} /></span></p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button asChild variant="brand"><Link href={step.href}>{step.action} <ArrowRight /></Link></Button>
          {canAskHelp && <HelpRequestDialog hackathonId={event.id} />}
        </div>
      </div>
    </section>
  );
}
