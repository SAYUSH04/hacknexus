/* A whole hackathon from start to finish, the way the real one will run: 10
 * one-login teams (6 from a Google Form, 4 made by hand), 8 volunteers in three
 * duties, 3 judges on phones and 1 on paper, then results, certificates and a
 * restore onto a spare site. The other suites test each piece; this one tests
 * that they fit together, mostly on phone screens.
 * Needs a freshly seeded database, the app built, and the server started with
 * RESTORE_KEY set. Starts a spare site on port 3100 for the restore. */
require("tsx/cjs");
const fs = require("fs");
const path = require("path");
const { spawn, execFileSync } = require("child_process");
const { PDFDocument, rgb } = require("pdf-lib");
const { chromium, devices } = require("playwright");
const { layoutSheet, PAGE } = require("../../lib/score-sheets/layout.ts");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const ROOT = path.join(__dirname, "..", "..");
const PW = "Rehearse-pass-2026";
const PHONE = { ...devices["Pixel 7"], defaultBrowserType: undefined };
const LAPTOP = { viewport: { width: 1360, height: 900 } };
/** Leads whose logins were made without a name give it at their first sign-in. */
const LEAD_NAMES = { "Team 03 lead": "Esha Kulkarni", "Team 04 lead": "Imran Shaikh", "Team 05 lead": "Lata Naidu" };
const SHOTS = path.join(ART, "shots");
const MIN = 60_000, HOUR = 60 * MIN;

