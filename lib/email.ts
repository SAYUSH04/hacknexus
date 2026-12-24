import "server-only";

/**
 * Sends an email through Resend when RESEND_API_KEY and EMAIL_FROM are set.
 * Without them (local development) it prints the message to the server log,
 * so flows like password reset still work end to end.
 */
/** True when Resend is configured, so emails really leave the server. */
export function emailEnabled() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }) {
  // Generated staff logins (name@hnx.local) are not real mailboxes.
  if (to.toLowerCase().endsWith(".local")) return { delivered: false };
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    console.info(`\n[email:dev] To: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return { delivered: false };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, text }),
  });
  if (!res.ok) console.error("[email] send failed", res.status, await res.text().catch(() => ""));
  return { delivered: res.ok };
}

export function appUrl(req?: Request) {
  // RENDER_EXTERNAL_URL is set by Render, where the backup sites run (render.yaml).
  const env = process.env.APP_URL ?? process.env.AUTH_URL ?? process.env.RENDER_EXTERNAL_URL;
  if (env) return env.replace(/\/$/, "");
  if (req) return new URL(req.url).origin;
  return "http://localhost:3000";
}
