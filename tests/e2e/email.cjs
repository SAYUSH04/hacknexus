/* Email through Gmail, against a stand-in mail server on this machine. Starts its own
 * copy of the app with email switched on, so it needs a build and a freshly seeded database. */
const net = require("net");
const path = require("path");
const { spawn } = require("child_process");
const { sql, launch, ART, isExpectedConsoleError } = require("./_helpers.cjs");

const PORT = 3111, SMTP_PORT = 3997, BASE = `http://localhost:${PORT}`;
const PASS = "abcdefghijklmnop";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };

const inbox = [];
let refuse = null, connections = 0;
/** Just enough of a mail server: one AUTH PLAIN sign-in, then any number of messages. */
const smtp = net.createServer((s) => {
  connections++;
  let buf = "", mail = null, inData = false;
  s.on("error", () => {});
  s.write("220 test\r\n");
  s.on("data", (d) => {
    buf += d;
    for (;;) {
      if (inData) {
        const end = buf.indexOf("\r\n.\r\n");
        if (end < 0) return;
        const raw = buf.slice(0, end).replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
        buf = buf.slice(end + 5); inData = false;
        inbox.push({ ...mail, raw });
        s.write("250 ok\r\n");
        continue;
      }
      const nl = buf.indexOf("\r\n");
      if (nl < 0) return;
      const line = buf.slice(0, nl); buf = buf.slice(nl + 2);
      if (/^EHLO/i.test(line)) s.write("250-test\r\n250 AUTH PLAIN\r\n");
      else if (/^AUTH PLAIN/i.test(line)) {
        const [, user, pass] = Buffer.from(line.split(" ")[2], "base64").toString().split("\0");
        s.write(refuse !== "login" && user === "sender@gmail.com" && pass === PASS ? "235 ok\r\n" : "535 5.7.8 Username and Password not accepted\r\n");
      } else if (/^MAIL FROM/i.test(line)) {
        mail = { from: line.match(/<(.*?)>/)[1] };
        s.write(refuse === "limit" ? "550 5.4.5 Daily user sending limit exceeded\r\n" : "250 ok\r\n");
      } else if (/^RCPT TO/i.test(line)) { mail.to = line.match(/<(.*?)>/)[1]; s.write("250 ok\r\n"); }
      else if (/^DATA/i.test(line)) { inData = true; s.write("354 go\r\n"); }
      else if (/^QUIT/i.test(line)) s.end("221 bye\r\n");
      else s.write("250 ok\r\n");
    }
  });
});
const until = async (f, ms = 10_000) => { for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 100))) if (await f()) return true; return false; };

