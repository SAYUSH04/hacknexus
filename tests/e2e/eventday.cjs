/* Event-day features: rubric presets + tie-break setting, projector screen and
 * results reveal, urgent announcements (full-screen alert + projector
 * takeover), the one-click Excel backup, and the installable app (manifest,
 * service worker, offline page, push subscription API).
 * Needs a freshly seeded database. */
(async () => {
const path = require("path");
const fs = require("fs");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");
const out = path.join(ART, "shots");
const browser = await launch();
const errors = [];
let fails = 0, step = 0;
const ok = (c, m) => { if (c) console.log("ok  ", m); else { fails++; console.log("FAIL", m); } };
async function ctxPage(viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 500) errors.push(`[5xx] ${r.url()} ${r.status()}`); });
  return { ctx, page };
}
async function shot(page, name) { await page.waitForLoadState("networkidle").catch(() => {}); await page.screenshot({ path: `${out}/eventday-${String(++step).padStart(2, "0")}-${name}.png` }); }
/** The projector link once "Show link" is pressed. Next can keep a hidden copy of the previous render, so read every match. */
async function projectorLink(page) {
  await page.getByRole("button", { name: "Show link" }).first().click();
  await page.waitForFunction(() => [...document.querySelectorAll('input[aria-label="Projector link"]')].some((i) => !i.value.includes("•")));
  return page.evaluate(() => [...document.querySelectorAll('input[aria-label="Projector link"]')].map((i) => i.value).find((v) => !v.includes("•")));
}
/** Reads an .xlsx (a zip of XML) with Node alone: sheet names, header row and row count per sheet. */
function readXlsx(file) {
  const zlib = require("zlib");
  const buf = fs.readFileSync(file);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const dataStart = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const raw = buf.subarray(dataStart, dataStart + size);
    files[name] = (method === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8");
    p += 46 + nameLen + extra + comment;
  }
  const names = [...files["xl/workbook.xml"].matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const sheets = {};
  names.forEach((n, i) => {
    const xml = files[`xl/worksheets/sheet${i + 1}.xml`];
    const first = xml.match(/<row r="1">(.*?)<\/row>/)?.[1] ?? "";
    sheets[n] = { rows: (xml.match(/<row /g) ?? []).length, header: [...first.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]) };
  });
  return { sheets, xml: Object.values(files).join("\n") };
}
async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email); await page.fill("#password", "Password123");
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard", { timeout: 15000 });
}

const LIVE = sql(`select id from "Hackathon" where slug='nexus-hack-winter'`);
const DONE = sql(`select id from "Hackathon" where slug='monsoon-build-2026'`);

const { ctx: actx, page: admin } = await ctxPage();
await login(admin, "admin@hacknexus.dev");

// ── 1. Rubric presets ────────────────────────────────────────────────
{
  const list = await (await actx.request.get(`${BASE}/api/rubric-presets`)).json();
  ok(list.presets.filter((p) => p.builtIn).length >= 5, "built-in rubric presets are listed");
  await admin.goto(`${BASE}/admin/hackathons/${LIVE}/setup`);
  await admin.getByLabel("Rubric preset").selectOption("builtin:social");
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Apply" }).click();
  await admin.getByText('Applied "Social impact"').waitFor({ timeout: 10000 });
  const names = sql(`select string_agg(name, ',' order by "order") from "JudgingCriterion" where "hackathonId"='${LIVE}'`);
  ok(names === "Problem relevance,Impact & reach,Feasibility,Technical execution,Pitch", "applying a preset replaces the event's criteria in order");
  await shot(admin, "setup-presets");

  const saved = await actx.request.post(`${BASE}/api/hackathons/${LIVE}/rubric`, { data: { name: "Winter 2026 rubric" } });
  ok(saved.status() === 201, "admin saves the event's criteria as a preset");
  const presetId = (await saved.json()).preset.id;
  ok((await actx.request.post(`${BASE}/api/hackathons/${LIVE}/rubric`, { data: { name: "Winter 2026 rubric" } })).status() === 409, "duplicate preset names are refused");
  const locked = await actx.request.put(`${BASE}/api/hackathons/${DONE}/rubric`, { data: { presetId } });
  ok(locked.status() === 409, "a preset can't replace criteria once judges have submitted scores");
  ok((await actx.request.delete(`${BASE}/api/rubric-presets/builtin:classic`)).status() === 400, "built-in presets can't be deleted");
  ok((await actx.request.delete(`${BASE}/api/rubric-presets/${presetId}`)).ok(), "saved presets can be deleted");

  ok((await actx.request.put(`${BASE}/api/hackathons/${LIVE}/tie-break`, { data: { autoTieBreak: false } })).ok(), "tie-break setting can be turned off");
  ok(sql(`select "autoTieBreak" from "Hackathon" where id='${LIVE}'`) === "f", "tie-break setting is stored");
  await actx.request.put(`${BASE}/api/hackathons/${LIVE}/tie-break`, { data: { autoTieBreak: true } });

  const { ctx: pctx } = await ctxPage();
  const pp = await pctx.newPage(); await login(pp, "participant1@hacknexus.dev");
  ok((await pctx.request.get(`${BASE}/api/rubric-presets`)).status() === 403, "participants can't read rubric presets");
  ok((await pctx.request.put(`${BASE}/api/hackathons/${LIVE}/screen`, { data: { action: "rotate-key" } })).status() === 403, "participants can't control the projector");
  await pctx.close();
}

