(async () => {
const path = require("path");
const { BASE, ART, launch, isExpectedConsoleError } = require("./_helpers.cjs");
const out = path.join(ART, "shots");
const fs = require("fs"); fs.mkdirSync(out, { recursive: true });
const browser = await launch();
const errors = [];
let step = 0;
async function newUser() {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 500) errors.push(`[5xx] ${r.url()} ${r.status()}`); });
  return { ctx, page };
}
async function shot(page, name) { await page.waitForLoadState("networkidle").catch(() => {}); await page.screenshot({ path: `${out}/${String(++step).padStart(2, "0")}-${name}.png`, fullPage: false }); }
async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email); await page.fill("#password", "Password123");
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard", { timeout: 15000 });
}
const check = (cond, msg) => { if (!cond) { errors.push(`[assert] ${msg}`); console.log("FAIL", msg); } else console.log("ok  ", msg); };

// 1. Public pages
{
  const { page, ctx } = await newUser();
  await page.goto(BASE); await shot(page, "home");
  await page.goto(`${BASE}/hackathons`); await shot(page, "hackathons");
  await page.goto(`${BASE}/hackathons/nexus-hack-winter`); await shot(page, "hackathon-detail");
  await page.goto(`${BASE}/hackathons/monsoon-build-2026/results`); await shot(page, "results");
  check(await page.getByText("FloodSense").first().isVisible(), "results page shows winner");
  const r = await page.goto(`${BASE}/hackathons/spring-sprint-2027`); check(r.status() === 404, "draft hidden from public");
  await page.goto(`${BASE}/dashboard`); check(page.url().includes("/login"), "dashboard redirects to login when signed out");
  // API protection
  const api = await ctx.request.post(`${BASE}/api/hackathons`, { data: {} }); check(api.status() === 401, "create hackathon API needs auth");
  await ctx.close();
}

// 2. New participant registers + team registration
let newEmail = `tester${Date.now()}@example.com`;
{
  const { page, ctx } = await newUser();
  await page.goto(`${BASE}/register`);
  await page.fill("#name", "Test Person"); await page.fill("#email", newEmail); await page.fill("#password", "short");
  await page.click("button[type=submit]");
  await page.waitForTimeout(800);
  check(await page.getByText(/at least 8 characters/).first().isVisible(), "weak password rejected with message");
  await page.fill("#password", "tidal-Lantern-47");
  const typeOf = () => page.getAttribute("#password", "type");
  check((await typeOf()) === "password", "password starts hidden");
  await page.getByRole("button", { name: "Show password" }).click();
  check((await typeOf()) === "text" && (await page.inputValue("#password")) === "tidal-Lantern-47", "eye button shows the password and keeps what was typed");
  await page.getByRole("button", { name: "Hide password" }).click();
  check((await typeOf()) === "password", "eye button hides it again");
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard", { timeout: 15000 }); await shot(page, "participant-dashboard-new");
  // Self-escalation attempt
  const me = await ctx.request.patch(`${BASE}/api/admin/users/x`, { data: { role: "ADMIN" } }); check(me.status() === 403, "participant cannot call admin API");
  await page.goto(`${BASE}/hackathons/greenstack-2027`);
  await page.getByRole("button", { name: /Register now/ }).click();
  await page.getByText("Register as a team").click();
  await page.fill("#teamName", "Greenies");
  await page.getByRole("button", { name: "Confirm registration" }).click();
  await page.waitForTimeout(1500);
  await shot(page, "after-register");
  check(await page.getByText("Approved").first().isVisible(), "instant approval when approval not required");
  await page.goto(`${BASE}/my/events/greenstack-2027`); await shot(page, "event-space");
  check(await page.locator("svg").filter({ has: page.locator("path") }).count() > 0, "event space renders");
  check(await page.getByText("Greenies").first().isVisible(), "team created during registration");
  // invite participant9 (registered for greenstack)
  await page.getByRole("link", { name: "Manage team" }).click();
  await page.fill("input[type=email]", "participant9@hacknexus.dev");
  await page.getByRole("button", { name: "Invite" }).click();
  await page.waitForTimeout(1200);
  const invited = await page.locator("li").filter({ has: page.getByRole("button", { name: "Cancel invitation" }) }).first().innerText().catch(() => "");
  check(/sent/.test(invited) && !invited.includes("@"), "invite listed as pending, without the email address");
  await shot(page, "team-page");
  // duplicate registration via API

  await ctx.close();
}
{
  const { page, ctx } = await newUser();
  await login(page, "participant9@hacknexus.dev");
  await shot(page, "participant9-dashboard");
  await page.getByRole("button", { name: "Accept" }).first().click();
  await page.waitForTimeout(1500);
  await page.goto(`${BASE}/teams`); 
  check(await page.getByText("Greenies").first().isVisible(), "participant9 joined Greenies");
  await ctx.close();
}

// 3. Participant1 submits project in live event
{
  const { page, ctx } = await newUser();
  await login(page, "participant1@hacknexus.dev");
  await shot(page, "participant1-dashboard");
  await page.goto(`${BASE}/teams`);
  await page.getByRole("link", { name: "Byte Me" }).click();
  await page.getByRole("link", { name: /Edit submission/ }).first().click();
  await page.waitForURL("**/submission");
  await page.fill("#liveUrl", "javascript:alert(1)");
  await page.getByRole("button", { name: /Submit project/ }).click().catch(() => {});
  await page.waitForTimeout(600);
  await page.fill("#liveUrl", "https://clinicq.example.com");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /Submit project/ }).click();
  await page.waitForTimeout(2000);
  await shot(page, "submission");
  check(await page.getByText("Submitted").first().isVisible(), "submission submitted");
  await page.goto(`${BASE}/my/certificates`); await shot(page, "certificates");
  const pdfLink = await page.getByRole("link", { name: /Download PDF/ }).first().getAttribute("href");
  const pdf = await ctx.request.get(`${BASE}${pdfLink}`);
  check(pdf.status() === 200 && (await pdf.body()).subarray(0, 5).toString() === "%PDF-", "certificate PDF downloads");
  fs.writeFileSync(path.join(ART, "cert.pdf"), await pdf.body());
  await ctx.close();
}

