/* One day, judged on paper: 10 teams of 5 from a Google Form with one login per
 * team, 8 volunteers, 3 judges and a 4th who joins late. Then the things that go
 * wrong on such a day: a team of 4, a late team, a deadline moved after it
 * passed, a judge who never comes, a missing sheet, a bad photo, equal scores.
 * Needs a freshly seeded database and the app running. The browser is in India. */
require("tsx/cjs");
const fs = require("fs");
const path = require("path");
const { PDFDocument, rgb } = require("pdf-lib");
const { devices } = require("playwright");
const { layoutSheet, PAGE } = require("../../lib/score-sheets/layout.ts");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const ROOT = path.join(__dirname, "..", "..");
const PW = "Rehearse-pass-2026";
const INDIA = { timezoneId: "Asia/Kolkata", locale: "en-IN" };
const PHONE = { ...devices["Pixel 7"], defaultBrowserType: undefined, ...INDIA };
const LAPTOP = { viewport: { width: 1360, height: 900 }, ...INDIA };
const byName = new Intl.Collator("en", { numeric: true }).compare;

(async () => {
  sql(`delete from "RateLimit"`);
  const browser = await launch();
  const errors = [];
  let shots = 0, H, SLUG;
  const person = async (who, email, password, device) => {
    const ctx = await browser.newContext(device);
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`${who} ${page.url()} ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`${who} ${page.url()} ${e.message}`));
    page.on("response", (r) => { if (r.status() >= 500) errors.push(`${who} ${r.status()} ${r.url()}`); });
    page.on("dialog", (d) => { s.said = d.message(); d.accept(); });
    await page.goto(`${BASE}/login`);
    await page.fill("#email", email); await page.fill("#password", password);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/(dashboard|set-password)/, { timeout: 20000 });
    const s = { who, ctx, page, said: "", go: (url) => page.goto(`${BASE}${url}`) };
    return s;
  };
  const fromSlip = async (slip) => {
    const s = await person(slip.name, slip.email, slip.password, PHONE);
    await s.page.waitForURL("**/set-password");
    await s.page.fill("#currentPassword", slip.password); await s.page.fill("#newPassword", PW); await s.page.fill("#confirm", PW);
    await s.page.getByRole("button", { name: "Save and continue" }).click();
    await s.page.waitForURL("**/dashboard", { timeout: 20000 });
    return s;
  };
  const slipsIn = async (page) => {
    await page.getByText("Print login slips").waitFor({ timeout: 30000 });
    const slips = await page.getByRole("dialog").locator("tbody tr").evaluateAll((rows) => rows.map((r) => {
      const [who, email, password] = [...r.children];
      return { name: who.firstChild.textContent, email: email.textContent, password: password.textContent };
    }));
    await page.keyboard.press("Escape");
    return slips.sort((x, y) => byName(x.email, y.email));
  };
  const look = async (s, name) => {
    await s.page.waitForLoadState("networkidle").catch(() => {});
    const over = await s.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await s.page.screenshot({ path: path.join(ART, "shots", `paperday-${String(++shots).padStart(2, "0")}-${name}.png`), fullPage: true });
    ok(over <= 0, `${name}: fits the screen${over > 0 ? ` (${over}px too wide)` : ""}`);
  };
  /** Moves the event's clock. Minutes from now. */
  const clock = (starts, deadline, ends) => sql(`update "Hackathon" set "startsAt"=now()+interval '${starts} minutes', "submissionDeadline"=now()+interval '${deadline} minutes', "endsAt"=now()+interval '${ends} minutes', "registrationClosesAt"=now()+interval '${starts - 30} minutes' where id='${H}'`);

  try {
    // ── The event, as on the poster ──────────────────────────────────────
    const admin = await person("admin", "admin@hacknexus.dev", "Password123", LAPTOP);
    const a = admin.page;
    const year = new Date().getUTCFullYear() + 1; // always ahead of us
    const day = `${year}-12-30`;
    await admin.go("/admin/hackathons/new");
    await a.fill("#title", "Paper Day Buildathon"); await a.fill("#description", "Got an idea worth building? No idea is too small."); await a.fill("#location", "Auditorium");
    await a.fill("#registrationOpensAt", `${year - 1}-01-01T09:00`); await a.fill("#registrationClosesAt", `${day}T08:00`);
    await a.fill("#startsAt", `${day}T08:30`); await a.fill("#endsAt", `${day}T16:30`); await a.fill("#submissionDeadline", `${day}T15:00`);
    await a.fill("#minTeamSize", "5"); await a.fill("#maxTeamSize", "5");
    await a.getByRole("button", { name: "Create draft" }).click();
    await a.waitForURL(/\/setup$/);
    H = a.url().split("/").at(-2); SLUG = sql(`select slug from "Hackathon" where id='${H}'`);
    const E = `/admin/hackathons/${H}`;
    await a.getByRole("button", { name: "Publish", exact: true }).click();
    await a.getByText("Published. The event is now public.").waitFor();
    ok(sql(`select "startsAt"||' '||"submissionDeadline"||' '||"endsAt" from "Hackathon" where id='${H}'`) === `${day} 03:00:00 ${day} 09:30:00 ${day} 11:00:00`, "8:30, 3:00 and 4:30 in India are stored as such");
    const guest = await browser.newContext(PHONE).then((c) => c.newPage());
    await guest.goto(`${BASE}/hackathons/${SLUG}`);
    const seen = await guest.locator("body").innerText();
    ok(/8:30\s?am/i.test(seen) && /3:00\s?pm/i.test(seen) && /4:30\s?pm/i.test(seen) && /Teams of 5/.test(seen), "the public page shows those times and teams of 5");

    // ── Nine teams from the form before the day; team 9 has only 4 people ──
    // The headings of the organisers' own form. Google repeats them for every member.
    const EACH = ["Email", "Phone No", "Semester", "Section", "Diet choice"];
    const HEAD = ["Timestamp", "Team Name", "Team Leader Name", ...EACH, ...[2, 3, 4, 5].flatMap((n) => [`Member ${n}`, ...EACH]), "Prior experience if any", "Payment UPI reference id", "Join the what's app group and add your team members"];
    const TEAMS = ["Alpha Bits", "Beta Bytes", "Gamma Loop", "Delta Force", "Epsilon", "Zeta Zone", "Eta Coders", "Theta Tech", "Iota Four", "Kappa Late"];
    const answers = TEAMS.map((t, i) => {
      const who = (n) => [`${t} ${n === 1 ? "Lead" : `Member${n}`}`, n === 1 ? `lead${String(i + 1).padStart(2, "0")}@day.test` : `t${i + 1}m${n}@day.test`, `90000${i}${n}000`, "S6", "B", n % 2 ? "veg" : "non - veg"];
      return ["12/28/2026 10:00:00", t, ...[1, 2, 3, 4, 5].flatMap((n) => (i === 8 && n === 5 ? ["", "", "", "", "", ""] : who(n))), "No", `UPI${i}`, "Joined"];
    });
    const importTeams = async (rows, button, only) => {
      await admin.go(`${E}/teams/import`);
      await a.setInputFiles("input[type=file]", { name: "answers.csv", mimeType: "text/csv", buffer: Buffer.from([HEAD, ...rows].map((r) => r.map((v) => `"${v}"`).join(",")).join("\r\n")) });
      await a.getByRole("button", { name: button }).click();
      await a.getByText(/teams? registered/).first().waitFor();
      await admin.go(`${E}/teams`);
      if (only) await a.getByPlaceholder(/search|find/i).first().fill(only);
      await a.getByRole("button", { name: "Login slips" }).click();
      await a.getByRole("button", { name: /One login per team/ }).click();
      return slipsIn(a);
    };
    const slips = await importTeams(answers.slice(0, 9), "Register 9 teams");
    ok(slips.length === 9 && sql(`select count(*) from "TeamMember" where "hackathonId"='${H}'`) === "44", `9 teams with one login each, 44 people (${slips.length})`);
    const teamId = (i) => sql(`select id from "Team" where "hackathonId"='${H}' and name='${TEAMS[i]}'`);
    await admin.go(`${E}/people`);
    await a.getByRole("button", { name: "Create volunteer logins" }).click();
    await a.getByRole("button", { name: "Create 8 logins" }).click();
    ok((await slipsIn(a)).length === 8, "8 volunteer logins");

    // ── Sheets are printed the day before, for 3 judges ───────────────────
    const chat = a.getByTestId("sheet-chat");
    const makeSheets = async (judges, teams, extra) => {
      await admin.go(`/admin/score-sheets?event=${SLUG}`);
      await a.getByRole("button", { name: "Use the event's categories" }).click();
      await chat.getByText(/Who is judging/).waitFor();
      await a.getByLabel("Your answer").fill(judges); await a.keyboard.press("Enter");
      await chat.getByText(/Which ones should get sheets/).waitFor();
      await a.getByRole("button", { name: teams }).click();
      await chat.getByText(/Which date should I print/).waitFor();
      await a.getByLabel("Your answer").fill("30 December 2026"); await a.keyboard.press("Enter");
      await a.getByRole("button", { name: "Make the sheets" }).click();
      await chat.getByText(extra).waitFor({ timeout: 20000 });
      return (await a.getByRole("link", { name: "Open the PDF" }).getAttribute("href")).split("/").pop();
    };
    const batches = [await makeSheets("Dr. Anand, Prof. Bela, Mr. Chitra, Ms. Noshow", "All teams", "I made 36 sheets: 9 teams for 4 judges")];

    // ── The day begins. A tenth team turns up late ────────────────────────
    clock(-60, 120, 210);
    const lateSlips = await importTeams(answers, "Register 1 team", "Kappa Late");
    ok(sql(`select count(*) from "Team" where "hackathonId"='${H}'`) === "10", "the late team is added from the same form, nobody twice");
    ok(lateSlips.length === 1 && lateSlips[0].email === "lead10@day.test", "a slip for that team only, so the printed ones keep working");
    const leads = await Promise.all([...slips, ...lateSlips].map(fromSlip));
    ok(leads.length === 10, "all 10 leads sign in");
    batches.push(await makeSheets("Dr. Anand, Prof. Bela, Mr. Chitra, Ms. Noshow", "Only the 1 without sheets", "I made 4 sheets: 1 team for 4 judges"));

    const open = async (i) => { await leads[i].go(`/teams/${teamId(i)}/submission`); };
    const submit = async (i, title = `Project ${TEAMS[i]}`) => {
      const p = leads[i].page;
      await p.fill("#title", title); await p.fill("#description", `${title} helps students find what they need.`);
      await p.getByRole("button", { name: "Submit project" }).click();
      await p.getByText(/Project submitted/).first().waitFor({ timeout: 15000 });
    };
    await open(8);
    ok(await leads[8].page.getByText("Teams need at least 5 members to submit.").isVisible(), "a team of 4 is told why it can't submit");
    await admin.go(E);
    const small = a.locator("li", { hasText: "too few teammates" }).first();
    ok(/Iota Four/.test(await small.innerText()) && /minimum/i.test(await small.innerText()), "the organiser sees which team, and that the minimum can be lowered");
    await admin.go(`${E}/edit`);
    await a.fill("#minTeamSize", "4");
    await a.getByRole("button", { name: "Save changes" }).click();
    await a.getByText("Changes saved").waitFor();
    await open(8); await submit(8);
    ok(true, "with the minimum lowered to 4, that team submits");
    for (const i of [1, 0, 2, 3, 4, 5, 6]) { await open(i); await submit(i); } // Beta Bytes submits before Alpha Bits

    // ── 3:00 passes, and the organisers move it to 3:30 ───────────────────
    await open(7);
    await leads[7].page.fill("#title", "Theta Almost There"); await leads[7].page.fill("#description", "Typed at 2:59, sent at 3:01.");
    clock(-390, -1, 89);
    await leads[7].page.getByRole("button", { name: "Submit project" }).click();
    await leads[7].page.getByText("The submission deadline has passed.").first().waitFor();
    ok((await leads[7].page.inputValue("#title")) === "Theta Almost There", "a minute late is refused, and the text stays");
    const box = (sel) => leads[7].page.locator(sel).first().boundingBox();
    await leads[7].page.waitForTimeout(600); // the message slides in
    const [message, bar] = [await box("[data-sonner-toast]"), await box("[data-bottom-bar]")];
    ok(message.y + message.height <= bar.y, "the message sits above the Submit button, not over it");
    await leads[9].go("/dashboard");
    await admin.go(`${E}/edit`);
    const in30 = new Date(Date.now() + 30 * 60_000 + 330 * 60_000).toISOString().slice(0, 16); // India's wall clock
    await a.fill("#submissionDeadline", in30);
    await a.getByRole("button", { name: "Save changes" }).click();
    await a.getByText("Changes saved").waitFor();
    const told = sql(`select count(distinct n."userId") from "Notification" n where n.title like '%deadline%' and n."createdAt" > now() - interval '1 minute' and n."userId" in (select "leaderId" from "Team" where "hackathonId"='${H}')`);
    ok(told === "10", `every lead is told about the new deadline (${told} of 10)`);
    await leads[7].page.getByRole("button", { name: "Submit project" }).click();
    await leads[7].page.getByText(/Project submitted/).first().waitFor({ timeout: 15000 });
    ok(true, "the same open page submits after the move");
    await look(leads[7], "lead-submitted");
    clock(-420, -1, 60);

    // ── A fourth judge walks in ───────────────────────────────────────────
    batches.push(await makeSheets("Dr. Deepa", "All teams", "I made 10 sheets: 10 teams for 1 judge"));

    // ── The judges write. Marks per judge and team; every category alike ──
    const criteria = JSON.parse(sql(`select criteria::text from "ScoreSheetBatch" where id='${batches[0]}'`));
    const layout = layoutSheet(criteria);
    // Alpha Bits and Beta Bytes end level. Dr. Anand alone would put Gamma Loop first.
    const MARK = {
      "Dr. Anand": [8, 8, 10, 6, 5, 5, 4, 3, 2, 1],
      "Prof. Bela": [9, 9, 7, 6, 5, 4, 4, 3, 2, 1],
      "Mr. Chitra": [9, 9, 7, 6, 6, 4, 4, 3, 2, 1],
      "Dr. Deepa": [10, 10, 6, 6, 5, 4, 3, 3, 2, 1],
    };
    const packs = {};
    for (const batch of batches) {
      const doc = await PDFDocument.load(await (await admin.ctx.request.get(`${BASE}/api/hackathons/${H}/score-sheets/${batch}`)).body());
      const rows = sql(`select u.name||'|'||t.name from "ScoreSheet" s join "User" u on u.id=s."judgeId" join "Team" t on t.id=s."teamId" where s."batchId"='${batch}'`).split("\n").map((l) => l.split("|")).sort((x, y) => byName(x[0], y[0]) || byName(x[1], y[1]));
      for (const [p, [judge, team]] of rows.entries()) {
        if (!MARK[judge]) continue;
        const [pg] = await (packs[judge] ??= await PDFDocument.create()).copyPages(doc, [p]);
        packs[judge].addPage(pg);
        (packs[judge].teams ??= []).push(team);
        layout.rows.forEach((r) => {
          const b = r.lines.flatMap((l) => l.boxes).find((x) => x.value === MARK[judge][TEAMS.indexOf(team)]), Y = PAGE.height - b.y;
          const line = (x1, y1, x2, y2) => pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color: rgb(0.1, 0.2, 0.65), thickness: 1.2 });
          line(b.x - 4, Y - 4, b.x + 4, Y + 4); line(b.x - 4, Y + 4, b.x + 4, Y - 4);
        });
      }
    }
    const only = async (judge, keep) => {
      const doc = await PDFDocument.create();
      const pages = packs[judge].teams.map((t, i) => (keep(t) ? i : -1)).filter((i) => i >= 0);
      (await doc.copyPages(packs[judge], pages)).forEach((p) => doc.addPage(p));
      return { name: `${judge}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
    };
    const queue = a.getByTestId("sheet-queue");
    const upload = async (files, waiting) => {
      await a.getByTestId("sheet-files").setInputFiles(files);
      await queue.locator("li").nth(waiting - 1).waitFor({ timeout: 60000 });
      await a.getByText("Choose files or drop them here").waitFor({ timeout: 60000 });
    };
    await admin.go(`${E}/judging/paper`);
    await upload([await only("Dr. Anand", () => true)], 10);
    await a.getByRole("button", { name: "Save 10 clear sheets" }).click();
    await a.getByText("Marks saved from 10 sheets").waitFor({ timeout: 30000 });

    // A colleague keeps the ranking open on a second screen all along.
    const second = await admin.ctx.newPage();
    await second.goto(`${BASE}${E}/judging`);
    await second.getByLabel("Award for Project Gamma Loop").waitFor();
    ok((await second.getByLabel("Award for Project Gamma Loop").inputValue()) === "Winner", "after one judge, Gamma Loop leads");

    // Prof. Bela's sheet for Delta Force is missing, and the one for Iota Four is badly photographed.
    await upload([await only("Prof. Bela", (t) => t !== "Delta Force" && t !== "Iota Four"), await only("Mr. Chitra", () => true)], 18);
    await a.getByRole("button", { name: "Save 18 clear sheets" }).click();
    await a.getByText("Marks saved from 18 sheets").waitFor({ timeout: 60000 });
    const lab = await browser.newContext({ viewport: { width: 1200, height: 1600 } }); // what WhatsApp leaves of a photo
    const one = await only("Prof. Bela", (t) => t === "Iota Four");
    await lab.route("http://lab.test/**", (r) => {
      const p = new URL(r.request().url()).pathname;
      if (p === "/") return r.fulfill({ contentType: "text/html", body: "<body style='margin:0;overflow:hidden;background:#4a3526'></body>" });
      if (p === "/page.pdf") return r.fulfill({ contentType: "application/pdf", body: one.buffer });
      return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(ROOT, "node_modules/pdfjs-dist/build", path.basename(p))) });
    });
    const lp = await lab.newPage();
    await lp.goto("http://lab.test/");
    await lp.evaluate(async () => {
      const pdfjs = await import("http://lab.test/pdf.min.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = "http://lab.test/pdf.worker.min.mjs";
      const pg = await (await pdfjs.getDocument("http://lab.test/page.pdf").promise).getPage(1);
      const viewport = pg.getViewport({ scale: 1.8 });
      const c = document.createElement("canvas");
      c.width = viewport.width; c.height = viewport.height;
      await pg.render({ canvasContext: c.getContext("2d"), viewport }).promise;
      document.body.append(c);
    });
    const snap = async (name, css) => { await lp.evaluate((s) => { document.querySelector("canvas").style.cssText = `position:absolute;${s}`; }, css); return { name, mimeType: "image/jpeg", buffer: await lp.screenshot({ type: "jpeg", quality: 60 }) }; };
    const cutOff = await snap("cut-off.jpg", "left:60px;top:420px"); // the bottom of the page isn't in the picture
    const retake = await snap("retake.jpg", "left:64px;top:42px;transform:perspective(2600px) rotateX(5deg) rotateZ(2deg)");
    await upload([cutOff], 1);
    ok(await a.getByText(/couldn't be read/).first().isVisible(), "a photo with the page cut off says so");
    ok(await a.getByRole("button", { name: "Save marks" }).isDisabled(), "and can't be saved as it is");
    await look(admin, "bad-photo");
    await a.getByTestId("sheet-files").setInputFiles([retake]);
    await a.waitForTimeout(300); await a.getByText("Choose files or drop them here").waitFor({ timeout: 30000 });
    const reads = await a.locator("form input[type=number]").evaluateAll((els) => els.map((e) => e.value));
    ok((await queue.locator("li").count()) === 1 && reads.length > 0 && reads.every((v) => v === "2"), `the retaken photo takes its place and is read (${reads})`);
    if (!(await a.getByRole("button", { name: "Save marks" }).isEnabled())) for (const el of await a.locator("form input[type=number]").all()) await el.fill("2");
    await a.getByRole("button", { name: "Save marks" }).click();
    await a.getByText("Marks saved", { exact: true }).waitFor();
    await upload([await only("Dr. Deepa", () => true)], 10);
    await a.getByRole("button", { name: "Save 10 clear sheets" }).click();
    await a.getByText("Marks saved from 10 sheets").last().waitFor({ timeout: 30000 });

    // ── The second screen follows ─────────────────────────────────────────
    await second.getByRole("main").locator("table").last().locator("tbody tr").first().filter({ hasText: "Project Beta Bytes" }).waitFor({ timeout: 45000 });
    const award = (t) => second.getByLabel(`Award for Project ${t}`).inputValue();
    ok((await award("Beta Bytes")) === "Winner" && (await award("Alpha Bits")) === "1st Runner-up" && (await award("Gamma Loop")) === "2nd Runner-up", `awards on an open page follow the ranking (Beta ${await award("Beta Bytes")}, Alpha ${await award("Alpha Bits")}, Gamma ${await award("Gamma Loop")})`);

    await admin.go(`${E}/judging`);
    const main = a.getByRole("main");
    ok(await main.getByText(/broken by an earlier submission/).isVisible(), "level scores: the earlier submission is ahead, and the page says so");
    const warning = main.getByTestId("uneven-scores");
    ok((await warning.count()) === 1 && /Delta Force \(3 of 4\)/.test(await warning.innerText()), "a missing sheet is pointed out where results are published");
    await look(admin, "judging-missing-sheet");

    // Ms. Noshow never came: taken off the event, her sheets stop counting.
    ok(/11 still to upload/.test(await main.innerText()), "11 sheets are still out: Delta Force's, and all of the judge who never came");
    await admin.go(`${E}/people`);
    await a.locator("li, tr", { hasText: "Ms. Noshow" }).last().getByRole("button", { name: /remove/i }).click();
    await a.getByText("Ms. Noshow").first().waitFor({ state: "detached" });
    await admin.go(`${E}/judging`);
    ok(/\b1 still to upload/.test(await main.innerText()), "with that judge removed, only the missing one is left");

    // The missing sheet turns up and is typed in.
    await a.getByRole("link", { name: "Upload filled sheets" }).click();
    await a.waitForURL("**/judging/paper");
    await a.locator("tr", { hasText: "Delta Force" }).filter({ hasText: "Prof. Bela" }).getByRole("button", { name: "Type marks" }).click();
    for (const el of await a.locator("form input[type=number]").all()) await el.fill("6");
    await a.getByRole("button", { name: "Save marks" }).click();
    await a.getByText("Marks saved", { exact: true }).waitFor();
    await admin.go(`${E}/judging`);
    ok(/All 40 sheets are saved/.test(await main.innerText()) && (await warning.count()) === 0, "all 40 sheets are in and the warning is gone");
    await admin.go(E);
    ok(await main.getByText("Every project is scored").isVisible(), "the organiser's list says it's ready to publish");

    // Equal scores that nothing can break: no award is guessed.
    sql(`update "Hackathon" set "autoTieBreak"=false where id='${H}'`);
    await admin.go(`${E}/judging`);
    const awards = await a.getByLabel(/^Award for/).evaluateAll((els) => els.slice(0, 3).map((e) => e.value));
    ok(awards.join() === ",,2nd Runner-up" && await main.getByTestId("tied-awards").isVisible(), `two teams tied for first: the organiser decides (${awards})`);
    await look(admin, "judging-tie");
    await a.getByLabel("Award for Project Alpha Bits").fill("Winner"); await a.getByLabel("Award for Project Beta Bytes").fill("Winner");
    await a.getByRole("button", { name: /Publish results/ }).click();
    await a.getByText("Results are public and scores are locked.").waitFor({ timeout: 20000 });
    await guest.goto(`${BASE}/hackathons/${SLUG}/results`);
    ok((await guest.locator("p").filter({ hasText: /^Winner$/ }).count()) === 2, "both winners are on the public page");
    ok(errors.length === 0, `no page errors ${[...new Set(errors)].join(" | ")}`);
  } finally {
    await browser.close();
  }
  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
