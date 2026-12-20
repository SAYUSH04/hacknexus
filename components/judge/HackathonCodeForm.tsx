import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function HackathonCodeForm({ defaultValue, error }: { defaultValue?: string; error?: string }) {
  return (
    <form action="/judge/h" method="get" className="space-y-2">
      <label htmlFor="hackathon-code" className="text-[13px] font-medium text-ink-2">Hackathon ID</label>
      <div className="flex flex-wrap gap-2">
        <Input id="hackathon-code" name="code" defaultValue={defaultValue} required maxLength={80} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="e.g. nexus-hack-2026" className="w-72 font-mono" aria-invalid={!!error || undefined} />
        <Button type="submit"><KeyRound /> Open teams</Button>
      </div>
      {error ? <p className="text-xs text-danger" role="alert">{error}</p> : <p className="text-xs text-muted">The organiser gives you this ID with your login.</p>}
    </form>
  );
}
