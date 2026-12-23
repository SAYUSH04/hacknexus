/* Judge & volunteer accounts: admin bulk creation, judge opens an event by its
 * hackathon ID and scores a team, volunteer desk search / manual check-in /
 * walk-in registration. Needs a freshly seeded database. */
(async () => {
const path = require("path");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");
const out = path.join(ART, "shots");
const browser = await launch();
const errors = [];
let fails = 0, step = 0;
const ok = (c, m) => { if (c) console.log("ok  ", m); else { fails++; console.log("FAIL", m); } };
async function ctxPage() {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 500) errors.push(`[5xx] ${r.url()} ${r.status()}`); });
  return { ctx, page };
}
async function shot(page, name) { await page.waitForLoadState("networkidle").catch(() => {}); await page.screenshot({ path: `${out}/staff-${String(++step).padStart(2, "0")}-${name}.png` }); }
async function login(page, email, password = "Password123") {
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email); await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard", { timeout: 15000 });
}
/** First sign-in with a temporary password: forced to choose a new one, then lands on the dashboard. */
async function firstLogin(page, ctx, email, temp, next) {
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email); await page.fill("#password", temp);
  await page.click("button[type=submit]");
  await page.waitForURL("**/set-password", { timeout: 15000 });
  const blocked = await ctx.request.get(`${BASE}/api/notifications`);
  ok(blocked.status() === 403, `${email.split("@")[0]}: APIs are blocked until the password is changed`);
  await page.goto(`${BASE}/judge`); await page.waitForURL("**/set-password");
  await page.fill("#currentPassword", temp); await page.fill("#newPassword", next); await page.fill("#confirm", next);
  await page.getByRole("button", { name: "Save and continue" }).click();
  await page.waitForURL("**/dashboard", { timeout: 15000 });
  ok(sql(`select "mustChangePassword" from "User" where email='${email}'`) === "f", `${email.split("@")[0]}: chose a new password and carried on signed in`);
}

// 0. A session the database no longer accepts (password changed elsewhere) ends at
// the sign-in page instead of an endless redirect, both on a page load and on a link click.
for (const how of ["page load", "link click"]) {
  const { ctx, page } = await ctxPage();
  await login(page, "volunteer2@hacknexus.dev");
  await page.locator('a[href="/profile"]').first().waitFor();
  sql(`update "User" set "passwordChangedAt"=now() + interval '1 second' where email='volunteer2@hacknexus.dev'`);
  if (how === "page load") await page.goto(`${BASE}/volunteer`).catch(() => {});
  else await page.locator('a[href="/profile"]').first().click();
  await page.waitForURL(/\/login\?ended=1/, { timeout: 15000 }).catch(() => {});
  ok(/\/login\?ended=1/.test(page.url()), `ended session, ${how}: back at the sign-in page`);
  await login(page, "volunteer2@hacknexus.dev");
  const r = await ctx.request.get(`${BASE}/session-ended`, { headers: { accept: "text/html" } });
  ok(r.url().endsWith("/dashboard"), `ended session, ${how}: can sign in again, and a valid session isn't ended`);
  await ctx.close();
}

const SLUG = "nexus-hack-winter";
const hid = sql(`select id from "Hackathon" where slug='${SLUG}'`);
// Make the seeded draft project scoreable for this run.
sql(`update "Submission" set status='SUBMITTED', "submittedAt"=now() where "hackathonId"='${hid}'`);
const teamId = sql(`select "teamId" from "Submission" where "hackathonId"='${hid}' limit 1`);

// 1. Admin creates 3 judges (quick mode) and 2 named volunteers for the event.
const { ctx: actx, page: admin } = await ctxPage();
await login(admin, "admin@hacknexus.dev");
await admin.goto(`${BASE}/admin/staff`); await shot(admin, "admin-staff");
const judgeRes = await actx.request.post(`${BASE}/api/admin/staff-accounts`, { data: { role: "JUDGE", count: 3, hackathonId: hid } });
ok(judgeRes.status() === 201, "admin creates 3 judge accounts");
const judges = (await judgeRes.json()).credentials;
ok(judges.length === 3 && judges.every((c) => /@hnx\.local$/.test(c.email) && /^[\w]{4}-[\w]{4}-[\w]{4}$/.test(c.password)), "generated logins and passwords look right");
ok(Number(sql(`select count(*) from "EventStaff" where "hackathonId"='${hid}' and role='JUDGE' and "userId" in (select id from "User" where email like '%@hnx.local')`)) === 3, "new judges are added to the event");
ok(!sql(`select password from "User" where email='${judges[0].email}'`).includes(judges[0].password), "only a hash is stored");

