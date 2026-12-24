import { teamDeadline } from "./phase";

/** The one thing a participant should do next for an event, in the order the event happens. */
export type NextStep = { title: string; detail: string; href: string; action: string; until?: Date };

type Input = {
  event: { slug: string; startsAt: Date; endsAt: Date; submissionDeadline: Date; resultsPublishedAt: Date | null; minTeamSize: number; mode: string };
  registration: string;
  checkedIn: boolean;
  certificate: boolean;
  /** Null until they're on a team. */
  team: { id: string; name: string; needsName: boolean; members: number; extendedUntil: Date | null; submission: "DRAFT" | "SUBMITTED" | null } | null;
  isLeader: boolean;
  /** Holds the login of a one-login team, so also everyone's passes. */
  runsTeam: boolean;
};

export function nextStep({ event: h, registration, checkedIn, certificate, team, isLeader, runsTeam }: Input, now = new Date()): NextStep | null {
  const page = `/my/events/${h.slug}`;
  if (h.resultsPublishedAt) {
    if (certificate) return { title: "Your certificate is ready", detail: runsTeam ? "Download your teammates' certificates too, and pass them on." : "Download it, or share its verification link.", href: "/my/certificates", action: "Open certificates" };
    return { title: "Results are out", detail: "See who won.", href: `/hackathons/${h.slug}/results`, action: "See results" };
  }
  if (registration === "PENDING") return { title: "Waiting for approval", detail: "An organiser is checking your registration. You'll get a notification.", href: page, action: "See your event" };
  if (registration !== "APPROVED") return null;

  const deadline = team ? teamDeadline(h, team) : h.submissionDeadline;
  if (now > deadline) {
    if (team?.submission === "SUBMITTED") return { title: "Submitted. Judging comes next", detail: "Have your demo ready. You'll get a notification when results are out.", href: `/teams/${team.id}/submission`, action: "See your project" };
    return team ? { title: "The deadline has passed", detail: "Your project wasn't submitted. Talk to an organiser: they can give your team extra time.", href: page, action: "See your event" } : null;
  }
  if (!team) return { title: "Get on a team", detail: "Create one, or open a join link from a teammate.", href: page, action: "Find your team", until: deadline };
  const teamPage = `/teams/${team.id}`;
  if (team.members < h.minTeamSize) {
    return { title: runsTeam ? "Add your teammates" : "Your team needs more people", detail: `You need at least ${h.minTeamSize} people to submit, and ${team.members} ${team.members === 1 ? "is" : "are"} on the team.`, href: teamPage, action: runsTeam ? "Add them" : "Open your team", until: deadline };
  }
  if (team.needsName && isLeader) return { title: "Choose a team name", detail: `You're ${team.name} until you do.`, href: teamPage, action: "Name your team" };
  if (now < h.startsAt) {
    if (h.mode !== "ONLINE" && !checkedIn) return { title: runsTeam ? "Have your team's passes ready" : "Have your pass ready", detail: runsTeam ? "Show one QR pass per person at the entrance. Take screenshots in case the Wi-Fi is slow." : "Show your QR pass at the entrance.", href: runsTeam ? teamPage : page, action: runsTeam ? "Open team passes" : "Open your pass" };
    return { title: "You're all set", detail: "Submissions open when hacking starts.", href: page, action: "See the schedule", until: h.startsAt };
  }
  if (team.submission === "SUBMITTED") return { title: "Your project is submitted", detail: "You can keep improving it until the deadline.", href: `${teamPage}/submission`, action: "Edit it", until: deadline };
  if (team.submission === "DRAFT") return { title: "Submit your project", detail: "It's still a draft, and a draft doesn't count. Open it and press Submit project.", href: `${teamPage}/submission`, action: "Open your draft", until: deadline };
  return { title: "Start your submission", detail: "A title and a short description are enough for a first draft.", href: `${teamPage}/submission`, action: "Start now", until: deadline };
}
