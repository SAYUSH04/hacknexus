/**
 * Extras that are hidden to keep the site simple. The code, pages and data are
 * all still there: to bring some back, set NEXT_PUBLIC_SHOW_EXTRAS to a comma
 * separated list (e.g. "assistant,similarity") and redeploy.
 *
 * This only hides things from the screens. Who may use what is still decided
 * by requireRole / apiRole on the server.
 */
const shown = (process.env.NEXT_PUBLIC_SHOW_EXTRAS ?? "").split(",").map((s) => s.trim());

export const extras = {
  /** "Similarity" tab that compares submissions with each other. */
  similarity: shown.includes("similarity"),
  /** Logins for sponsors: representatives, profile sharing, the talent list. Logos stay either way. */
  sponsorLogins: shown.includes("sponsor-logins"),
  /** "Ask about this event" chat box. The FAQ stays either way. */
  assistant: shown.includes("assistant"),
  /** Suggested teammates and teams. The "Teams looking for members" list stays either way. */
  matching: shown.includes("matching"),
  /** A separate queue page for assigned projects. Without it, judges score from the hackathon ID page. */
  judgeQueue: shown.includes("judge-queue"),
};