// 4. Admin: approve, assign judges, look around
let liveId;
{
  const { page, ctx } = await newUser();
  await login(page, "admin@hacknexus.dev");
  await shot(page, "admin-dashboard");
  await page.goto(`${BASE}/admin/hackathons`);
  await page.getByRole("link", { name: "Nexus Hack: Winter Edition" }).click();
  await page.waitForURL(/admin\/hackathons\/[^/]+$/); liveId = page.url().split("/").pop();
  await shot(page, "admin-event-overview");
  await page.goto(`${BASE}/admin/hackathons/${liveId}/registrations?status=PENDING`);
  await shot(page, "admin-registrations");
  await page.getByRole("checkbox", { name: "Select all" }).check();
  await page.getByRole("button", { name: "Approve" }).first().click();
  await page.waitForTimeout(1500);
  check((await page.getByText("No registrations match").count()) === 1, "pending registrations approved");
  for (const p of ["setup", "people", "teams", "submissions", "operations", "certificates", "edit"]) {
    await page.goto(`${BASE}/admin/hackathons/${liveId}/${p}`); await shot(page, `admin-${p}`);
  }
  await page.goto(`${BASE}/admin/hackathons/${liveId}/judging`);
  await page.getByRole("button", { name: /Auto-assign/ }).click();
  await page.waitForTimeout(1500);
  await shot(page, "admin-judging");
  for (const p of ["users", "audit", "announcements"]) { await page.goto(`${BASE}/admin/${p}`); await shot(page, `admin-${p}`); }
  const csv = await ctx.request.get(`${BASE}/api/hackathons/${liveId}/export?type=registrations`);
  check(csv.status() === 200 && (await csv.text()).startsWith("name,email"), "registrations CSV export");
  await page.goto(`${BASE}/admin/hackathons/new`); await shot(page, "admin-new");
  await ctx.close();
}

// 5. Judges score
for (const j of ["judge1@hacknexus.dev", "judge2@hacknexus.dev", "judge3@hacknexus.dev"]) {
  const { page, ctx } = await newUser();
  await login(page, j);
  if (j === "judge1@hacknexus.dev") await shot(page, "judge-dashboard");
  await page.goto(`${BASE}/dashboard`);
  const btn = page.getByRole("link", { name: "Score" }).first();
  if (await btn.count()) {
    await btn.click(); await page.waitForURL(/judge\/h\/[^/]+\/.+/);
    const groups = page.getByRole("radiogroup");
    await groups.first().waitFor(); // the page streams in after the address changes
    const n = await groups.count();
    for (let i = 0; i < n; i++) await groups.nth(i).getByRole("radio", { name: String(6 + ((i + j.length) % 4)) }).click();
    await page.fill("#comments", "Nice offline-first approach.");
    if (j === "judge1@hacknexus.dev") await shot(page, "judge-scoring");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: /Submit evaluation/ }).click();
    await page.waitForURL("**/judge/h/*", { timeout: 10000 }).catch(() => {});
    console.log("ok   scored as", j);
  } else console.log("info no assignment for", j);
  await ctx.close();
}

// 6. Volunteer check-in
{
  const { page, ctx } = await newUser();
  await login(page, "volunteer1@hacknexus.dev");
  await shot(page, "volunteer-dashboard");
  await page.goto(`${BASE}/volunteer/${liveId}`);
  await shot(page, "volunteer-desk");
  fs.writeFileSync(path.join(ART, "liveid"), liveId);
  await ctx.close();
}

// 7. Admin publishes results + certificates
{
  const { page, ctx } = await newUser();
  await login(page, "admin@hacknexus.dev");
  await page.goto(`${BASE}/admin/hackathons/${liveId}/judging`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /Publish results/ }).click();
  await page.waitForTimeout(2000);
  check(await page.getByText("Published").first().isVisible(), "results published");
  await page.goto(`${BASE}/admin/hackathons/${liveId}/certificates`);
  await page.getByRole("button", { name: /Issue certificates/ }).click();
  await page.waitForTimeout(2000);
  await shot(page, "admin-certificates-issued");
  const code = await page.locator("a[href^='/verify/']").first().textContent();
  await page.goto(`${BASE}/verify/${code}`); await shot(page, "verify");
  check(await page.getByText("Verified HackNexus certificate").isVisible(), "certificate verifies");
  check(!(await page.content()).includes("@hacknexus.dev"), "verify page hides email");
  await page.goto(`${BASE}/hackathons/nexus-hack-winter/results`); await shot(page, "live-results");
  await ctx.close();
}

// Mobile check
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/hackathons/nexus-hack-winter`); await shot(page, "mobile-detail");
  await page.goto(`${BASE}/login`); await page.fill("#email", "participant1@hacknexus.dev"); await page.fill("#password", "Password123"); await page.click("button[type=submit]"); await page.waitForURL("**/dashboard");
  await shot(page, "mobile-dashboard");
  await ctx.close();
}

await browser.close();
console.log("\nERRORS:", errors.length); for (const e of errors) console.log(e);
if (errors.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exit(1); });
