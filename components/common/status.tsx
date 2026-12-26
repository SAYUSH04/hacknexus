import { Badge, type BadgeTone } from "@/components/ui/badge";
import { getPhase, PHASE_LABEL, type PhaseKey } from "@/lib/phase";
import { humanize } from "@/lib/utils";

const TONES: Record<string, BadgeTone> = {
  // registrations
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  WAITLISTED: "info",
  CANCELLED: "neutral",
  // submissions / evaluations
  DRAFT: "neutral",
  SUBMITTED: "success",
  // hackathon
  PUBLISHED: "success",
  COMPLETED: "dark",
  ARCHIVED: "neutral",
  // tasks & help
  TODO: "neutral",
  IN_PROGRESS: "info",
  DONE: "success",
  OPEN: "warning",
  RESOLVED: "success",
  // roles
  ADMIN: "dark",
  JUDGE: "info",
  VOLUNTEER: "brand",
  PARTICIPANT: "neutral",
  MENTOR: "warning",
  SPONSOR: "info",
  // mentoring & similarity
  ACCEPTED: "info",
  CLEARED: "success",
  NEEDS_FOLLOW_UP: "danger",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <Badge tone={TONES[status] ?? "neutral"} dot>
      {label ?? humanize(status)}
    </Badge>
  );
}

const PHASE_TONES: Record<PhaseKey, BadgeTone> = {
  draft: "neutral",
  archived: "neutral",
  completed: "dark",
  upcoming: "info",
  registration: "brand",
  closed: "warning",
  live: "danger",
  judging: "info",
  results: "dark",
};

export function PhaseBadge({ hackathon }: { hackathon: Parameters<typeof getPhase>[0] }) {
  const p = getPhase(hackathon);
  return (
    <Badge tone={PHASE_TONES[p]} dot>
      {p === "live" && <span className="sr-only">Live: </span>}
      {PHASE_LABEL[p]}
    </Badge>
  );
}
