/* Problem statements: saved as drafts only organisers can see, released to
 * everyone with Publish (alert, event page, submission form), and shown in
 * full on the projector. Needs a freshly seeded database. */
(async () => {
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");
const browser = await launch();
const errors = [];
let fails = 0;
const ok = (c, m) => { if (c) console.log("ok  ", m); else { fails++; console.log("FAIL", m); } };
async function open(viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 500) errors.push(`[5xx] ${r.url()} ${r.status()}`); });
  page.on("dialog", (d) => d.accept());
  return { ctx, page };
}
async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email); await page.fill("#password", "Password123");
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard", { timeout: 15000 });
}
const shot = (page, name) => page.screenshot({ path: `${ART}/shots/problems-${name}.png` });

const SLUG = "nexus-hack-winter";
const LIVE = sql(`select id from "Hackathon" where slug='${SLUG}'`);
const SECRET = "ZEBRAFISH";
const LONG = Array.from({ length: 34 }, (_, i) => `Point ${i + 1}: students lose time every day because notices are spread over many groups, and nobody knows which is current.`).join("\n");
sql(`delete from "ProblemStatement" where "hackathonId"='${LIVE}'`);

const { ctx: actx, page: admin } = await open();
await login(admin, "admin@hacknexus.dev");
const { ctx: pctx, page: lead } = await open({ width: 390, height: 844 });
await login(lead, "participant1@hacknexus.dev");
const teamId = sql(`select m."teamId" from "TeamMember" m join "User" u on u.id=m."userId" where u.email='participant1@hacknexus.dev' and m."hackathonId"='${LIVE}'`);
const api = `${BASE}/api/hackathons/${LIVE}/problems`;

// ── 1. Drafts, made and changed in the page ──────────────────────────
await admin.goto(`${BASE}/admin/hackathons/${LIVE}/setup`);
const editor = admin.locator("form").filter({ has: admin.getByRole("button", { name: "Save draft" }) });
await editor.getByLabel("Problem title").fill(`${SECRET} campus notices`);
await editor.getByLabel("Problem description").fill(`${SECRET} first wording of the problem.`);
await editor.getByRole("button", { name: "Save draft" }).click();
const drafts = admin.getByRole("region", { name: "Drafts" });
await drafts.getByText(`${SECRET} campus notices`).waitFor();
ok(true, "a saved problem statement appears under Drafts");
await drafts.getByRole("button", { name: "Edit" }).click();
await drafts.getByLabel("Problem description").fill(`${SECRET} final wording.\n\n${LONG}`.slice(0, 3900));
await drafts.getByRole("button", { name: "Save changes" }).click();
await drafts.getByText(`${SECRET} final wording.`).waitFor();
ok(true, "a draft can be changed");
await shot(admin, "drafts");

// ── 2. Nobody else sees the draft ────────────────────────────────────
const { ctx: anon } = await open();
const key = await (async () => {
  await admin.goto(`${BASE}/admin/hackathons/${LIVE}/screen`);
  return sql(`select "displayKey" from "Hackathon" where id='${LIVE}'`);
})();
const { ctx: jctx, page: judge } = await open();
await login(judge, "judge1@hacknexus.dev");
const looks = [
  ["the public event page", anon, `/hackathons/${SLUG}`],
  ["the event page of a signed-in lead", pctx, `/hackathons/${SLUG}`],
  ["a lead's event space", pctx, `/my/events/${SLUG}`],
  ["the submission form", pctx, `/teams/${teamId}/submission`],
  ["a judge's event page", jctx, `/judge/h/${SLUG}`],
  ["the projector", anon, `/api/screen/${SLUG}?k=${key}`],
];
for (const [name, ctx, path] of looks) {
  const r = await ctx.request.get(BASE + path);
  ok(r.status() === 200 && !(await r.text()).includes(SECRET), `the draft isn't in ${name}`);
}
for (const [who, ctx] of [["a participant", pctx], ["a judge", jctx]]) {
  const r = await ctx.request.get(`${BASE}/admin/hackathons/${LIVE}/setup`, { headers: { RSC: "1" } });
  ok(!(await r.text()).includes(SECRET), `${who} can't read drafts from the admin page's data`);
}
const draftId = sql(`select split_part(key, ':', 3) from "AppSetting" where key like 'problem-draft:${LIVE}:%'`);
const refused = await Promise.all([
  pctx.request.post(api, { data: { title: "Sneaky", description: "Not an organiser at all" } }),
  pctx.request.put(`${api}/drafts/${draftId}`, { data: { title: "Sneaky", description: "Not an organiser at all" } }),
  pctx.request.delete(`${api}/drafts/${draftId}`),
  pctx.request.post(`${api}/publish`, { data: { ids: [draftId] } }),
]);
ok(refused.every((r) => r.status() === 403), "participants can't add, change, delete or publish drafts");
const early = await actx.request.put(`${BASE}/api/hackathons/${LIVE}/screen`, { data: { action: "show-problems", problemId: null } });
ok(early.status() === 400, "the projector can't be switched to a draft");

// ── 3. Publish reaches everyone ──────────────────────────────────────
const { page: screen } = await open({ width: 1920, height: 1080 });
await screen.goto(`${BASE}/screen/${SLUG}?k=${key}`);
await lead.goto(`${BASE}/dashboard`);
await admin.goto(`${BASE}/admin/hackathons/${LIVE}/setup`);
await drafts.getByRole("button", { name: "Publish", exact: true }).click();
await admin.getByRole("region", { name: "Published" }).getByText(`${SECRET} campus notices`).waitFor();
ok(await drafts.count() === 0, "publishing moves it from Drafts to Published");