// ── 2. Projector screen + results reveal ─────────────────────────────
let screenUrl;
{
  await admin.goto(`${BASE}/admin/hackathons/${DONE}/screen`);
  screenUrl = await projectorLink(admin);
  ok(/\/screen\/monsoon-build-2026\?k=[\w-]{20,}$/.test(screenUrl), "projector link carries a long secret key");
  await shot(admin, "projector-admin");

  const { ctx: sctx, page: screen } = await ctxPage({ width: 1920, height: 1080 });
  const anon = await sctx.request.get(`${BASE}/api/screen/monsoon-build-2026?k=wrong-key`);
  ok(anon.status() === 404, "a wrong key gets nothing");
  ok((await sctx.request.get(`${BASE}/api/screen/monsoon-build-2026`)).status() === 404, "no key and no admin session gets nothing");

  const local = screenUrl.replace(/^https?:\/\/[^/]+/, BASE);
  await screen.goto(local);
  await screen.getByText("countdown.exe").waitFor();
  ok(await screen.getByText("Results are out").first().isVisible(), "projector shows the event's phase");
  await shot(screen, "projector-countdown");

  await actx.request.put(`${BASE}/api/hackathons/${DONE}/screen`, { data: { action: "reveal", step: "reset", revealLimit: 3 } });
  await screen.getByText("And the results are…").waitFor({ timeout: 8000 });
  let data = await (await sctx.request.get(`${BASE}/api/screen/monsoon-build-2026?k=${new URL(local).searchParams.get("k")}`)).json();
  ok(data.reveal.revealed.length === 0 && data.reveal.total === 3, "before the reveal, no project names reach the screen");
  await shot(screen, "projector-reveal-0");

  await admin.reload();
  await admin.getByRole("button", { name: /Reveal #3/ }).click();
  const third = sql(`select s.title from "ResultEntry" r join "Submission" s on s.id=r."submissionId" where r."hackathonId"='${DONE}' order by rank limit 1 offset 2`);
  await screen.getByText(third).first().waitFor({ timeout: 8000 });
  data = await (await sctx.request.get(`${BASE}/api/screen/monsoon-build-2026?k=${new URL(local).searchParams.get("k")}`)).json();
  ok(data.reveal.revealed.length === 1 && data.reveal.revealed[0].place === 3, "revealing one place sends only third place");
  await shot(screen, "projector-reveal-3rd");
  await actx.request.put(`${BASE}/api/hackathons/${DONE}/screen`, { data: { action: "reveal", step: "next" } });
  await actx.request.put(`${BASE}/api/hackathons/${DONE}/screen`, { data: { action: "reveal", step: "next" } });
  const winner = sql(`select s.title from "ResultEntry" r join "Submission" s on s.id=r."submissionId" where r."hackathonId"='${DONE}' order by rank limit 1`);
  await screen.getByText("1st_place.exe").waitFor({ timeout: 8000 });
  ok(await screen.getByText(winner).first().isVisible(), "the winner is revealed last");
  await screen.waitForTimeout(800);
  await shot(screen, "projector-winner");

  await actx.request.put(`${BASE}/api/hackathons/${DONE}/screen`, { data: { action: "set-mode", mode: "message", message: "Lunch is served in the atrium 🍕" } });
  await screen.getByText("Lunch is served in the atrium").waitFor({ timeout: 8000 });
  ok(true, "big message mode shows on the projector");
  await shot(screen, "projector-message");

  await actx.request.put(`${BASE}/api/hackathons/${DONE}/screen`, { data: { action: "rotate-key" } });
  await screen.getByText("This screen link was turned off").waitFor({ timeout: 8000 });
  ok(true, "a rotated key turns the old projector link off");
  await sctx.close();
}

// ── 3. Urgent announcement: full-screen alert + projector takeover ───
{
  await admin.goto(`${BASE}/admin/hackathons/${LIVE}/screen`);
  const liveScreen = (await projectorLink(admin)).replace(/^https?:\/\/[^/]+/, BASE);
  const { ctx: sctx, page: screen } = await ctxPage({ width: 1920, height: 1080 });
  await screen.goto(liveScreen);
  await screen.getByText(/Submissions close in|Hacking starts in|Event wraps up in/).first().waitFor();
  await shot(screen, "projector-live-countdown");

  const { ctx: pctx, page: phone } = await ctxPage({ width: 390, height: 844 });
  await login(phone, "participant1@hacknexus.dev");
  await phone.waitForTimeout(1500); // stream connected

  await admin.goto(`${BASE}/admin/hackathons/${LIVE}/operations`);
  const composer = admin.locator("form").filter({ has: admin.locator("#a-title") });
  await composer.locator("#a-title").fill("Submissions close in 30 minutes");
  await composer.locator("#a-body").fill("Push your final commit and press Submit on your team page now.");
  await composer.getByLabel(/Urgent: alert every phone/).check();
  await composer.getByRole("button", { name: "Post announcement" }).click();
  await admin.getByText("Urgent alert sent to every phone").waitFor({ timeout: 10000 });
  ok(sql(`select urgent from "Announcement" where title='Submissions close in 30 minutes'`) === "t", "urgent announcement is stored as urgent");
  ok(Number(sql(`select count(*) from "Notification" where urgent and title like '%Submissions close in 30 minutes'`)) > 1, "every participant gets an urgent notification");

  const alert = phone.getByRole("alertdialog");
  await alert.waitFor({ timeout: 12000 });
  ok(await alert.getByText("Submissions close in 30 minutes").isVisible(), "participant's open tab pops a full-screen urgent alert");
  await shot(phone, "phone-urgent-alert");
  await alert.getByRole("button", { name: "Got it" }).click();
  await phone.waitForTimeout(800);
  ok(sql(`select "readAt" is not null from "Notification" n join "User" u on u.id=n."userId" where u.email='participant1@hacknexus.dev' and n.urgent order by n."createdAt" desc limit 1`) === "t", "dismissing the alert marks it read");
  await phone.reload();
  await phone.waitForTimeout(4500);
  ok(!(await phone.getByRole("alertdialog").isVisible()), "a dismissed alert doesn't come back on reload");

  // A participant who opens the site after it was sent still sees it.
  const { ctx: p2ctx, page: late } = await ctxPage({ width: 390, height: 844 });
  const lateEmail = sql(`select u.email from "Registration" r join "User" u on u.id=r."userId" where r."hackathonId"='${LIVE}' and u.email <> 'participant1@hacknexus.dev' and r.status in ('APPROVED','PENDING') limit 1`);
  await login(late, lateEmail);
  await late.getByRole("alertdialog").waitFor({ timeout: 12000 });
  ok(true, "someone who opens the site after the alert still gets it");

  await screen.getByText("URGENT ANNOUNCEMENT").waitFor({ timeout: 8000 });
  ok(true, "the urgent notice takes over the projector");
  await shot(screen, "projector-urgent");
  await Promise.all([sctx.close(), pctx.close(), p2ctx.close()]);
}

// ── 4. One-click backup ───────────────────────────────────────────────
{
  await admin.goto(`${BASE}/admin/hackathons/${DONE}`);
  const [dl] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("link", { name: /Download backup/ }).click()]);
  const file = path.join(ART, "backup.xlsx");
  await dl.saveAs(file);
  ok(/^monsoon-build-2026-backup-\d{8}-\d{4}\.xlsx$/.test(dl.suggestedFilename()), "backup file is named after the event and time");
  const parsed = readXlsx(file);
  ok(["Summary", "Registrations", "Teams", "Submissions", "Judge scores", "Results", "Check-ins", "Staff", "Schedule"].every((s) => s in parsed.sheets), "backup has a sheet for each part of the event");
  ok(parsed.sheets.Registrations.header.includes("check-in code"), "registrations include check-in codes for an offline desk");
  ok(parsed.sheets["Judge scores"].rows - 1 === Number(sql(`select count(*) from "Evaluation" e join "Submission" s on s.id=e."submissionId" where s."hackathonId"='${DONE}'`)), "every evaluation is in the backup");
  ok(parsed.sheets.Results.rows - 1 === Number(sql(`select count(*) from "ResultEntry" where "hackathonId"='${DONE}'`)), "every result is in the backup");
  ok(!parsed.xml.includes("$2a$") && !parsed.xml.includes("$2b$"), "no password hashes in the file");
  const { ctx: pctx } = await ctxPage();
  const p = await pctx.newPage(); await login(p, "participant1@hacknexus.dev");
  ok((await pctx.request.get(`${BASE}/api/hackathons/${DONE}/backup`)).status() === 403, "participants can't download a backup");
  await pctx.close();
  await shot(admin, "overview-backup");
}