// UI path: named volunteers through the form, credential sheet shown once.
await admin.getByRole("radio", { name: /Volunteers/ }).click();
await admin.getByRole("tab", { name: "Named list" }).click();
const volEmail = `vol${Date.now()}@example.com`;
await admin.fill("#sa-names", `Riya Desk, ${volEmail}\nKaran Scanner`);
await admin.selectOption("#sa-event", hid);
await admin.getByRole("button", { name: "Create 2 volunteer accounts" }).click();
await admin.getByText("Login details").first().waitFor({ timeout: 15000 });
await shot(admin, "credential-sheet");
const rows = await admin.locator("[role=dialog] tbody tr").allInnerTexts();
ok(rows.length === 2 && rows[0].includes(volEmail), "credential sheet lists both volunteers");
const volPassword = (await admin.locator("[role=dialog] tbody tr").first().locator("td").nth(2).innerText()).trim();
await admin.keyboard.press("Escape");

const dup = await actx.request.post(`${BASE}/api/admin/staff-accounts`, { data: { role: "VOLUNTEER", people: [{ name: "Again", email: volEmail }] } });
ok(dup.status() === 409, "an existing email is refused");
const badCount = await actx.request.post(`${BASE}/api/admin/staff-accounts`, { data: { role: "JUDGE", count: 500 } });
ok(badCount.status() === 400, "more than 100 at once is refused");
const asAdminRole = await actx.request.post(`${BASE}/api/admin/staff-accounts`, { data: { role: "ADMIN", count: 1 } });
ok(asAdminRole.status() === 400, "can't mint admin accounts here");

// New password for a judge invalidates the old one.
const reset = await actx.request.post(`${BASE}/api/admin/staff-accounts/${judges[2].id}/password`, { data: {} });
ok(reset.status() === 200, "admin issues a new judge password");
const newPw = (await reset.json()).credential.password;
ok(newPw !== judges[2].password, "new password differs");
const adminId = sql(`select id from "User" where email='admin@hacknexus.dev'`);
const adminReset = await actx.request.post(`${BASE}/api/admin/staff-accounts/${adminId}/password`, { data: {} });
ok(adminReset.status() === 403, "temp passwords can't be issued for admin accounts");

// 2. Non-admins can't create accounts.
{
  const { ctx, page } = await ctxPage();
  await login(page, "judge1@hacknexus.dev");
  const r = await ctx.request.post(`${BASE}/api/admin/staff-accounts`, { data: { role: "JUDGE", count: 1 } });
  ok(r.status() === 403, "a judge can't create accounts");
  await ctx.close();
}