const alert = lead.getByRole("alertdialog");
await alert.waitFor({ timeout: 15000 });
ok(await alert.getByText("The problem statement is out").isVisible(), "a lead's open tab gets a full-screen alert");
await shot(lead, "phone-alert");
await alert.getByRole("button", { name: "Open event" }).click();
await lead.waitForURL(`**/hackathons/${SLUG}#problem-statements`);
await lead.locator("#problem-statements").getByText(`${SECRET} campus notices`).waitFor();
ok(true, "the alert opens the full problem statement");
await lead.goto(`${BASE}/my/events/${SLUG}`);
ok(await lead.getByText(`${SECRET} campus notices`).first().isVisible(), "it's in the lead's event space");
await lead.goto(`${BASE}/teams/${teamId}/submission`);
ok((await lead.locator("#problemStatementId").innerText()).includes(SECRET), "teams can pick it in their submission");
const people = Number(sql(`select count(distinct "userId") from "Registration" where "hackathonId"='${LIVE}' and status in ('APPROVED','PENDING')`));
const told = Number(sql(`select count(distinct r."userId") from "Registration" r join "Notification" n on n."userId"=r."userId" and n.title like '%The problem statement is out' where r."hackathonId"='${LIVE}' and r.status in ('APPROVED','PENDING')`));
ok(people > 1 && told === people, `every participant has the alert in their account (${told} of ${people})`);

// ── 4. The projector shows the full text ─────────────────────────────
const text = screen.getByTestId("problem-text");
await text.waitFor({ timeout: 10000 });
ok((await text.innerText()).includes("Point 30"), "the projector has the whole text, not a shortened one");
ok(await screen.getByText("URGENT ANNOUNCEMENT").count() === 0, "the alert doesn't cover it");
const pages = Number((await screen.getByText(/Page 1 of \d+/).innerText()).match(/of (\d+)/)[1]);
ok(pages > 1 && parseFloat(await text.evaluate((e) => getComputedStyle(e).fontSize)) >= 34, `long text is split into ${pages} pages and stays readable`);
await shot(screen, "projector-long-1");
await screen.keyboard.press("ArrowRight");
await screen.getByText(`Page 2 of ${pages}`).waitFor();
await shot(screen, "projector-long-2");
// Every line must be fully inside the box on some page.
const cut = await text.evaluate((e, n) => {
  const box = e.parentElement.getBoundingClientRect();
  const range = document.createRange(); range.selectNodeContents(e);
  return [...range.getClientRects()].filter((r) => r.bottom > box.bottom + 2 || r.right - box.left > (box.width + 64) * n).length;
}, pages);
ok(cut === 0, "no line is cut off");

// Another urgent notice still takes over.
await actx.request.post(`${BASE}/api/announcements`, { data: { hackathonId: LIVE, title: "Move your cars", body: "The gate is blocked.", urgent: true } });
await screen.getByText("URGENT ANNOUNCEMENT").waitFor({ timeout: 8000 });
ok(true, "a later urgent announcement still takes over the projector");
sql(`delete from "Announcement" where title='Move your cars'`);

// ── 5. Double clicks, several at once, and leaving the projector alone ─
const again = await actx.request.post(`${api}/publish`, { data: { ids: [draftId] } });
ok(again.status() === 409, "a published draft can't be published again");
const make = async (title) => (await (await actx.request.post(api, { data: { title, description: `${title} in a few words, short enough for one page.` } })).json()).draft.id;
const two = [await make("Second problem"), await make("Third problem")];
await actx.request.put(`${BASE}/api/hackathons/${LIVE}/screen`, { data: { action: "set-mode", mode: "auto" } });
const race = await Promise.all([1, 2].map(() => actx.request.post(`${api}/publish`, { data: { ids: two, showOnScreen: false } })));
ok(race.map((r) => r.status()).sort().join() === "200,409", "two clicks at the same moment publish once");
ok(sql(`select string_agg(title, '|' order by "order") from "ProblemStatement" where "hackathonId"='${LIVE}'`) === `${SECRET} campus notices|Second problem|Third problem`, "several drafts publish in the order they were written");
let state = await (await anon.request.get(`${BASE}/api/screen/${SLUG}?k=${key}`)).json();
ok(state.mode === "auto" && !state.urgent, "with the box unticked, the projector stays as it was");

await admin.goto(`${BASE}/admin/hackathons/${LIVE}/screen`);
await admin.getByRole("button", { name: /PS-02/ }).click();
await screen.getByRole("heading", { name: "Second problem" }).waitFor({ timeout: 10000 });
ok(true, "the Projector tab puts one statement up");
await shot(screen, "projector-short");
await shot(admin, "projector-tab");
await admin.getByRole("button", { name: /^Problem statement/ }).click();
await screen.getByText("Problem 1 of 3").waitFor({ timeout: 10000 });
ok(true, "or all of them in turn");

sql(`delete from "ProblemStatement" where "hackathonId"='${LIVE}'`);
state = await (await anon.request.get(`${BASE}/api/screen/${SLUG}?k=${key}`)).json();
ok(state.mode === "auto", "deleting what's on screen goes back to the countdown");

ok(errors.length === 0, `no browser or server errors${errors.length ? `:\n${errors.join("\n")}` : ""}`);
await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
