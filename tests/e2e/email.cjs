/* Email through Gmail, against a stand-in mail server on this machine. Starts its own
 * copy of the app with email switched on, so it needs a build and a freshly seeded database. */
const net = require("net");
const path = require("path");
const zlib = require("zlib");
const { spawn } = require("child_process");
const jsQR = require("jsqr").default ?? require("jsqr");
const { PDFDocument, PDFName, PDFRawStream } = require("pdf-lib");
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

/** What each page's QR code says, read back from the PDF attached to an email. */
async function passesIn(raw) {
  const part = raw.split(/^--.*$/m).find((p) => /Content-Type: application\/pdf/i.test(p));
  if (!part) return [];
  const pdf = await PDFDocument.load(Buffer.from(part.slice(part.search(/\r?\n\r?\n/)).replace(/\s/g, ""), "base64"));
  return pdf.getPages().map((page) => {
    const images = page.node.Resources().lookup(PDFName.of("XObject"));
    const image = images.entries().map(([, ref]) => pdf.context.lookup(ref)).find((o) => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));
    const size = image.dict.get(PDFName.of("Width")).asNumber(), rgb = zlib.inflateSync(image.contents), rgba = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let i = 0; i < size * size; i++) for (let c = 0; c < 3; c++) rgba[i * 4 + c] = rgb[i * 3 + c];
    return jsQR(rgba, size, size)?.data;
  });
}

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

    // ── Team leads get their login and passes ──
    inbox.length = 0;
    const H = sql(`select id from "Hackathon" where slug='nexus-hack-winter'`);
    await post(`/api/hackathons/${H}/team-logins`, { teams: [{ name: "Mail One", lead: "Asha Rao", email: "asha.lead@example.com" }, { name: "Mail Two", lead: "Omar Khan", email: "omar.lead@example.com" }, { name: "Paper Only", lead: "Lena Das" }] });
    const teamId = (n) => sql(`select id from "Team" where name='${n}'`);
    const one = teamId("Mail One");
    ok((await post(`/api/admin/teams/${one}/members`, { name: "Ravi Iyer" })).ok(), "a teammate without an email is on the team");
    // As a form import leaves it: not yet set to one login.
    sql(`update "Team" set "oneLogin"=false where id='${one}'`);
    const signIn = async (email, password) => {
      const c = await browser.newContext(), p = await c.newPage();
      await p.goto(`${BASE}/login`); await p.fill("#email", email); await p.fill("#password", password); await p.click("button[type=submit]");
      const inside = await p.waitForURL(/\/(dashboard|set-password)/, { timeout: 8000 }).then(() => true, () => false);
      return { c, p, inside };
    };
    await page.goto(`${BASE}/admin/hackathons/${H}/teams`);
    const dialog = page.getByRole("dialog"), row = (n) => dialog.locator("li", { hasText: n });
    const openList = async () => { await page.getByRole("button", { name: "Email logins and passes" }).click(); await dialog.waitFor(); for (const b of await dialog.getByRole("checkbox").all()) if (await b.isEnabled()) await b.uncheck(); };
    await page.getByRole("button", { name: "Email logins and passes" }).click();
    ok((await row("Mail One").getByRole("checkbox").isChecked()) && (await row("Paper Only").getByRole("checkbox").isDisabled()) && (await row("Paper Only").getByText("No email").isVisible()), "leads with an email are ticked, the one without is pointed out");
    await page.screenshot({ path: path.join(ART, "shots", "email-leads.png") });
    await page.keyboard.press("Escape");
    await openList();
    await row("Mail One").getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Send 1 email" }).click();
    await row("Mail One").getByText(/^Sent /).waitFor();
    ok(inbox.length === 1 && inbox[0].to === "asha.lead@example.com", "only the ticked lead is emailed, and the list says when");
    const passwordIn = (x) => x?.raw.match(/^Password: (\S+)/m)?.[1];
    const first = passwordIn(inbox[0]);
    const codes = sql(`select 'hnx:'||r."checkInCode" from "TeamMember" m join "Registration" r on r."userId"=m."userId" and r."hackathonId"=m."hackathonId" where m."teamId"='${one}' order by m."joinedAt"`).split("\n");
    const passes = await passesIn(inbox[0]?.raw ?? "");
    ok(codes.length === 2 && passes.join() === codes.join(), "the attached PDF has one page per member, and each QR code scans as that person's pass");
    ok(/1\. Asha Rao\r?\n2\. Ravi Iyer/.test(inbox[0]?.raw ?? ""), "the email names who the passes are for");
    if (process.env.SHOW_EMAIL) console.log(inbox[0]?.raw.split(/^--.*$/m)[1]);
    ok(/^Subject: Congratulations, Mail One is in!/m.test(inbox[0]?.raw ?? "") && /Congratulations! Your team, Mail One,/.test(inbox[0]?.raw ?? "") && /see you there!/.test(inbox[0]?.raw ?? "") && !/8:15/.test(inbox[0]?.raw ?? ""), "it opens with a welcome and ends with a goodbye");
    ok(sql(`select "oneLogin" from "Team" where id='${one}'`) === "t", "the team is run by its lead's login");
    ok(!sql(`select metadata::text from "AuditLog" where action='team.email_lead'`).includes("example.com"), "the log keeps no address or password");

    // A failed email changes nothing.
    await page.reload(); await openList();
    await row("Mail One").getByRole("checkbox").check();
    ok(await dialog.getByText("replaces the password in the old one").isVisible(), "sending again warns that the old password stops working");
    refuse = "limit";
    await dialog.getByRole("button", { name: "Send 1 email" }).click();
    ok(await row("Mail One").getByText("daily sending limit is used up").waitFor().then(() => true, () => false), "a refused email is reported on that team");
    refuse = null;
    const asha = await signIn("asha.lead@example.com", first);
    ok(asha.inside, "and the password from the first email still works");
    await asha.p.waitForURL("**/set-password");
    await asha.p.fill("#currentPassword", first); await asha.p.fill("#newPassword", "maple-Harbor-29"); await asha.p.fill("#confirm", "maple-Harbor-29");
    await asha.p.getByRole("button", { name: "Save and continue" }).click(); await asha.p.waitForURL("**/dashboard");

    // Once they have their own password, only the passes go out.
    inbox.length = 0;
    sql(`update "Hackathon" set slug='npm-run-build' where id='${H}'`);
    await page.reload(); await openList();
    await row("Mail One").getByRole("checkbox").check(); await dialog.getByRole("button", { name: "Send 1 email" }).click();
    ok(await until(() => inbox.length === 1) && !passwordIn(inbox[0]) && (await passesIn(inbox[0].raw)).length === 2, "a lead who signed in gets the passes without a password");
    ok(/^Registration starts at 8:15 am, so please reach the venue by then\.\r?$/m.test(inbox[0]?.raw ?? ""), "an event's arrival time is in its own emails only");
    if (process.env.SHOW_EMAIL) console.log(inbox[0]?.raw.split(/^--.*$/m)[1]);
    const again = await signIn("asha.lead@example.com", "maple-Harbor-29");
    ok(again.inside, "and keeps their own password");
    ok((await again.c.request.get(`${BASE}/api/admin/teams/${teamId("Mail Two")}/passes`)).status() === 403, "a lead can't download another team's passes");

    // A corrected address is ticked again, and the lead without an email gets a slip of their own.
    const omar = sql(`select "leaderId" from "Team" where name='Mail Two'`);
    const sendTo = (n) => post(`/api/hackathons/${H}/team-emails`, { teamIds: [teamId(n)] });
    ok((await (await sendTo("Mail Two")).json()).results[0].state === "sent" && (await (await sendTo("Paper Only")).json()).results[0].state === "no-email", "a made-up login is never emailed");
    await ctx.request.fetch(`${BASE}/api/admin/teams/${teamId("Mail Two")}/members/${omar}`, { method: "PATCH", data: { name: "Omar Khan", email: "omar.right@example.com" } });
    await page.reload(); await page.getByRole("button", { name: "Email logins and passes" }).click();
    ok((await row("Mail Two").getByRole("checkbox").isChecked()) && !(await row("Mail One").getByRole("checkbox").isChecked()), "a lead whose address was corrected is ticked again; one already emailed isn't");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(ART, "shots", "email-leads-phone.png") });
    await page.setViewportSize({ width: 1280, height: 900 });
    const pdf = await ctx.request.get(`${BASE}/api/admin/teams/${teamId("Paper Only")}/passes`);
    ok(pdf.ok() && (await pdf.body()).subarray(0, 4).toString() === "%PDF", "the organiser can download passes for a lead without email");
    const before = sql(`select password from "User" where id='${omar}'`);
    await row("Paper Only").getByRole("button", { name: "Login slip" }).click();
    await page.getByText("Print login slips").waitFor();
    ok((await dialog.locator("tbody tr").count()) === 1 && sql(`select password from "User" where id='${omar}'`) === before, "a slip for one lead leaves the others' logins alone");
    ok(errors.length === 0, `no page errors ${errors.join(" | ")}`);
  } finally {
    await browser.close();
    app.kill();
    smtp.close();
  }
  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
