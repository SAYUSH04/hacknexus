/* Nexi's first-time tour: who gets it, what it points at, that it never gets in
 * the way, and that it shows once. Needs a freshly seeded database. */
const path = require("path");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const PHONE = { width: 375, height: 667 };
const LAPTOP = { width: 1366, height: 768 };

(async () => {
  sql(`delete from "RateLimit"`);
  const H = sql(`select id from "Hackathon" where slug='nexus-hack-winter'`);
  const P1 = sql(`select id from "User" where email='participant1@hacknexus.dev'`);
  const T = sql(`select "teamId" from "TeamMember" where "userId"='${P1}' and "hackathonId"='${H}'`);
  sql(`update "Team" set "oneLogin"=true, "leaderId"='${P1}' where id='${T}'`);
  const mate = sql(`select u.email from "TeamMember" m join "User" u on u.id=m."userId" where m."teamId"='${T}' and u.id<>'${P1}' limit 1`);
  const browser = await launch();
  const errors = [];

  const login = async (email, viewport) => {
    const ctx = await browser.newContext({ viewport, hasTouch: viewport === PHONE, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => { try { localStorage.setItem("hnx-nexi-test", "1"); } catch {} });
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`${page.url()} ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
    await page.goto(`${BASE}/login`);
    await page.fill("#email", email); await page.fill("#password", "Password123");
    await page.click("button[type=submit]");
    await page.waitForURL("**/dashboard", { timeout: 15000 });
    return { ctx, page, tour: page.locator("[data-nexi-tour]") };
  };

  /** Walks the whole tour and returns its titles; checks each stop is on screen and not covered. */
  const walk = async ({ page, tour }, name) => {
    await tour.waitFor({ timeout: 10000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(ART, "shots", `tour-${name}-0.png`) });
    await tour.getByRole("button", { name: "Show me" }).click();
    const titles = [];
    const bad = [];
    for (let n = 1; n <= 10; n++) {
      await page.waitForFunction((k) => document.querySelector("[data-nexi-tour] p")?.textContent.includes(`· ${k}/`), n, { timeout: 15000 });
      await page.waitForTimeout(1300);
      const title = await tour.locator("h2").textContent();
      titles.push(title);
      const s = await page.evaluate(() => {
        const box = document.querySelector("[data-nexi-tour]").getBoundingClientRect();
        const ring = document.querySelector("[data-nexi-tour]").previousElementSibling.getBoundingClientRect();
        return {
          inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
          // At least the top 40px of what it points at can be seen beside the bubble.
          seen: ring.width < innerWidth + 20 && ring.bottom > 0 && ring.top < innerHeight && (box.top >= ring.top + 40 || box.bottom <= ring.top + 1 || box.top >= ring.bottom - 1),
        };
      });
      if (!s.inside || !s.seen) bad.push(`${title} ${JSON.stringify(s)}`);
      await page.screenshot({ path: path.join(ART, "shots", `tour-${name}-${n}.png`) });
      const done = tour.getByRole("button", { name: "Done" });
      if (await done.count()) { await done.click(); break; }
      await tour.getByRole("button", { name: "Next" }).click();
    }
    ok(bad.length === 0, `${name}: every stop is on screen and uncovered ${bad.join("; ")}`);
    ok(!(await tour.count()), `${name}: Done closes it`);
    return titles;
  };

  await Promise.all([
    (async () => {
      const s = await login("participant1@hacknexus.dev", PHONE);
      const titles = await walk(s, "lead-phone");
      ok(titles.join("|") === "Your team|Your QR passes|Ask for help|Submit your project|That's it!", `a team lead sees team, passes, help and submit (${titles})`);
      ok(s.page.url().endsWith(`/teams/${T}`), "on the team page");
      await s.page.goto(`${BASE}/dashboard`);
      await s.page.waitForTimeout(3000);
      ok(!(await s.tour.count()), "it doesn't come back on the next visit");
      const again = await login("participant1@hacknexus.dev", LAPTOP);
      await again.page.waitForTimeout(3000);
      ok(!(await again.tour.count()), "nor on a second sign-in from another device");
      await again.ctx.close();
      await s.page.getByRole("button", { name: "Account menu" }).click();
      await s.page.getByRole("menuitem", { name: "Take the tour" }).click();
      await s.tour.waitFor({ timeout: 10000 });
      ok(true, "Take the tour in the account menu brings it back");
      await s.tour.getByRole("button", { name: "Skip" }).click();
      ok(!(await s.tour.count()), "Skip closes it");
      await s.ctx.close();
    })(),
    (async () => {
      const s = await login(mate, LAPTOP);
      const titles = await walk(s, "member-laptop");
      ok(titles.join("|") === "Your team|Your QR pass|Ask for help|Submit your project|That's it!", `a team member sees the same four things, with their own pass (${titles})`);
      await s.ctx.close();
    })(),
    (async () => {
      const s = await login("volunteer1@hacknexus.dev", PHONE);
      const titles = await walk(s, "volunteer-phone");
      ok(["Check people in", "No QR pass?", "Help requests", "Tasks"].every((t) => titles.includes(t)), `a volunteer sees the desk (${titles})`);
      await s.ctx.close();
    })(),
    (async () => {
      const s = await login("admin@hacknexus.dev", LAPTOP);
      const titles = await walk(s, "organiser-laptop");
      ok(titles.join("|") === "Start here|People|Teams|Operations|Judging & results|That's it!", `an organiser sees the event page (${titles})`);
      await s.ctx.close();
    })(),
    (async () => {
      // Using the page ends the tour, and what was tapped still works.
      const s = await login("volunteer2@hacknexus.dev", PHONE);
      await s.tour.waitFor({ timeout: 10000 });
      await s.page.getByRole("link", { name: "Open volunteer desk" }).click();
      await s.page.waitForURL("**/volunteer", { timeout: 10000 });
      ok(!(await s.tour.count()), "tapping something on the page goes there and ends the tour");
      await s.page.goto(`${BASE}/dashboard`);
      await s.page.waitForTimeout(3000);
      ok(!(await s.tour.count()), "and it stays ended");
      await s.ctx.close();
    })(),
    (async () => {
      // Closing the site halfway counts as seen too.
      const s = await login("participant4@hacknexus.dev", PHONE);
      await s.tour.waitFor({ timeout: 10000 });
      await s.tour.getByRole("button", { name: "Show me" }).click();
      await s.page.waitForFunction(() => document.querySelector("[data-nexi-tour] p")?.textContent.includes("· 1/"), null, { timeout: 15000 });
      await s.ctx.close();
      const back = await login("participant4@hacknexus.dev", PHONE);
      await back.page.waitForTimeout(3000);
      ok(!(await back.tour.count()), "a tour left halfway doesn't start again at the next sign-in");
      await back.ctx.close();
    })(),
    (async () => {
      const s = await login("judge1@hacknexus.dev", LAPTOP);
      await s.page.waitForTimeout(4000);
      ok(!(await s.tour.count()), "judges get no tour");
      await s.ctx.close();
    })(),
  ]);

  await browser.close();
  console.log(errors.length ? `\n${errors.length} browser errors:\n${errors.join("\n")}` : "\nno browser errors");
  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
