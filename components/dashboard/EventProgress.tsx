import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** The participant's journey through one event, as a compact stepper. */
export function EventProgress({ steps }: { steps: { label: string; done: boolean }[] }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className="flex items-center gap-1.5">
      {steps.map((s, i) => (
        <li key={s.label} className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className={cn("h-1 rounded-full", s.done ? "bg-brand" : i === current ? "bg-brand/30" : "bg-sunken")} />
          <span className={cn("flex items-center gap-1 truncate text-[11px]", s.done ? "text-ink-2" : i === current ? "font-medium text-ink" : "text-faint")}>
            {s.done && <Check className="size-3 text-brand" />}
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}