// ── 5. Install on phone ──────────────────────────────────────────────
{
  const m = await actx.request.get(`${BASE}/manifest.webmanifest`);
  const manifest = await m.json();
  ok(m.ok() && manifest.display === "standalone" && manifest.icons.some((i) => i.purpose === "maskable"), "web app manifest is installable");
  for (const i of manifest.icons) ok((await actx.request.get(`${BASE}${i.src}`)).ok(), `icon ${i.src} is served`);
  const sw = await actx.request.get(`${BASE}/sw.js`);
  ok(sw.ok() && /no-cache/.test(sw.headers()["cache-control"] ?? ""), "service worker is served and never cached");
  ok((await actx.request.get(`${BASE}/offline`)).ok(), "offline fallback page exists");

  const key = await (await actx.request.get(`${BASE}/api/push`)).json();
  ok(typeof key.publicKey === "string" && key.publicKey.length > 80, "push public key is available");
  const endpoint = "https://push.example.test/send/abc123";
  const sub = { endpoint, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } };
  ok((await actx.request.post(`${BASE}/api/push`, { data: sub })).status() === 201, "a device can subscribe to alerts");
  ok((await actx.request.post(`${BASE}/api/push`, { data: { ...sub, endpoint: "http://insecure.test/x" } })).status() === 400, "non-https push endpoints are refused");
  ok(sql(`select count(*) from "PushSubscription" where endpoint='${endpoint}'`) === "1", "subscription is stored");
  ok((await actx.request.delete(`${BASE}/api/push`, { data: { endpoint } })).ok(), "a device can unsubscribe");
  ok(sql(`select count(*) from "PushSubscription" where endpoint='${endpoint}'`) === "0", "subscription is removed");

  // Service worker registers in the production build and the page still works offline-ish.
  const { ctx: mctx, page: mob } = await ctxPage({ width: 390, height: 844 });
  await login(mob, "volunteer1@hacknexus.dev");
  const registered = await mob.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  ok(registered, "service worker installs on a phone-sized browser");
  await mob.reload(); await mob.waitForLoadState("networkidle");
  const before = errors.length;
  await mctx.setOffline(true);
  await mob.goto(`${BASE}/dashboard`).catch(() => {});
  ok(await mob.getByText(/Volunteer|Dashboard|Welcome/i).first().isVisible().catch(() => false), "a page opened before still loads with no connection");
  await mob.goto(`${BASE}/profile`).catch(() => {});
  ok(await mob.getByText("You're offline").isVisible().catch(() => false), "a page never opened shows the offline screen");
  await shot(mob, "phone-offline");
  // Failed requests while offline are the point of this step, not bugs.
  errors.splice(before);
  await mctx.setOffline(false);
  await mctx.close();
}