(async () => {
  sql(`delete from "RateLimit"`);
  const browser = await launch();
  const errors = [];
  let shots = 0;

  // ── Helpers ──────────────────────────────────────────────────────────
  const watch = (page, who) => {
    page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`${who} ${page.url()} ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`${who} ${page.url()} ${e.message}`));
    page.on("response", (r) => { if (r.status() >= 500) errors.push(`${who} ${r.status()} ${r.url()}`); });
    page.on("dialog", (d) => d.accept());
  };
  const person = async (who, email, password, device, base = BASE) => {
    const ctx = await browser.newContext({ ...device, acceptDownloads: true });
    const page = await ctx.newPage();
    watch(page, who);
    await page.goto(`${base}/login`);
    await page.fill("#email", email); await page.fill("#password", password);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/(dashboard|set-password)/, { timeout: 20000 });
    const go = async (url) => { await page.goto(`${base}${url}`); };
    const call = async (method, url, data) => { const r = await ctx.request.fetch(`${base}${url}`, { method, data }); return { status: r.status(), json: await r.json().catch(() => ({})) }; };
    return { who, ctx, page, go, call };
  };
  /** First sign-in with a login slip. */
  const fromSlip = async (who, slip, device = PHONE) => {
    const s = await person(who, slip.email, slip.password, device);
    await s.page.waitForURL("**/set-password");
    if (await s.page.locator("#name").count()) await s.page.fill("#name", LEAD_NAMES[slip.name] ?? "Nameless");
    await s.page.fill("#currentPassword", slip.password); await s.page.fill("#newPassword", PW); await s.page.fill("#confirm", PW);
    await s.page.getByRole("button", { name: "Save and continue" }).click();
    await s.page.waitForURL("**/dashboard", { timeout: 20000 });
    return s;
  };
  const slipsIn = async (page) => {
    await page.getByText("Print login slips").waitFor({ timeout: 30000 });
    return page.getByRole("dialog").locator("tbody tr").evaluateAll((rows) => rows.map((r) => {
      const [who, email, password] = [...r.children];
      return { name: who.firstChild.textContent, note: who.querySelector("span")?.textContent, email: email.textContent, password: password.textContent };
    }));
  };
  /** Screenshot, and nothing may stick out sideways. */
  const look = async (s, name) => {
    await s.page.waitForLoadState("networkidle").catch(() => {});
    const over = await s.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await s.page.screenshot({ path: path.join(SHOTS, `event-${String(++shots).padStart(2, "0")}-${name}.png`), fullPage: true });
    ok(over <= 0, `${name}: fits the screen${over > 0 ? ` (${over}px too wide)` : ""}`);
  };
  /** Moves the event's clock. Times are minutes from now. */
  const clock = (starts, deadline, ends) => sql(`update "Hackathon" set "startsAt"=now()+interval '${starts} minutes', "submissionDeadline"=now()+interval '${deadline} minutes', "endsAt"=now()+interval '${ends} minutes', "registrationClosesAt"=now()+interval '${Math.min(starts, 60)} minutes' where id='${H}'`);
  let H, SLUG, spare;

  try {
    // ── 1. The organiser sets the event up ─────────────────────────────
    const admin = await person("admin", "admin@hacknexus.dev", "Password123", LAPTOP);
    const a = admin.page;
    await admin.go("/admin/hackathons/new");
    const local = (ms) => { const d = new Date(Date.now() + ms); d.setSeconds(0, 0); return new Date(d - d.getTimezoneOffset() * MIN).toISOString().slice(0, 16); };
    await a.fill("#title", "Rehearsal Hack 2026");
    await a.fill("#description", "Twenty four hours, ten teams, one venue. Build something useful.");
    await a.fill("#location", "Main Auditorium");
    await a.fill("#registrationOpensAt", local(-24 * HOUR)); await a.fill("#registrationClosesAt", local(HOUR));
    await a.fill("#startsAt", local(2 * HOUR)); await a.fill("#submissionDeadline", local(20 * HOUR)); await a.fill("#endsAt", local(24 * HOUR));
    await a.fill("#minTeamSize", "2"); await a.fill("#maxTeamSize", "4");
    await a.fill("#certificateSignatory", "Dr. Meera Iyer");
    // A refused form says why beside the button, however far up the field is.
    const deadline = await a.inputValue("#submissionDeadline");
    const refused = a.getByRole("alert").filter({ hasText: "The event wasn't created" });
    await a.fill("#submissionDeadline", "");
    await a.getByRole("button", { name: "Create draft" }).click();
    await refused.getByText(/whole date and time/).waitFor();
    await a.fill("#submissionDeadline", local(HOUR)); // before hacking starts, which only the server checks
    await a.getByRole("button", { name: "Create draft" }).click();
    await refused.getByText(/due after the event starts/).waitFor();
    await refused.getByRole("button", { name: "Submission deadline" }).click();
    ok(await a.locator("#submissionDeadline").evaluate((el) => el === document.activeElement), "a refused event form says which field is wrong and leads to it");
    ok(await a.inputValue("#title") === "Rehearsal Hack 2026", "a refused event form keeps what was typed");
    await a.fill("#submissionDeadline", deadline);
    await a.getByRole("button", { name: "Create draft" }).click();
    await a.waitForURL(/\/setup$/);
    H = a.url().split("/").at(-2);
    SLUG = sql(`select slug from "Hackathon" where id='${H}'`);
    const E = `/admin/hackathons/${H}`;
    await a.getByLabel("Track name").fill("Open track");
    await a.locator("form", { has: a.getByLabel("Track name") }).getByRole("button", { name: "Add" }).click();
    await a.getByText("Track added").waitFor();
    await look(admin, "admin-setup");
    await a.getByRole("button", { name: "Publish", exact: true }).click();
    await a.getByText("Published. The event is now public.").waitFor();
    ok(sql(`select status from "Hackathon" where id='${H}'`) === "PUBLISHED", "the event is created and published");

    // ── 2. Teams: 6 from the form, then 4 more by hand ─────────────────
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const HEAD = ["Timestamp", "Email Address", "Team Name", "Team Leader Name", "Leader Phone Number", "College Name", "Member 2 Name", "Member 2 Email", "Member 3 Name", "Member 3 Email"];
    const form = [
      ["Byte Bakers", "Asha Rao", "Ravi Kumar", "ravi@form.test", "Meera Nair", ""],
      ["Null Pointers", "Omar Khan", "Lena Das", "", "", ""],
      ["", "Kabir Shah", "Tara Iyer", "tara@form.test", "", ""],
      ["Code Crafters", "Zoya Ali", "Dev Patel", "", "Ira Sen", ""],
      ["Pixel Pirates", "Neel Joshi", "Sana Roy", "", "", ""],
      ["", "Vikram Bose", "Anu George", "", "", ""],
    ].map(([team, lead, m2, e2, m3, e3], i) => ["12/20/2026 10:00:00", `lead${i + 1}@form.test`, team, lead, `+91 90000 0000${i}`, "RV College", m2, e2, m3, e3]);
    await admin.go(`${E}/teams`);
    await a.getByRole("link", { name: "Import from Google Form" }).click();
    await a.waitForURL("**/teams/import");
    await a.setInputFiles("input[type=file]", { name: "answers.csv", mimeType: "text/csv", buffer: Buffer.from([HEAD, ...form].map((r) => r.map(q).join(",")).join("\r\n")) });
    await a.getByRole("button", { name: "Register 6 teams" }).click();
    await a.getByText(/6 teams registered/).waitFor();
    await a.getByRole("link", { name: "Go to teams" }).click();
    await a.waitForURL("**/teams");
    await a.getByRole("button", { name: "Login slips" }).click();
    await a.getByRole("button", { name: /One login per team/ }).click();
    const formSlips = (await slipsIn(a)).sort((x, y) => x.email.localeCompare(y.email)); // the form's order
    ok(formSlips.length === 6 && formSlips.every((s) => /^lead\d@form\.test$/.test(s.email)), `form teams: one slip each, for the lead (${formSlips.length})`);
    await a.keyboard.press("Escape");
    await a.getByRole("button", { name: "Create team logins" }).click();
    await a.fill("#tl-count", "4");
    await a.fill("#tl-list", "Night Owls, Priya Raman");
    await a.getByRole("button", { name: "Create 4 team logins" }).click();
    const handSlips = await slipsIn(a);
    await a.keyboard.press("Escape");
    const names = sql(`select string_agg(name, ',' order by "createdAt", name) from "Team" where "hackathonId"='${H}'`).split(",");
    ok(names.length === 10 && new Set(names).size === 10 && sql(`select bool_and("oneLogin") from "Team" where "hackathonId"='${H}'`) === "t", `10 teams, all with one login, no name twice (${names})`);
    await look(admin, "admin-teams");

    // ── 3. Volunteers and judges ───────────────────────────────────────
    await admin.go(`${E}/people`);
    await a.getByRole("button", { name: "Create volunteer logins" }).click();
    await a.getByRole("button", { name: "Create 8 logins" }).click();
    const crewSlips = await slipsIn(a);
    await a.keyboard.press("Escape");
    await admin.go("/admin/staff");
    await a.getByRole("tab", { name: "Named list" }).click();
    await a.fill("#sa-names", "Judge Anand\nJudge Bela\nJudge Chitra");
    await a.selectOption("#sa-event", H);
    await a.getByRole("button", { name: "Create 3 judge accounts" }).click();
    const judgeSlips = await slipsIn(a);
    await a.keyboard.press("Escape");
    ok(crewSlips.length === 8 && judgeSlips.length === 3, "8 volunteer and 3 judge logins");
    await admin.go(`/volunteer/${H}`);
    await a.getByLabel("Item name").fill("Lunch");
    await a.locator("form", { has: a.getByLabel("Item name") }).getByRole("button", { name: "Add" }).click();
    await a.getByRole("button", { name: "Remove Lunch" }).waitFor();

    // ── 4. Everyone signs in on a phone, before the start ──────────────
    const leads = await Promise.all([...formSlips, ...handSlips].map((s, i) => fromSlip(`lead ${i + 1}`, s)));
    const teamOf = (s) => sql(`select t.id from "Team" t join "User" u on u.id=t."leaderId" where t."hackathonId"='${H}' and u.email='${s.email}'`);
    [...formSlips, ...handSlips].forEach((s, i) => { leads[i].team = teamOf(s); leads[i].name = s.name; });
    ok(leads.every((l) => l.team), "all 10 leads are in and choose a password");
    ok(sql(`select count(*) from "User" where name like '% lead'`) === "0", "nobody is left with a made-up name like \"Team 03 lead\"");
    await look(leads[0], "lead-dashboard");
    const typed = [["Uma Pillai", "Farhan Sheikh", "Gita Menon"], ["Hari Prasad"], ["Isha Verma"], ["Jai Singh", "Kiran Bedi"]];
    for (const [i, mates] of typed.entries()) {
      const l = leads[6 + i];
      await l.page.locator("main").getByRole("link", { name: "Open", exact: true }).click();
      await l.page.waitForURL(`**/my/events/${SLUG}`);
      await l.page.getByRole("link", { name: "Manage team" }).click();
      await l.page.waitForURL(`**/teams/${l.team}`);
      if (i) {
        const name = ["", "Lunar Lab", "Stack Smashers", "Data Dosa"][i];
        await l.page.fill("#name", name);
        await l.page.getByRole("button", { name: "Save changes" }).click();
        await l.page.getByRole("heading", { name, level: 1 }).waitFor();
      }
      for (const m of mates) {
        await l.page.getByLabel("Teammate's full name").fill(m);
        await l.page.getByRole("button", { name: "Add", exact: true }).click();
        await l.page.locator("li", { hasText: m }).first().waitFor();
      }
    }
    await look(leads[6], "lead-team-page");
    await leads[2].go(`/teams/${leads[2].team}`);
    ok(await leads[2].page.getByText("You don't have a team name yet").isVisible(), "a form team without a name is asked for one");
    await leads[2].page.fill("#name", "Chai Coders");
    await leads[2].page.getByRole("button", { name: "Save changes" }).click();
    await leads[2].page.getByRole("heading", { name: "Chai Coders", level: 1 }).waitFor();
    ok((await leads[2].page.locator("li svg[shape-rendering]").count()) === 2, "a form team's lead has a pass for everyone, also a teammate with an email");
    await leads[0].go(`/teams/${leads[0].team}/submission`);
    ok(await leads[0].page.getByText("Submissions open when the hackathon starts.").isVisible(), "submitting waits for the start");
    await look(leads[0], "lead-submission-too-early");

    const crew = await Promise.all(crewSlips.map((s) => fromSlip(s.name, s)));
    const [reg1, reg2, tech1, tech2, tech3, sup1, sup2, sup3] = crew;
    await look(reg1, "volunteer-dashboard");

    // ── 5. The doors open ──────────────────────────────────────────────
    const people = sql(`select r."checkInCode"||'|'||u.name||'|'||t.name from "Registration" r join "User" u on u.id=r."userId" join "TeamMember" m on m."userId"=u.id and m."hackathonId"=r."hackathonId" join "Team" t on t.id=m."teamId" where r."hackathonId"='${H}' order by t.name, m."joinedAt"`).split("\n").map((l) => l.split("|")).map(([code, name, team]) => ({ code, name, team }));
    ok(people.length === 25 && sql(`select count(*) from "Registration" where "hackathonId"='${H}' and status='APPROVED'`) === "25", `25 people registered and approved (${people.length})`);

    // A real camera scan of a pass on a lead's phone, with the phone's own QR picture as the video.
    const lens = path.join(ART, "pass.mjpeg");
    const lab = await browser.newPage({ viewport: { width: 640, height: 480 } });
    const passOf = async (s) => { await s.go(`/teams/${s.team}`); return s.page.locator("li svg[shape-rendering]").first().evaluate((e) => e.outerHTML); };
    await lab.setContent(`<body style="margin:0;background:#777;display:grid;place-items:center;height:480px"><div style="width:260px;background:#fff;padding:8px;transform:rotate(4deg)">${await passOf(leads[0])}</div></body>`);
    const frame = await lab.screenshot({ type: "jpeg", quality: 90 });
    fs.writeFileSync(lens, Buffer.concat(Array(10).fill(frame)));
    await lab.close();
    const camera = await chromium.launch({ ...(process.env.PW_EXECUTABLE_PATH ? { executablePath: process.env.PW_EXECUTABLE_PATH } : {}), args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${lens}`] });
    const camCtx = await camera.newContext({ ...PHONE, storageState: await reg1.ctx.storageState(), permissions: ["camera"] });
    const cam = { page: await camCtx.newPage() };
    watch(cam.page, "camera");
    await cam.page.goto(`${BASE}/volunteer/${H}`);
    await cam.page.getByRole("button", { name: "Start scanning" }).first().click();
    await cam.page.getByText("Verified").waitFor({ timeout: 15000 });
    ok(await cam.page.locator("p.text-lg", { hasText: "Asha Rao" }).isVisible(), "the camera reads a pass off the lead's phone");
    const button = cam.page.getByRole("button", { name: "Check in", exact: true }).first();
    ok(await button.evaluate((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), "after a scan, the check-in button is on the screen without scrolling");
    await cam.page.screenshot({ path: path.join(SHOTS, "event-scan.png") });
    await button.click();
    await cam.page.getByText("Checked in", { exact: true }).first().waitFor();
    await camera.close();

    // Both desks work at once; one searches by team, the other types codes.
    const mine = people.filter((p) => p.name !== "Asha Rao");
    await reg1.go(`/volunteer/${H}`); await reg2.go(`/volunteer/${H}`);
    const byTeam = mine.filter((p) => p.team === "Night Owls");
    await reg1.page.getByLabel("Find a participant").fill("Night Owls");
    for (const p of byTeam) {
      const row = reg1.page.locator("li", { hasText: p.name }).first();
      await row.getByRole("button", { name: "Check in" }).click();
      await row.getByText("inside").waitFor();
    }
    ok(byTeam.length === 4, "a whole team is checked in from one search");
    await look(reg1, "registration-desk");
    const typedIn = mine.find((p) => p.team === "Null Pointers");
    await reg2.page.getByLabel("Check-in code", { exact: true }).fill(typedIn.code);
    await reg2.page.getByRole("button", { name: "Look up" }).click();
    await reg2.page.getByRole("button", { name: "Check in", exact: true }).first().click();
    await reg2.page.getByText("Checked in", { exact: true }).first().waitFor();
    // One person never turns up.
    const late = mine.find((p) => p.name === "Anu George");
    const rest = mine.filter((p) => !byTeam.includes(p) && p !== typedIn && p !== late);
    const scans = await Promise.all(rest.map((p, i) => (i % 2 ? reg1 : reg2).call("POST", `/api/hackathons/${H}/attendance`, { code: `hnx:${p.code}`, type: "CHECK_IN" })));
    ok(scans.every((r) => r.status === 200), `everyone else is scanned in at two desks (${scans.map((r) => r.status)})`);
    const both = await Promise.all([reg1, reg2].map((d) => d.call("POST", `/api/hackathons/${H}/attendance`, { code: `hnx:${rest[0].code}`, type: "CHECK_IN" })));
    ok(both.every((r) => r.status === 400), "nobody is checked in twice");

    // ── 6. Hacking: help, lunch, alerts ────────────────────────────────
    clock(-60, 120, 180);
    await Promise.all([tech1, tech2, sup1].map((v) => v.go(`/volunteer/${H}`)));
    const ask = async (l, title, kind) => {
      await l.go(`/my/events/${SLUG}`);
      await l.page.getByRole("button", { name: "Ask for help" }).click();
      if (kind) await l.page.selectOption("#kind", kind);
      await l.page.fill("#title", title); await l.page.fill("#description", "Please come over when you can."); await l.page.fill("#location", "Table 3");
      await l.page.getByRole("button", { name: "Send request" }).click();
      await l.page.getByText("Waiting for a volunteer").first().waitFor();
    };
    await ask(leads[0], "Wi-Fi keeps dropping");
    await ask(leads[1], "We need an extension cord", "GENERAL");
    // The desk is already open on their phones: it has to appear by itself.
    const row = (v, t) => v.page.locator("li", { hasText: t }).filter({ has: v.page.getByRole("button") }).first();
    const seen = Date.now();
    await row(tech1, "Wi-Fi keeps dropping").getByRole("button", { name: "I'll help" }).waitFor({ timeout: 40000 });
    ok(true, `a new request appears on an open desk by itself (${Math.round((Date.now() - seen) / 1000)} s)`);
    await look(tech1, "technical-desk");
    await row(tech1, "Wi-Fi keeps dropping").getByRole("button", { name: "I'll help" }).click();
    await tech1.page.getByText("Technical help 1 on it").waitFor();
    await tech2.page.getByText("Technical help 1 on it").waitFor({ timeout: 40000 });
    ok(true, "the others see it's taken");
    await row(tech1, "Wi-Fi keeps dropping").getByRole("button", { name: "Resolve" }).click();
    await row(sup1, "We need an extension cord").getByRole("button", { name: "I'll help" }).click();
    await leads[1].page.reload();
    ok(await leads[1].page.getByText("All-round support 1 is helping").isVisible(), "the lead sees who is coming");
    await look(leads[1], "lead-event-page");

    await sup2.go(`/volunteer/${H}`);
    const give = async (code) => { await sup2.page.getByLabel("Pass code for meals and swag").fill(code); await sup2.page.getByRole("button", { name: "Hand out" }).click(); };
    await give(people[0].code); await sup2.page.getByText(/Give Lunch/).waitFor();
    await give(people[0].code); await sup2.page.getByText(/already collected Lunch/).waitFor();
    ok(true, "lunch once per person");
    await look(sup2, "support-desk");

    await leads[5].go(`/teams/${leads[5].team}/submission`);
    await leads[5].page.fill("#title", "Half typed"); await leads[5].page.fill("#description", "Not saved yet");
    await admin.go(`${E}/operations`);
    await a.fill("#a-title", "Submissions close in one hour"); await a.fill("#a-body", "Save your project now, then keep polishing.");
    await a.locator("input[name=urgent]").check();
    await a.getByRole("button", { name: "Post announcement" }).click();
    await Promise.all([leads[0], leads[7], reg1, tech3, sup3].map((s) => s.page.getByRole("heading", { name: "Submissions close in one hour" }).first().waitFor({ timeout: 20000 })));
    ok(true, "an urgent alert reaches leads and volunteers in every duty");
    await leads[0].page.screenshot({ path: path.join(SHOTS, "event-urgent.png") });
    for (const s of [...leads, ...crew]) { const b = s.page.getByRole("button", { name: "Got it" }); await b.waitFor({ timeout: 10000 }).then(() => b.click(), () => {}); }

    ok((await leads[5].page.inputValue("#title")) + (await leads[5].page.inputValue("#description")) === "Half typedNot saved yet", "an alert doesn't wipe what a lead is typing");

    // ── 7. Submissions from phones ─────────────────────────────────────
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const submit = async (l, title, { draft = false, shot = false } = {}) => {
      await l.go(`/my/events/${SLUG}`);
      await l.page.getByRole("link", { name: "Start submission" }).click();
      await l.page.waitForURL("**/submission");
      await l.page.fill("#title", title); await l.page.fill("#tagline", "Made at the rehearsal"); await l.page.fill("#description", `${title} helps students find what they need.`);
      await l.page.fill("#githubUrl", "https://github.com/example/project");
      if (shot) {
        await l.page.locator("form input[type=file]").first().setInputFiles({ name: "screen.png", mimeType: "image/png", buffer: png });
        await l.page.waitForFunction(() => /api\/files/.test(document.querySelector("#screenshots").value));
      }
      await l.page.getByRole("button", { name: draft ? "Save draft" : "Submit project" }).click();
      await l.page.getByText(draft ? "Draft saved" : /Project submitted/).first().waitFor({ timeout: 15000 });
    };
    const titles = ["Crumb Counter", "Segfault Saver", "Chai Finder", "Craft Board", "Treasure Map", "Bus Buddy", "Owl Watch", "Moon Notes"];
    await Promise.all(titles.map((t, i) => submit(leads[i], t, { shot: i === 0 })));
    await look(leads[0], "lead-submitted");
    // Nexi in front of the button is how a late submission goes wrong.
    const clear = (s, name) => s.page.getByRole("button", { name }).evaluate((b) => { const r = b.getBoundingClientRect(); return [0.05, 0.5, 0.95].every((x) => !document.elementFromPoint(r.x + r.width * x, r.y + r.height / 2)?.closest(".hnx-nexi-enter")); });
    ok((await clear(leads[0], "Save changes")) && !(await leads[0].page.locator(".hnx-nexi-enter").isVisible()), "Nexi stays off the save button on a phone");
    await submit(leads[8], "Stack Tracer", { draft: true }); // forgets to submit
    ok(sql(`select count(*) from "Submission" where "hackathonId"='${H}' and status='SUBMITTED'`) === "8", "8 teams submit, one leaves a draft, one does nothing");

    // ── 8. Judging: three on phones, one on paper ──────────────────────
    clock(-300, -5, 60);
    await leads[9].go(`/teams/${leads[9].team}/submission`);
    ok(await leads[9].page.getByText("The submission deadline has passed.").isVisible(), "the deadline closes submissions");
    await admin.go(`${E}/teams`);
    await a.getByRole("button", { name: "Extra time for Stack Smashers" }).click();
    await a.getByRole("dialog").getByRole("button").filter({ hasText: /15|30/ }).first().click();
    await a.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await a.getByRole("dialog").waitFor({ state: "detached" });
    await leads[8].go(`/teams/${leads[8].team}/submission`);
    await leads[8].page.getByRole("button", { name: "Submit project" }).click();
    await leads[8].page.getByText(/Project submitted/).first().waitFor();
    ok(true, "extra time lets the late team submit");

    const judges = await Promise.all(judgeSlips.map((s) => fromSlip(s.name, s)));
    const teamIds = leads.map((l) => l.team);
    const openEvent = async (j) => {
      await j.page.getByRole("link", { name: "Start judging" }).click();
      await j.page.waitForURL(/\/judge$/);
      await j.page.fill("#hackathon-code", SLUG);
      await j.page.getByRole("button", { name: "Open teams" }).click();
      await j.page.waitForURL(`**/judge/h/${SLUG}`);
    };
    const score = async (j, team, marks) => {
      await j.go(`/judge/h/${SLUG}/${team}`);
      await j.page.getByRole("button", { name: /Start evaluating/ }).click();
      await j.page.getByRole("radiogroup").first().waitFor();
      const groups = await j.page.getByRole("radiogroup").all();
      for (const [i, g] of groups.entries()) await g.getByRole("radio", { name: String(marks(i)), exact: true }).click();
      await j.page.fill("#comments", "Clear idea. Test it with more people next.");
      if (j === judges[0] && team === teamIds[0]) ok(await clear(j, "Submit evaluation"), "and off a judge's submit button");
      if (j === judges[0] && team === teamIds[0]) await look(j, "judge-scoring");
      await j.page.getByRole("button", { name: "Submit evaluation" }).click();
      await j.page.waitForURL(`**/judge/h/${SLUG}`);
    };
    await openEvent(judges[0]);
    await look(judges[0], "judge-teams");
    await judges[2].go(`/judge/h/${SLUG}/${teamIds[1]}`);
    await judges[2].page.getByText(/conflict of interest with this team/).click();
    await judges[2].page.getByRole("button", { name: "Step aside from this team" }).click();
    await judges[2].page.getByText("You stepped aside").waitFor();
    // Team 1 best, then 2, 3 and so on.
    await Promise.all(judges.map(async (j, n) => {
      for (const [i, team] of teamIds.slice(0, 9).entries()) {
        if (n === 2 && i === 1) continue;
        await score(j, team, (c) => Math.max(1, 10 - i - (c === n ? 1 : 0)));
      }
    }));
    ok(sql(`select count(*) from "Evaluation" e join "JudgeAssignment" a on a.id=e."assignmentId" where a."hackathonId"='${H}' and e.status='SUBMITTED'`) === "26", "26 scorecards from three phones; the conflicted one is skipped");

    // The fourth judge writes on paper, and is the only one who saw the team that submitted nothing online.
    await admin.go(`/admin/score-sheets?event=${SLUG}`);
    const made = await admin.call("POST", `/api/hackathons/${H}/score-sheets`, { criteria: null, judgeIds: [], newJudges: ["Prof. Paper"], teamIds: null, dateText: "26 December 2026" });
    ok(made.status < 300 && made.json.sheets === 10, `paper sheets for all 10 teams (${made.status} ${JSON.stringify(made.json)})`);
    await look(admin, "admin-score-sheets");
    const pdf = await PDFDocument.load(await (await admin.ctx.request.get(`${BASE}/api/hackathons/${H}/score-sheets/${made.json.batchId}`)).body());
    const printed = sql(`select "criteria"::text from "ScoreSheetBatch" where id='${made.json.batchId}'`);
    const layout = layoutSheet(JSON.parse(printed));
    // Pages come in team-name order.
    const order = sql(`select t.name||'|'||t.id from "Team" t where t."hackathonId"='${H}'`).split("\n").map((l) => l.split("|")).sort((x, y) => new Intl.Collator("en", { numeric: true }).compare(x[0], y[0])).map((x) => teamIds.indexOf(x[1]));
    pdf.getPages().forEach((pg, p) => layout.rows.forEach((r) => {
      const v = Math.max(1, 10 - order[p]);
      const b = r.lines.flatMap((l) => l.boxes).find((x) => x.value === v), Y = PAGE.height - b.y;
      const line = (x1, y1, x2, y2) => pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color: rgb(0.1, 0.2, 0.65), thickness: 1.2 });
      line(b.x - 4, Y - 4, b.x + 4, Y + 4); line(b.x - 4, Y + 4, b.x + 4, Y - 4);
    }));
    await admin.go(`${E}/judging/paper`);
    await a.getByTestId("sheet-files").setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) });
    await a.getByRole("button", { name: "Save 10 clear sheets" }).click({ timeout: 60000 });
    await a.getByText("Marks saved from 10 sheets").waitFor({ timeout: 30000 });
    await look(admin, "admin-paper");
    ok(sql(`select status from "Submission" where "teamId"='${teamIds[9]}'`) === "SUBMITTED", "a team judged only on paper joins the ranking");

    // ── 9. Results and certificates ────────────────────────────────────
    await admin.go(`${E}/judging`);
    await look(admin, "admin-judging");
    const board = await a.getByRole("main").locator("table").last().locator("tbody tr").allInnerTexts();
    const wanted = [...titles, "Stack Tracer", "Data Dosa"];
    ok(board.length === 10 && wanted.every((t, i) => board[i].includes(t)), `online and paper marks give one ranking, in the right order${board.length === 10 ? "" : ` (${board.length} rows)`}`);
    await a.getByRole("button", { name: /Publish results/ }).click();
    await a.getByText("Results are public and scores are locked.").waitFor({ timeout: 20000 });
    const guest = { who: "guest", page: await (await browser.newContext(PHONE)).newPage() };
    watch(guest.page, "guest");
    await guest.page.goto(`${BASE}/hackathons/${SLUG}/results`);
    ok((await guest.page.getByText("Crumb Counter").count()) > 0 && (await guest.page.getByText("Data Dosa").count()) === 0, "the public sees winners and finalists only");
    await look(guest, "public-results");
    await leads[9].go(`/teams/${leads[9].team}`);
    await look(leads[9], "lead-after-results");
    await leads[0].go(`/teams/${leads[0].team}`);
    ok(await leads[0].page.getByText("Clear idea. Test it with more people next.").first().isVisible(), "a team reads its feedback");

    await admin.go(`${E}/certificates`);
    await a.getByRole("button", { name: /Issue certificates/ }).click();
    await a.getByText("Certificates issued").waitFor({ timeout: 20000 });
    const certs = Number(sql(`select count(*) from "Certificate" where "hackathonId"='${H}' and type='PARTICIPATION'`));
    ok(certs === 24, `everyone who came gets a certificate, the one who didn't gets none (${certs})`);
    await leads[0].go("/my/certificates");
    await look(leads[0], "lead-certificates");
    const main = leads[0].page.locator("main");
    ok((await main.getByText("Ravi Kumar").count()) > 0 && (await main.getByText("Meera Nair").count()) > 0, "the lead finds the teammates' certificates too");
    const links = await main.getByRole("link", { name: /Download PDF/ }).evaluateAll((l) => l.map((x) => x.getAttribute("href")));
    const got = await Promise.all(links.map(async (l) => (await leads[0].ctx.request.get(BASE + l)).status()));
    ok(got.length === 6 && got.every((s) => s === 200), `and can download all of them (${got})`);
    ok((await leads[1].ctx.request.get(BASE + links[0])).status() === 403, "another team's lead can't");

    // ── 10. Everything is put back on a spare site ─────────────────────
    await admin.go("/admin/backups");
    await a.fill("#backup-password", "Password123");
    const [dl] = await Promise.all([a.waitForEvent("download"), a.getByRole("button", { name: "Download one copy" }).click()]);
    const copy = path.join(ART, dl.suggestedFilename());
    await dl.saveAs(copy);
    const MAIN_DB = process.env.DATABASE_URL.split("?")[0], SPARE_DB = MAIN_DB.replace(/\/[^/]+$/, "/hnx_event_spare"), SPARE = "http://localhost:3100";
    const psql = (db, s) => execFileSync("psql", [db, "-At", "-c", s]).toString().trim();
    psql(MAIN_DB, "drop database if exists hnx_event_spare with (force)"); psql(MAIN_DB, "create database hnx_event_spare");
    const env = { ...process.env, DATABASE_URL: SPARE_DB, DIRECT_URL: SPARE_DB, PORT: "3100", BACKUP_SITE: "separate", RESTORE_KEY: "spare-site-restore-key-123", AUTH_SECRET: "a-different-secret-from-the-main-site-0123456789" };
    execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: ROOT, env, stdio: "ignore" });
    spare = spawn("node", [path.join(ROOT, "node_modules/next/dist/bin/next"), "start"], { cwd: ROOT, env, stdio: "ignore" });
    for (let i = 0; i < 60 && !(await fetch(`${SPARE}/offline`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 500));
    const rp = { who: "restore", page: await (await browser.newContext(LAPTOP)).newPage() };
    watch(rp.page, "restore");
    await rp.page.goto(`${SPARE}/restore`);
    await rp.page.fill("#restore-key", env.RESTORE_KEY);
    await rp.page.getByLabel("Backup file", { exact: true }).setInputFiles(copy);
    await rp.page.fill("#backup-password", "Password123");
    await rp.page.getByRole("button", { name: "Check this backup" }).click();
    await rp.page.fill("#confirm", "REPLACE");
    await rp.page.getByRole("button", { name: /Replace this site/ }).click();
    await rp.page.getByText("The backup is loaded").waitFor({ timeout: 60000 });
    const lead = await person("lead on spare", formSlips[0].email, PW, PHONE, SPARE);
    ok((await lead.ctx.request.get(SPARE + links[0])).status() === 200, "on the spare site a lead signs in with the password they chose, and certificates open");
    await lead.go(`/teams/${leads[0].team}/submission`);
    const file = /\/api\/files\/\w+/.exec(await lead.page.inputValue("#screenshots"))[0];
    ok((await (await lead.ctx.request.get(SPARE + file)).body()).equals(png), "uploads came along");
    const judge = await person("judge on spare", judgeSlips[0].email, PW, PHONE, SPARE);
    await judge.go(`/judge/h/${SLUG}`);
    ok((await judge.page.getByText("You scored this").count()) === 9, "a judge's scores are there");
    const volunteer = await person("volunteer on spare", crewSlips[0].email, PW, PHONE, SPARE);
    await volunteer.go(`/volunteer/${H}`);
    ok(await volunteer.page.getByText("Your duty:").isVisible(), "a volunteer's desk opens with their duty");

    ok(errors.length === 0, `no page errors ${[...new Set(errors)].join(" | ")}`);
  } finally {
    if (spare) spare.kill("SIGKILL");
    await browser.close();
    execFileSync("psql", [process.env.DATABASE_URL.split("?")[0], "-c", "drop database if exists hnx_event_spare with (force)"], { stdio: "ignore" });
    if (errors.length) console.log([...new Set(errors)].join("\n"));
  }
  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