// 3. Judge signs in with the generated login and opens the event by its ID.
{
  const { ctx, page } = await ctxPage();
  await firstLogin(page, ctx, judges[0].email, judges[0].password, "MyJudgePass99");
  await page.goto(`${BASE}/judge`); await shot(page, "judge-home");
  await page.fill("#hackathon-code", "no-such-event");
  await page.getByRole("button", { name: "Open teams" }).click();
  await page.waitForURL(/missing=1/);
  await page.getByText(/No hackathon with that ID/).waitFor({ timeout: 10000 }).catch(() => {});
  ok(await page.getByText(/No hackathon with that ID/).isVisible(), "unknown ID shows a friendly message");
  // An event they're not a judge of looks the same as a missing one.
  await page.goto(`${BASE}/judge/h/greenstack-2027`);
  await page.waitForURL(/missing=1/, { timeout: 10000 }).catch(() => {});
  ok(page.url().includes("missing=1"), "an event they don't judge is not revealed");

  await page.fill("#hackathon-code", SLUG.toUpperCase());
  await page.getByRole("button", { name: "Open teams" }).click();
  await page.waitForURL(`**/judge/h/${SLUG}`);
  await shot(page, "judge-teams");
  ok(await page.getByText("Ready to score").first().isVisible(), "team list shows a scoreable project");
  await page.locator(`a[href$="/${teamId}"]`).click();
  await page.waitForURL(`**/${teamId}`);
  ok(await page.getByText(/^Team /).first().isVisible(), "team page shows members");
  await shot(page, "judge-team");
  await page.getByRole("button", { name: /Start evaluating/ }).click();
  await page.getByRole("radiogroup").first().waitFor({ timeout: 15000 });
  for (const g of await page.getByRole("radiogroup").all()) await g.getByRole("radio").nth(7).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /Submit/ }).click();
  await page.waitForURL(`**/judge/h/${SLUG}`, { timeout: 15000 });
  await page.waitForTimeout(500);
  ok(await page.getByText("You scored this").first().isVisible(), "submitted evaluation shows in the team list");
  ok(sql(`select status from "Evaluation" where "judgeId"='${judges[0].id}'`) === "SUBMITTED", "evaluation stored as submitted");
  const other = await ctx.request.post(`${BASE}/api/hackathons/${sql(`select id from "Hackathon" where slug='greenstack-2027'`)}/judging/claim`, { data: { submissionId: "x" } });
  ok(other.status() === 403, "a judge can't claim projects in another event");
  await page.goto(`${BASE}/judge/h/${SLUG}/sheet`); await page.waitForLoadState("networkidle");
  ok(await page.getByText("Judge score sheet").isVisible(), "judge sees a printable score sheet");
  await shot(page, "judge-sheet");
  await ctx.close();
}

// 3b. Second judge declares a conflict of interest; it blocks scoring and assignment.
const subId = sql(`select id from "Submission" where "teamId"='${teamId}'`);
{
  const { ctx, page } = await ctxPage();
  await firstLogin(page, ctx, judges[1].email, judges[1].password, "SecondJudge99");
  await page.goto(`${BASE}/judge/h/${SLUG}/${teamId}`);
  await page.getByText(/conflict of interest with this team/).click();
  await page.fill("#coi-reason", "Team lead is my classmate");
  await page.getByRole("button", { name: "Step aside from this team" }).click();
  await page.getByText("You stepped aside").waitFor({ timeout: 10000 });
  ok(true, "judge declares a conflict of interest");
  await shot(page, "judge-conflict");
  const claim = await ctx.request.post(`${BASE}/api/hackathons/${hid}/judging/claim`, { data: { submissionId: subId } });
  ok(claim.status() === 400, "a conflicted judge can't start scoring that team");
  await ctx.close();
}
{
  const r = await actx.request.post(`${BASE}/api/hackathons/${hid}/judging/assign`, { data: { mode: "manual", submissionId: subId, judgeIds: [judges[1].id] } });
  ok(r.status() === 400, "admin can't assign a judge who declared a conflict");
  await admin.goto(`${BASE}/admin/hackathons/${hid}/judging`); await admin.waitForLoadState("networkidle");
  ok(await admin.getByText("Score spread").isVisible(), "admin sees the score spread");
  ok(await admin.getByText(/conflict of interest/).first().isVisible(), "admin sees the conflict on the assignments table");
  await shot(admin, "admin-judging");
  await admin.goto(`${BASE}/admin/hackathons/${hid}/judging/sheet`); await admin.waitForLoadState("networkidle");
  ok(await admin.getByText("Official score sheet").isVisible() && await admin.getByText("Team lead is my classmate").isVisible(), "admin score sheet lists scores and conflicts");
  await shot(admin, "admin-sheet");
}

