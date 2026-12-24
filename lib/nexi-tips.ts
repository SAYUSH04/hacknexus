/**
 * What Nexi says on each page. The first tip that matches the path wins, so
 * put specific paths before general ones. Keep lines short: they sit in a
 * speech bubble on a phone.
 */
export type NexiMood = "wave" | "cheer" | "work" | "think" | "sleep" | "oops";
export type NexiTip = { mood: NexiMood; text: string };

type Rule = { match: RegExp; roles?: string[]; tips: NexiTip[] };

const RULES: Rule[] = [
  // Public
  { match: /^\/$/, tips: [
    { mood: "wave", text: "Hi! I'm Nexi. I keep your whole hackathon in one place." },
    { mood: "think", text: "Browse the events, or make an account to register in a minute." },
  ] },
  { match: /^\/hackathons\/[^/]+\/results$/, tips: [
    { mood: "cheer", text: "These are the winners! Tap a project to see the demo." },
  ] },
  { match: /^\/hackathons\/[^/]+$/, tips: [
    { mood: "work", text: "Everything about this event is here: dates, prizes, rules and the schedule." },
    { mood: "think", text: "Registering? You can form or join a team right after." },
  ] },
  { match: /^\/hackathons$/, tips: [
    { mood: "think", text: "Pick an event that's open for registration to get started." },
  ] },
  { match: /^\/join\//, tips: [
    { mood: "wave", text: "A teammate wants you! Join here and you're registered too." },
  ] },
  { match: /^\/verify/, tips: [
    { mood: "work", text: "Type a certificate ID like HNX-ABCD-1234 and I'll check it's real." },
  ] },

  // Participant
  { match: /^\/dashboard$/, roles: ["PARTICIPANT"], tips: [
    { mood: "wave", text: "Welcome back! The green card shows what to do next." },
    { mood: "think", text: "The progress bar goes: registered → approved → team → checked in → submitted." },
    { mood: "work", text: "See “Turn on alerts” at the top? Tap it so urgent news reaches your phone." },
  ] },
  { match: /^\/my\/events\/[^/]+$/, tips: [
    { mood: "work", text: "Your check-in QR code is here. Show it at the desk when you arrive." },
    { mood: "think", text: "Stuck? Use the help request so a mentor can find you." },
  ] },
  { match: /^\/my\/events$/, tips: [{ mood: "think", text: "All your registrations. Open one for your QR code and schedule." }] },
  { match: /^\/my\/certificates$/, tips: [{ mood: "cheer", text: "Your certificates! Each one has a link anyone can verify." }] },
  { match: /^\/teams\/[^/]+\/submission$/, tips: [
    { mood: "work", text: "Add your repo and demo links, then submit. You can edit until the deadline." },
    { mood: "think", text: "A short, clear description helps judges a lot." },
  ] },
  { match: /^\/teams\/[^/]+$/, tips: [
    { mood: "work", text: "Share your join link with teammates, then head to Submission when you're ready." },
  ] },
  { match: /^\/teams$/, tips: [{ mood: "think", text: "Create a team, or open a join link from a teammate." }] },
  { match: /^\/notifications$/, tips: [{ mood: "work", text: "Everything I've told you lives here. Urgent ones are marked." }] },
  { match: /^\/profile$/, tips: [{ mood: "think", text: "Add your skills so teams looking for people can find you." }] },

  // Judge
  { match: /^\/judge\/h\/[^/]+\/[^/]+$/, tips: [
    { mood: "work", text: "Score each criterion, add a note, then submit. Drafts save as you go." },
    { mood: "think", text: "Know this team personally? Flag a conflict and it goes to someone else." },
  ] },
  { match: /^\/judge/, tips: [
    { mood: "wave", text: "Hi judge! Enter the event's hackathon ID to see the teams." },
    { mood: "think", text: "Claim a scorecard and it's yours. Nobody else scores the same one." },
  ] },

  // Volunteer, mentor, sponsor
  { match: /^\/volunteer\/[^/]+$/, tips: [
    { mood: "work", text: "Scan a QR code or search a name to check someone in." },
    { mood: "think", text: "Walk-in? Register them right here at the desk." },
  ] },
  { match: /^\/volunteer$/, tips: [{ mood: "wave", text: "Pick your event to open the check-in desk." }] },
  { match: /^\/mentor/, tips: [{ mood: "work", text: "Post office-hour slots so teams can book you, and answer help requests here." }] },
  { match: /^\/sponsor/, tips: [{ mood: "think", text: "See how many people your booth reached and the talent who opted in." }] },

  // Admin
  { match: /^\/admin\/hackathons\/new$/, tips: [
    { mood: "work", text: "Name, dates and capacity first. You can fine-tune everything later." },
  ] },
  { match: /^\/admin\/hackathons\/[^/]+\/setup$/, tips: [
    { mood: "think", text: "Pick a rubric preset to fill in judging criteria and weights in one go." },
    { mood: "work", text: "Auto tie-breaks use the heaviest criterion, then the earlier submission." },
  ] },
  { match: /^\/admin\/hackathons\/[^/]+\/registrations$/, tips: [
    { mood: "work", text: "Tick several people to approve them in one go. Each gets a notification." },
  ] },
  { match: /^\/admin\/hackathons\/[^/]+\/teams$/, tips: [
    { mood: "think", text: "A team ran into trouble? Give just them extra time to submit." },
    { mood: "work", text: "Took sign-ups with a Google Form? Import its answers and the teams register themselves." },
  ] },
  { match: /^\/admin\/hackathons\/[^/]+\/judging\/paper$/, tips: [
    { mood: "work", text: "Drop in photos or a scanned PDF. I read the ticks, you check them before they count." },
    { mood: "think", text: "Best photos: the whole page flat, all four corner squares showing." },
  ] },
  { match: /^\/admin\/backups$/, tips: [
    { mood: "work", text: "Start this on a laptop that stays plugged in, and I'll save a fresh copy every 10 minutes." },
  ] },
  { match: /^\/admin\/score-sheets$/, tips: [
    { mood: "wave", text: "Tell me the hackathon ID and what to score. I'll make the paper sheets." },
  ] },
  { match: /^\/admin\/hackathons\/[^/]+\/judging/, tips: [
    { mood: "think", text: "Wide score spreads are highlighted. Worth a second look before publishing." },
    { mood: "cheer", text: "When every scorecard is in, publish results and I'll tell everyone." },
  ] },
  { match: /^\/admin\/hackathons\/[^/]+\/operations$/, tips: [
    { mood: "work", text: "Tick Urgent on an announcement to put it full-screen on every phone." },
  ] },
  { match: /^\/admin\/hackathons\/[^/]+\/screen$/, tips: [
    { mood: "cheer", text: "Open the projector link on the big screen, then reveal winners one by one." },
  ] },
  { match: /^\/admin\/hackathons\/[^/]+\/certificates$/, tips: [{ mood: "work", text: "Issue certificates after results are published." }] },
  { match: /^\/admin\/hackathons\/[^/]+$/, tips: [
    { mood: "work", text: "This is mission control. Download a backup spreadsheet before the big day." },
  ] },
  { match: /^\/admin\/staff$/, tips: [
    { mood: "work", text: "Make judge and volunteer logins in bulk. Passwords show once, so print the slips." },
  ] },
  { match: /^\/admin/, tips: [{ mood: "wave", text: "Hi organiser! Pick an event, or create a new one." }] },
  { match: /^\/dashboard$/, tips: [{ mood: "wave", text: "Welcome back! Your events are below." }] },
];

/** The tips for a page, or none. */
export function tipsFor(pathname: string, role?: string): NexiTip[] {
  for (const r of RULES) {
    if (!r.match.test(pathname)) continue;
    if (r.roles && (!role || !r.roles.includes(role))) continue;
    return r.tips;
  }
  return [];
}

/** What Nexi says when something goes right or wrong anywhere in the app. */
export const CHEERS = ["Nice one!", "Done and dusted!", "Woohoo!", "That worked!", "High five!", "Saved!"];
export const OOPS = ["Uh-oh. Check the message and try again.", "Hmm, that didn't work.", "Oops! Nothing's lost, try again."];
