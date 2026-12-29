/* Playing with Nexi: pats, throws, and that none of it gets in the way of taps,
 * scrolling or the submit page. Needs a freshly seeded database. */
const path = require("path");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };

(async () => {
  sql(`delete from "RateLimit"`);
  const browser = await launch();
  const errors = [];
  const open = async (options) => {
    const ctx = await browser.newContext(options);
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`${page.url()} ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
    const nexi = page.locator("[data-nexi-play]");
    const box = () => nexi.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom }; });
    const settled = async () => { await page.waitForFunction(() => { const e = document.querySelector("[data-nexi-play]"); return !("playing" in e.dataset) && !e.style.transform; }, null, { timeout: 12000 }); };
    return { ctx, page, nexi, box, settled, bubble: page.getByRole("status").filter({ hasText: /^nexi/i }) };
  };
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 12; // Nexi floats up and down a little
  /** Everything the throw does, sampled while it flies. */
  const flight = (page) => page.evaluate(() => new Promise((done) => {
    const e = document.querySelector("[data-nexi-play]");
    const began = performance.now();
    const seen = { far: 0, inside: true, through: true, ms: 0, jump: 0, back: 0 };
    let last = null, landed = 0;
    const from = e.parentElement.getBoundingClientRect();
    const tick = () => {
      const r = e.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      seen.far = Math.max(seen.far, Math.hypot(r.left - from.left, r.top - from.top));
      if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) seen.inside = false;
      const flying = "playing" in e.dataset;
      if (flying && e.contains(document.elementFromPoint(cx, cy))) seen.through = false;
      seen.ms = performance.now() - began;
      // On the ground: from here it has to come home on foot, not in one leap.
      if (!landed && last && Math.abs(cy - last.y) < 1 && Math.abs(cx - last.x) < 1 && cy > innerHeight - r.height) landed = seen.ms;
      if (landed) { seen.back = seen.ms - landed; if (last) seen.jump = Math.max(seen.jump, Math.hypot(cx - last.x, cy - last.y) / Math.max(1, seen.ms - last.t)); }
      last = { x: cx, y: cy, t: seen.ms };
      if (!flying || seen.ms > 12000) return done(seen);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));

  await Promise.all([
    // ── Mouse on a laptop ───────────────────────────────────────────────
    (async () => {
      const { ctx, page, nexi, box, settled, bubble } = await open({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
      await page.goto(`${BASE}/`);
      await nexi.waitFor(); await page.waitForTimeout(1500);
      const home = await box();
      await page.mouse.move(home.x, home.y);
      for (const d of [14, -14, 14, -14, 14, -14]) await page.mouse.move(home.x + d, home.y, { steps: 3 });
      await bubble.waitFor({ timeout: 3000 });
      ok(/thank|nice|happy/i.test(await bubble.textContent()), "stroking Nexi with the mouse is a pat");
      await page.screenshot({ path: path.join(ART, "shots", "play-pat.png") });
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(home.x - i * 45, home.y - i * 40);
      await page.screenshot({ path: path.join(ART, "shots", "play-held.png") });
      for (let i = 9; i <= 12; i++) await page.mouse.move(home.x - i * 45, home.y - i * 40);
      await page.mouse.up();
      const f = await flight(page);
      ok(f.far > 200 && f.inside && f.ms < 9500 && f.back > 1000 && f.jump < 1.5, `a throw flies, stays on screen, and it comes back on foot (${JSON.stringify(f)})`);
      ok(f.through, "clicks go through Nexi until it's home");
      await settled();
      ok(near(await box(), home), "and it lands back in its corner");
      ok(/nexi/i.test(await bubble.textContent()) && !/tip/i.test(await bubble.textContent()), "a throw isn't taken for a tap");
      await page.waitForTimeout(3500);
      await page.mouse.click(home.x, home.y);
      ok(/tip 1/i.test(await bubble.textContent()), "a plain tap still gives a tip");
      await ctx.close();
    })(),
    // ── Fingers on a phone ──────────────────────────────────────────────
    (async () => {
      const { ctx, page, nexi, box, settled, bubble } = await open({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
      await page.goto(`${BASE}/`);
      await nexi.waitFor(); await page.waitForTimeout(1500);
      const cdp = await ctx.newCDPSession(page);
      const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const swipe = async (x, y, dx, dy, n = 10) => { await touch("touchStart", x, y); for (let i = 1; i <= n; i++) { await touch("touchMove", x + dx * i / n, y + dy * i / n); await page.waitForTimeout(12); } await touch("touchEnd"); };
      const home = await box();
      await page.touchscreen.tap(home.x, home.y);
      ok(/tip 1/i.test(await bubble.textContent()), "a tap on a phone gives a tip");
      await page.goto(`${BASE}/`); await nexi.waitFor(); await page.waitForTimeout(1500);
      await swipe(home.x, home.y, -220, -330);
      const f = await flight(page);
      ok(f.far > 200 && f.inside && f.through && f.ms < 9500 && f.back > 1000 && f.jump < 1.5, `a flick throws it and it comes back on foot (${JSON.stringify(f)})`);
      ok((await page.evaluate(() => scrollY)) === 0, "and the page doesn't scroll under it");
      await settled();
      ok(near(await box(), home), "back in its corner");
      await swipe(120, 520, 0, -300);
      await page.waitForTimeout(600);
      ok((await page.evaluate(() => scrollY)) > 100, "swiping anywhere else scrolls as before");
      await touch("touchStart", home.x, home.y);
      for (const d of [16, -16, 16, -16, 16, -16]) for (let i = 1; i <= 3; i++) { await touch("touchMove", home.x + d * i / 3, home.y); await page.waitForTimeout(10); }
      await touch("touchEnd");
      await settled();
      ok(/thank|nice|happy/i.test(await bubble.textContent()), "rubbing it with a finger is a pat");
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing makes the page wider");
      await ctx.close();
    })(),
    // ── Less motion, and the submit page ────────────────────────────────
    (async () => {
      const { ctx, page, nexi, box, settled } = await open({ viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" });
      const toss = async () => { const h = await box(); await page.mouse.move(h.x, h.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(h.x - i * 50, h.y - i * 40); const held = await box(); await page.mouse.up(); return { h, held }; };
      await page.goto(`${BASE}/login`);
      await page.fill("#email", "participant1@hacknexus.dev"); await page.fill("#password", "Password123");
      await page.click("button[type=submit]");
      await page.waitForURL("**/dashboard", { timeout: 15000 });
      await nexi.waitFor(); await page.waitForTimeout(500);
      const a = await toss();
      await settled();
      ok(near(await box(), a.h), "with reduced motion it goes straight back instead of flying");
      const team = sql(`select m."teamId" from "TeamMember" m join "User" u on u.id=m."userId" join "Hackathon" h on h.id=m."hackathonId" where u.email='participant1@hacknexus.dev' and h.slug='nexus-hack-winter'`);
      await page.goto(`${BASE}/teams/${team}/submission`);
      await page.locator("[data-bottom-bar]").waitFor(); await nexi.waitFor(); await page.waitForTimeout(500);
      const b = await toss();
      ok(near(b.held, b.h), "on the submit page Nexi can't be picked up");
      await ctx.close();
    })(),
  ]);

  await browser.close();
  console.log(errors.length ? `\n${errors.length} browser errors:\n${errors.join("\n")}` : "\nno browser errors");
  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