// 4. Volunteer desk: search, manual check-in, walk-in.
{
  const { ctx, page } = await ctxPage();
  await firstLogin(page, ctx, volEmail, volPassword, "MyVolPass99");
  await page.goto(`${BASE}/volunteer/${hid}`); await page.waitForLoadState("networkidle");
  const p = sql(`select u.name from "Registration" r join "User" u on u.id=r."userId" where r."hackathonId"='${hid}' and r.status='APPROVED' and not exists (select 1 from "Attendance" a where a."registrationId"=r.id) limit 1`);
  await page.getByLabel("Find a participant").fill(p.slice(0, 6));
  const row = page.locator("li", { hasText: p }).first();
  await row.getByRole("button", { name: /Check in/ }).click();
  await row.getByRole("button", { name: /Check out/ }).waitFor({ timeout: 10000 });
  ok(true, "volunteer finds a participant and checks them in by hand");
  await shot(page, "desk-search");

  const walkEmail = `walkin${Date.now()}@example.com`;
  await page.fill("#wi-name", "Walk In Person"); await page.fill("#wi-email", walkEmail);
  await page.getByRole("button", { name: /Register walk-in/ }).click();
  await page.getByText(/is registered and checked in/).waitFor({ timeout: 15000 });
  ok(await page.getByText("New account created").isVisible(), "walk-in gets a new account with a temporary password");
  await shot(page, "desk-walkin");
  ok(sql(`select r.status from "Registration" r join "User" u on u.id=r."userId" where u.email='${walkEmail}'`) === "APPROVED", "walk-in registration is approved");
  const again = await ctx.request.post(`${BASE}/api/hackathons/${hid}/desk/walk-in`, { data: { name: "Walk In Person", email: walkEmail, checkIn: false } });
  ok(again.status() === 409, "registering the same walk-in twice is refused");
  const otherEvent = await ctx.request.get(`${BASE}/api/hackathons/${sql(`select id from "Hackathon" where slug='greenstack-2027'`)}/desk/search?q=ab`);
  ok(otherEvent.status() === 403, "a volunteer can't use another event's desk");

  // Meals & swag: only admins define items; volunteers scan.
  const noAdd = await ctx.request.post(`${BASE}/api/hackathons/${hid}/perks`, { data: { name: "Dinner" } });
  ok(noAdd.status() === 403, "volunteers can't add meal/swag items");
  const add = await actx.request.post(`${BASE}/api/hackathons/${hid}/perks`, { data: { name: "Lunch day 1", kind: "MEAL" } });
  ok(add.status() === 201, "admin adds a meal");
  const perkId = (await add.json()).perk.id;
  const passCode = sql(`select "checkInCode" from "Registration" where "hackathonId"='${hid}' and status='APPROVED' limit 1`);
  await page.reload(); await page.waitForLoadState("networkidle");
  await page.getByLabel("Pass code for meals and swag").fill(`hnx:${passCode}`);
  await page.getByRole("button", { name: "Hand out" }).click();
  await page.getByText(/Give Lunch day 1/).waitFor({ timeout: 10000 });
  ok(true, "first scan hands out lunch");
  await page.getByLabel("Pass code for meals and swag").fill(passCode);
  await page.getByRole("button", { name: "Hand out" }).click();
  await page.getByText(/already collected Lunch day 1/).waitFor({ timeout: 10000 });
  ok(true, "second scan for the same lunch is refused");
  await shot(page, "desk-perks");
  ok(Number(sql(`select count(*) from "PerkRedemption" where "perkId"='${perkId}'`)) === 1, "exactly one lunch recorded");
  const bad = await ctx.request.post(`${BASE}/api/hackathons/${hid}/perks/redeem`, { data: { perkId, code: "not-a-real-code" } });
  ok(bad.status() === 404, "an unknown pass is refused");
  await ctx.close();
}

// 5. Participant can't use the desk.
{
  const { ctx, page } = await ctxPage();
  await login(page, "participant1@hacknexus.dev");
  const r = await ctx.request.post(`${BASE}/api/hackathons/${hid}/desk/walk-in`, { data: { name: "X Y", email: "x@y.com" } });
  ok(r.status() === 403, "participants can't register walk-ins");
  await ctx.close();
}

await actx.close();
console.log("\nconsole errors:", errors.length ? errors : "none");
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
await browser.close();
if (fails || errors.length) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exit(1); });
