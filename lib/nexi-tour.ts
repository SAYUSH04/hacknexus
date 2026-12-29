/**
 * Nexi's first-time tour, one per role. It starts on the dashboard and then
 * points at real things on the one page that person works from.
 *
 * `at` names an element marked data-tour="…". A step whose element isn't on
 * the page (or is folded away) is left out, so the tour never points at nothing.
 * An element can carry data-tour-due with a date, which {due} becomes.
 */
import type { NexiMood } from "@/lib/nexi-tips";

export type TourKind = "lead" | "member" | "volunteer" | "organiser";
export type TourStep = { at?: string; mood: NexiMood; title: string; text: string };

const LAST: TourStep = { at: "account", mood: "cheer", title: "That's it!", text: "To see this again, open the menu here and pick Take the tour. For a tip on any page, tap me." };

const HELP: TourStep = { at: "help", mood: "work", title: "Ask for help", text: "Stuck, or need something? Send a request with your table number and a volunteer comes to you." };
const SUBMIT: TourStep = { at: "submit", mood: "cheer", title: "Submit your project", text: "Add your PPT and links here, then press Submit project. A draft doesn't count. It closes {due}." };

export const TOURS: Record<TourKind, { hello: string; steps: TourStep[] }> = {
  // Holds the one login of a team, so also everyone's passes.
  lead: {
    hello: "I'll show you your team, your QR passes, where to ask for help and where to submit. It takes about 30 seconds.",
    steps: [
      { at: "details", mood: "wave", title: "Your team", text: "Everyone on your team is listed here. Check that each name is spelled right." },
      { at: "passes", mood: "work", title: "Your QR passes", text: "One for each person. Show them at the desk when you arrive, and at meals. Take screenshots in case the Wi-Fi is slow." },
      HELP, SUBMIT, LAST,
    ],
  },
  member: {
    hello: "I'll show you your team, your QR pass, where to ask for help and where to submit. It takes about 30 seconds.",
    steps: [
      { at: "details", mood: "wave", title: "Your team", text: "Your team and the people on it. Manage team opens the full page." },
      { at: "passes", mood: "work", title: "Your QR pass", text: "Show it at the desk when you arrive, and at meals. It's only for you, so don't share it." },
      HELP, SUBMIT, LAST,
    ],
  },
  volunteer: {
    hello: "I'll show you the desk you'll use on the day. It takes about 30 seconds.",
    steps: [
      { at: "duty", mood: "wave", title: "Your duty", text: "This is what you're here for. The tools you need most come first on this page." },
      { at: "scan", mood: "work", title: "Check people in", text: "Start the camera and scan a QR pass. If the Wi-Fi drops, keep going: check-ins are sent later." },
      { at: "lookup", mood: "think", title: "No QR pass?", text: "Search by name or team and check them in by hand." },
      { at: "requests", mood: "work", title: "Help requests", text: "Teams that need help show up here. Tap I'll help first, so two people don't go to the same table." },
      { at: "tasks", mood: "think", title: "Tasks", text: "Jobs from the organisers. Mark yours done when you finish." },
      { at: "other", mood: "think", title: "Stepping in for someone?", text: "The tools of the other duties are folded away here. Open them if you need them." },
      LAST,
    ],
  },
  organiser: {
    hello: "I'll show you the parts of your event page you'll use most. It takes about 30 seconds.",
    steps: [
      { at: "todos", mood: "wave", title: "Start here", text: "What needs you now, most urgent first. It updates by itself." },
      { at: "nav-people", mood: "work", title: "People", text: "Add your judges and volunteers, and choose each volunteer's duty." },
      { at: "nav-teams", mood: "work", title: "Teams", text: "Import teams, send out their logins, and give a team extra time." },
      { at: "nav-operations", mood: "think", title: "Operations", text: "Run the day from here: announcements, help requests and check-in." },
      { at: "nav-judging", mood: "cheer", title: "Judging & results", text: "Follow the scores, then publish the winners." },
      LAST,
    ],
  },
};

const DONE_KEY = "hnx-tour";
/** The page's copy of the account is from when it loaded, so this visit is remembered here. */
const doneNow = new Set<string>();

/** Seen in this browser. The account itself remembers too (User.tourSeenAt); this covers a save that didn't get through. */
export function tourDone(userId: string) {
  if (doneNow.has(userId)) return true;
  try { return (JSON.parse(localStorage.getItem(DONE_KEY) ?? "[]") as string[]).includes(userId); } catch { return false; }
}

/** Remembers it in this browser and on the account, so no other device shows it again. */
export function markTourDone(userId: string) {
  if (doneNow.has(userId)) return;
  doneNow.add(userId);
  try {
    const list = JSON.parse(localStorage.getItem(DONE_KEY) ?? "[]") as string[];
    if (!list.includes(userId)) localStorage.setItem(DONE_KEY, JSON.stringify([...list, userId].slice(-50)));
  } catch { /* the account remembers */ }
  // keepalive: still sent when the page is closed straight away.
  fetch("/api/me/tour", { method: "POST", keepalive: true }).catch(() => { /* offline: this browser remembers */ });
}