// ── 6. Light and dark mode ───────────────────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/hackathons`);
  const isDark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
  ok(!(await isDark()), "opens in light mode, even on a device that's set to dark");
  const mode = page.getByRole("switch", { name: "Dark mode" });
  await mode.click();
  ok(await isDark() && (await mode.getAttribute("aria-checked")) === "true", "the toggle switches to dark instantly");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(bg === "rgb(17, 18, 42)", "dark canvas colour is applied");
  await page.reload();
  ok(await isDark(), "the choice is remembered after a reload, with no light flash");
  await page.waitForFunction(() => document.querySelector('[role=switch][aria-label="Dark mode"]')?.getAttribute("aria-checked") === "true");
  await mode.click();
  ok(!(await isDark()), "the toggle switches back to light");
  await ctx.close();
}

// ── 6b. Draft, publish or completed, straight from the new-event form ───
{
  const { ctx, page } = await ctxPage();
  await login(page, "admin@hacknexus.dev");
  const local = (days) => { const d = new Date(Date.now() + days * 86_400_000); return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
  const fill = async (title, days) => {
    await page.goto(`${BASE}/admin/hackathons/new`);
    await page.fill("#title", title); await page.fill("#description", "Made by the status check, start to finish.");
    for (const [k, d] of Object.entries({ registrationOpensAt: days - 3, registrationClosesAt: days - 2, startsAt: days - 1, submissionDeadline: days, endsAt: days })) await page.fill(`#${k}`, local(d));
  };
  const press = (name) => page.getByRole("button", { name, exact: true }).click();
  const statusOf = (title) => sql(`select status from "Hackathon" where title='${title}'`);

  await fill("Status future", 10);
  await press("Completed");
  await page.getByRole("alert").getByText(/hasn't ended yet/).waitFor();
  ok(statusOf("Status future") === "", "an event still to come can't be created as completed");
  await press("Publish");
  await page.waitForURL(/\/setup$/);
  ok(statusOf("Status future") === "PUBLISHED", "Publish creates the event and makes it public");
  const futureId = page.url().split("/").at(-2);
  const early = await ctx.request.post(`${BASE}/api/hackathons/${futureId}/status`, { data: { status: "COMPLETED" } });
  ok(early.status() === 400, "a published event can't be completed before it ends");

  await fill("Status draft", 10);
  await press("Create draft");
  await page.waitForURL(/\/setup$/);
  ok(statusOf("Status draft") === "DRAFT", "Create draft keeps the event private");

  await fill("Status past", -10);
  await press("Completed");
  await page.waitForURL(/\/admin\/hackathons\/(?!new)[^/]+$/);
  ok(statusOf("Status past") === "COMPLETED", "Completed records an event that is over");
  await page.goto(`${BASE}/hackathons?q=Status`);
  const list = await page.locator("body").innerText();
  ok(/Status future/.test(list) && /Status past/.test(list) && /Completed/i.test(list) && !/Status draft/.test(list), "the public list shows the published and the completed event, not the draft");
  sql(`delete from "Hackathon" where title like 'Status %'`);
  await ctx.close();
}

// ── 7. Nexi, the page guide ───────────────────────────────────────────
{
  const { ctx, page } = await ctxPage();
  // Test browsers get no automatic pop-ups; this flag turns them on, like a real visit.
  await ctx.addInitScript(() => { try { localStorage.setItem("hnx-nexi-test", "1"); } catch {} });
  await page.goto(`${BASE}/`);
  const guide = page.getByRole("button", { name: /Nexi, your HackNexus guide/ });
  await guide.waitFor({ timeout: 5000 });
  ok(await guide.isVisible(), "Nexi is in the corner of the home page");
  const bubble = page.getByRole("status").filter({ hasText: /^nexi/i });
  await bubble.waitFor({ timeout: 5000 });
  ok(/keep your whole/i.test(await bubble.textContent()), "Nexi greets with a tip for the page");
  await bubble.getByRole("button", { name: "Next tip" }).click();
  ok(/tip 2\/2/i.test(await bubble.textContent()), "Next tip shows the following tip");
  await page.goto(`${BASE}/hackathons/nexus-hack-winter`);
  await bubble.waitFor({ timeout: 5000 });
  ok(/dates, prizes/i.test(await bubble.textContent()), "the tip changes with the page");
  await bubble.getByRole("button", { name: "Hide Nexi" }).click();
  ok(!(await guide.isVisible()), "Hide Nexi tucks him away");
  await page.reload();
  const back = page.getByRole("button", { name: "Bring Nexi back" });
  await back.waitFor({ timeout: 5000 });
  ok(!(await guide.isVisible()), "hidden stays hidden after a reload");
  await back.click();
  await guide.waitFor({ timeout: 5000 });
  ok(await guide.isVisible(), "he comes back with one tap");
  await page.close();

  const p2 = await ctx.newPage();
  p2.on("pageerror", (e) => errors.push(`[pageerror] ${p2.url()} ${e.message}`));
  await login(p2, "participant1@hacknexus.dev");
  await p2.goto(`${BASE}/profile`);
  const nexiBubble = p2.getByRole("status").filter({ hasText: /^nexi/i });
  await nexiBubble.waitFor({ timeout: 5000 });
  ok(/skills/i.test(await nexiBubble.textContent()), "signed-in pages get their own tips");
  // A success anywhere makes him cheer.
  await p2.evaluate(() => window.dispatchEvent(new CustomEvent("hnx:nexi", { detail: { mood: "cheer", text: "Test cheer!" } })));
  await p2.getByText("Test cheer!").waitFor({ timeout: 3000 });
  ok(true, "Nexi can be made to react from anywhere in the app");
  await ctx.close();
}

await browser.close();
console.log(errors.length ? `\n${errors.length} browser errors:\n${errors.join("\n")}` : "\nno browser errors");
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails || errors.length ? 1 : 0);
})();
