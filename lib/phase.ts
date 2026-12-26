// Pure helpers shared by server and client code.

export type PhaseKey = "draft" | "archived" | "completed" | "upcoming" | "registration" | "closed" | "live" | "judging" | "results";

type Dates = {
  status: "DRAFT" | "PUBLISHED" | "COMPLETED" | "ARCHIVED";
  registrationOpensAt: Date | string;
  registrationClosesAt: Date | string;
  startsAt: Date | string;
  endsAt: Date | string;
  resultsPublishedAt?: Date | string | null;
};

export const PHASE_LABEL: Record<PhaseKey, string> = {
  draft: "Draft",
  archived: "Archived",
  completed: "Completed",
  upcoming: "Opening soon",
  registration: "Registration open",
  closed: "Registration closed",
  live: "Live now",
  judging: "Judging",
  results: "Results out",
};

export function getPhase(h: Dates, now = new Date()): PhaseKey {
  if (h.status === "DRAFT") return "draft";
  if (h.status === "ARCHIVED") return "archived";
  if (h.resultsPublishedAt) return "results";
  if (h.status === "COMPLETED") return "completed";
  const t = now.getTime();
  const d = (v: Date | string) => new Date(v).getTime();
  if (t < d(h.registrationOpensAt)) return "upcoming";
  if (t <= d(h.registrationClosesAt) && t < d(h.endsAt)) return "registration";
  if (t < d(h.startsAt)) return "closed";
  if (t <= d(h.endsAt)) return "live";
  return "judging";
}

export function isRegistrationOpen(h: Dates, now = new Date()) {
  return (
    h.status === "PUBLISHED" &&
    now >= new Date(h.registrationOpensAt) &&
    now <= new Date(h.registrationClosesAt)
  );
}

/** When a team's submissions close: the event's deadline, or later if an organiser gave that team extra time. */
export function teamDeadline(event: { submissionDeadline: Date; resultsPublishedAt?: Date | null }, team: { extendedUntil: Date | null }) {
  // Published results are final, so extra time ends there.
  if (!team.extendedUntil || event.resultsPublishedAt || team.extendedUntil <= event.submissionDeadline) return event.submissionDeadline;
  return team.extendedUntil;
}