(async () => {
  await new Promise((r) => smtp.listen(SMTP_PORT, "127.0.0.1", r));
  const app = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-p", String(PORT)], {
    cwd: path.join(__dirname, "..", ".."), stdio: "ignore",
    // The app password is typed the way Google shows it, in groups of four.
    env: { ...process.env, APP_URL: BASE, AUTH_URL: BASE, GMAIL_USER: "sender@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop", RESEND_API_KEY: "", EMAIL_FROM: "", EMAIL_TEST_SMTP_PORT: String(SMTP_PORT) },
  });
  const browser = await launch();
  try {
    ok(await until(() => fetch(`${BASE}/offline`).then((r) => r.ok, () => false), 30_000), "the app starts with email switched on");
    sql(`delete from "RateLimit"`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => {
    // The 502s are the two refusals this test causes on purpose.
    if (m.type() === "error" && !/status of 502/.test(m.text()) && !isExpectedConsoleError(m.text())) errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    const post = (url, data) => ctx.request.post(BASE + url, { data });

    // ── Password reset, signed out ──
    const reg = await post("/api/auth/register", { name: "Mina Mail", email: "mina@example.com", password: "tidal-Lantern-47" });
    ok(reg.status() === 201, "someone signs up with their own address");
    await post("/api/auth/forgot-password", { email: "mina@example.com" });
    ok(await until(() => inbox.length === 1), "a password reset is emailed");
    const m = inbox[0] ?? { raw: "" };
    ok(m.to === "mina@example.com" && m.from === "sender@gmail.com" && /^From: HackNexus <sender@gmail\.com>/m.test(m.raw), "from the Gmail account, to the right person");
    const link = m.raw.match(/http:\/\/\S+reset-password\?token=\S+/)?.[0];
    ok(Boolean(link), "with a link to this site");
    await page.goto(link);
    const token = new URL(link).searchParams.get("token");
    ok((await post("/api/auth/reset-password", { token, password: "copper-Meadow-83" })).ok(), "the link from the email works");
    ok(await until(() => inbox.some((x) => /password was changed/.test(x.raw))), "and the change is confirmed by email");

    // ── Addresses that aren't mailboxes ──
    inbox.length = 0;
    sql(`update "User" set email='judge-x@hnx.local' where email='judge1@hacknexus.dev'`);
    await post("/api/auth/forgot-password", { email: "admin@hacknexus.dev" });
    await post("/api/auth/forgot-password", { email: "judge-x@hnx.local" });
    ok(await until(() => sql(`select count(*) from "PasswordResetToken" t join "User" u on u.id=t."userId" where u.email in ('admin@hacknexus.dev','judge-x@hnx.local')`) === "2"), "resets for the first admin and a made-up login are handled");
    await page.waitForTimeout(1000);
    ok(inbox.length === 0, "but nothing is emailed to @hacknexus.dev or @hnx.local");

    // ── The organiser's test button ──
    await page.goto(`${BASE}/login`);
    await page.fill("#email", "admin@hacknexus.dev"); await page.fill("#password", "Password123");
    await page.click("button[type=submit]");
    await page.waitForURL("**/dashboard");
    const box = page.getByLabel("Send a test email to"), send = page.getByRole("button", { name: "Send a test email" });
    ok((await box.inputValue()) === "", "no test address is filled in for an admin without a real mailbox");
    await box.fill("sayhello@example.com"); await send.click();
    await page.getByText("Sent to sayhello@example.com").waitFor();
    ok(inbox.length === 1 && inbox[0].to === "sayhello@example.com", "the test email arrives");
    await page.screenshot({ path: path.join(ART, "shots", "email-on.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.screenshot({ path: path.join(ART, "shots", "email-on-phone.png") });
    await page.setViewportSize({ width: 1280, height: 900 });
    await box.fill("sayhello@example.com"); refuse = "login"; await send.click();
    ok(await page.getByText("Gmail refused the sign-in").waitFor().then(() => true, () => false), "a wrong app password is explained");
    refuse = "limit"; await send.click();
    ok(await page.getByText("daily sending limit is used up").waitFor().then(() => true, () => false), "so is the daily limit");
    refuse = null;

    // ── Many at once ──
    inbox.length = 0; connections = 0;
    sql(`update "User" set email=replace(email,'@hacknexus.dev','@example.com') where email like 'participant%'`);
    const hid = sql(`select "hackathonId" from "Registration" r join "User" u on u.id=r."userId" where u.email like 'participant%' group by 1 order by count(*) desc limit 1`);
    const ids = sql(`select r.id from "Registration" r join "User" u on u.id=r."userId" where r."hackathonId"='${hid}' and u.email like 'participant%'`).split("\n");
    sql(`update "Registration" set status='PENDING' where id in (${ids.map((i) => `'${i}'`).join()})`);
    const bulk = await ctx.request.fetch(`${BASE}/api/hackathons/${hid}/registrations`, { method: "POST", data: { ids, status: "APPROVED" } });
    ok(bulk.ok(), `${ids.length} registrations approved together (${bulk.status()})`);
    ok(await until(() => inbox.length === ids.length) && new Set(inbox.map((x) => x.to)).size === ids.length, `each of them gets one email (${inbox.length})`);
    ok(connections <= 3, `over at most 3 Gmail sign-ins (${connections})`);
    ok(errors.length === 0, `no page errors ${errors.join(" | ")}`);
  } finally {
    await browser.close();
    app.kill();
    smtp.close();
  }
  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
