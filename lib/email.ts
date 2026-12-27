import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Email goes out through a Gmail account (GMAIL_USER + GMAIL_APP_PASSWORD), which is
 * free and needs no domain, or through Resend (RESEND_API_KEY + EMAIL_FROM), which
 * needs a verified domain to reach anyone but its owner. Gmail wins when both are set.
 * With neither (local development) messages are printed to the server log, so flows
 * like password reset still work end to end.
 */
export type Attachment = { filename: string; content: Buffer; contentType: string };
export type Email = { to: string; subject: string; text: string; attachments?: Attachment[] };
export type EmailResult = { delivered: boolean; error?: string };

function gmail() {
  const user = process.env.GMAIL_USER?.trim();
  // Google shows the app password in groups of four; the spaces aren't part of it.
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  return user && pass ? { user, pass } : null;
}

function resend() {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  return key && from ? { key, from } : null;
}

/** The address emails come from, or null when email isn't set up. */
export function emailSender() {
  return gmail()?.user ?? resend()?.from ?? null;
}

/** True when a mail service is configured, so emails really leave the server. */
export function emailEnabled() {
  return emailSender() !== null;
}

/**
 * Generated logins (name@hnx.local) aren't mailboxes. Neither are the demo accounts and
 * the first admin (@hacknexus.dev): we don't own that domain, so a password reset link
 * sent there would land with whoever does.
 */
export function isRealMailbox(address: string) {
  return !/(\.local|@hacknexus\.dev)$/i.test(address.trim());
}

function gmailTransport({ user, pass }: { user: string; pass: string }) {
  // Tests run a stand-in mail server on this machine. It can only ever point at localhost.
  const testPort = Number(process.env.EMAIL_TEST_SMTP_PORT);
  return nodemailer.createTransport({
    ...(testPort ? { host: "127.0.0.1", port: testPort, secure: false, ignoreTLS: true } : { host: "smtp.gmail.com", port: 465, secure: true }),
    auth: { user, pass },
    // Gmail refuses accounts that sign in too often, so a batch shares a few connections.
    pool: true,
    maxConnections: 3,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

async function viaGmail(transport: Transporter, user: string, { to, subject, text, attachments }: Email): Promise<EmailResult> {
  try {
    await transport.sendMail({ from: { name: "HackNexus", address: user }, to: { name: "", address: to }, subject, text, attachments });
    return { delivered: true };
  } catch (e) {
    const { code, responseCode, message } = e as { code?: string; responseCode?: number; message?: string };
    console.error("[email] Gmail send failed", code, responseCode, message);
    if (code === "EAUTH") return { delivered: false, error: "Gmail refused the sign-in. Check GMAIL_USER and GMAIL_APP_PASSWORD (an app password, not your normal one)." };
    if (/5\.4\.5|sending limit/i.test(message ?? "")) return { delivered: false, error: "Gmail's daily sending limit is used up. It opens again within 24 hours." };
    return { delivered: false, error: "Gmail didn't accept the message. The server log has the details." };
  }
}

async function viaResend({ key, from }: { key: string; from: string }, { to, subject, text, attachments }: Email): Promise<EmailResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, text, attachments: attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64"), content_type: a.contentType })) }),
    });
    if (res.ok) return { delivered: true };
    console.error("[email] Resend send failed", res.status, await res.text().catch(() => ""));
    if (res.status === 403) return { delivered: false, error: "Resend refused the message. Without a verified domain it only delivers to your own Resend address." };
  } catch (e) {
    console.error("[email] Resend send failed", e);
  }
  return { delivered: false, error: "Resend didn't accept the message. The server log has the details." };
}

/** Sends many emails, a few at a time. Never throws: each result says how that one went. */
export async function sendEmails(emails: Email[]): Promise<EmailResult[]> {
  const g = gmail();
  const r = resend();
  const transport = g && emails.some((m) => isRealMailbox(m.to)) ? gmailTransport(g) : null;
  const send = async (m: Email): Promise<EmailResult> => {
    if (!g && !r) {
      if (!m.to.toLowerCase().endsWith(".local")) console.info(`\n[email:dev] To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n`);
      return { delivered: false, error: "Email isn't set up." };
    }
    if (!isRealMailbox(m.to)) return { delivered: false, error: "That address isn't a real mailbox." };
    return g ? viaGmail(transport!, g.user, m) : viaResend(r!, m);
  };
  const results: EmailResult[] = [];
  try {
    for (let i = 0; i < emails.length; i += 5) results.push(...(await Promise.all(emails.slice(i, i + 5).map(send))));
  } finally {
    transport?.close();
  }
  return results;
}

export async function sendEmail(email: Email): Promise<EmailResult> {
  return (await sendEmails([email]))[0];
}

export function appUrl(req?: Request) {
  // RENDER_EXTERNAL_URL is set by Render, where the backup sites run (render.yaml).
  const env = process.env.APP_URL ?? process.env.AUTH_URL ?? process.env.RENDER_EXTERNAL_URL;
  if (env) return env.replace(/\/$/, "");
  if (req) return new URL(req.url).origin;
  return "http://localhost:3000";
}
