/* Sign-up questions, team join links, extra time, judges' feedback, winners-only
 * results, live notifications and the hidden extras. Needs a freshly seeded database. */
(async () => {
const path = require("path");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");
const browser = await launch();
const errors = [];
let fails = 0, step = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
async function person(email, password = "Password123") {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 950 } });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${page.url()} ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
  if (email) {
    await page.goto(`${BASE}/login`);
    await page.fill("#email", email); await page.fill("#password", password);
    await page.click("button[type=submit]");
    await page.waitForURL("**/dashboard", { timeout: 15000 });
  }
  const api = async (method, url, data) => {
    const r = await ctx.request.fetch(`${BASE}${url}`, { method, ...(data !== undefined ? { data } : {}) });
    return { status: r.status(), json: await r.json().catch(() => null) };
  };
  return { ctx, page, api };
}
/** Pages stream in: for a moment after loading, the text is there but hidden, or there twice. Wait for it to show. */
const seen = (locator) => locator.filter({ visible: true }).first().waitFor({ timeout: 10_000 }).then(() => true, () => false);
const shot = async (page, name) => { await page.waitForLoadState("load"); await page.waitForTimeout(400); await page.screenshot({ path: path.join(ART, "shots", `signup-${String(++step).padStart(2, "0")}-${name}.png`), fullPage: true }); };
const demo = (n) => `${n}@hacknexus.dev`;
const eventId = (slug) => sql(`select id from "Hackathon" where slug='${slug}'`);
const GREEN = eventId("greenstack-2027"), LIVE = eventId("nexus-hack-winter");
const admin = await person(demo("admin"));

// ── Sign-up form ──
const { page: a } = admin;
await a.goto(`${BASE}/admin/hackathons/${GREEN}/edit`);
await a.getByLabel("A phone number is required").check();
await a.getByRole("button", { name: "Add a question" }).click();
await a.getByLabel("Question 1").fill("T-shirt size, unisex?");
await a.getByLabel("Answer type").selectOption("choice");
await a.getByLabel("Choices").fill("S, M, L");
await a.getByLabel("Must be answered").check();
await shot(a, "edit-event");
await a.getByRole("button", { name: "Save changes" }).click();
await a.waitForURL(`**/admin/hackathons/${GREEN}`);
const [question] = JSON.parse(sql(`select "registrationQuestions" from "Hackathon" where id='${GREEN}'`));
ok(question?.type === "choice" && question.options.join() === "S,M,L" && question.required, "admin adds a sign-up question");

const lead = await person();
await lead.page.goto(`${BASE}/register?callbackUrl=${encodeURIComponent("/hackathons/greenstack-2027")}`);
await shot(lead.page, "create-account");
await lead.page.fill("#name", "Lina Lead"); await lead.page.fill("#email", "lina@example.com"); await lead.page.fill("#password", "tidal-Lantern-47");
await lead.page.click("button[type=submit]");
await lead.page.waitForURL("**/hackathons/greenstack-2027");
ok(true, "a new account goes back to the page it came from");
let r = await lead.api("POST", `/api/hackathons/${GREEN}/register`, { answers: { [question.id]: "M" } });
ok(r.status === 400 && /phone/.test(r.json.error), "phone number is required when the event says so");
r = await lead.api("POST", `/api/hackathons/${GREEN}/register`, { phone: "12345abc", answers: {} });
ok(r.status === 400, "a phone number must look like one");
r = await lead.api("POST", `/api/hackathons/${GREEN}/register`, { phone: "+91 98765 43210", answers: {} });
ok(r.status === 400 && /T-shirt/.test(r.json.error), "a required question must be answered");
r = await lead.api("POST", `/api/hackathons/${GREEN}/register`, { phone: "+91 98765 43210", answers: { [question.id]: "XXL" } });
ok(r.status === 400, "only listed choices are accepted");
await lead.page.getByRole("button", { name: "Register now" }).click();
await lead.page.fill("#phone", "+91 98765 43210");
await lead.page.getByLabel("T-shirt size").selectOption("M");
await lead.page.getByText("Register as a team").click();
await lead.page.fill("#teamName", "Link Lions");
await shot(lead.page, "register");
await lead.page.getByRole("button", { name: "Confirm registration" }).click();
await lead.page.getByText("Open your event space").waitFor();
ok(sql(`select phone from "Registration" r join "User" u on u.id=r."userId" where u.email='lina@example.com'`) === "+91 98765 43210", "registration stores the phone number");
await a.goto(`${BASE}/admin/hackathons/${GREEN}/registrations?q=lina`);
await a.getByText("Answers").filter({ visible: true }).first().click();
ok(await seen(a.getByText("+91 98765 43210")) && await seen(a.locator("dd", { hasText: "M" })), "organisers see the phone number and answers");
await shot(a, "admin-registrations");
const csv = await (await admin.ctx.request.get(`${BASE}/api/hackathons/${GREEN}/export?type=registrations`)).text();
ok(csv.split("\n")[0].includes('"Q: T-shirt size, unisex?"') && csv.includes("98765 43210"), "CSV has the phone number and a column per question");

// ── Join link ──
const TEAM = sql(`select id from "Team" where name='Link Lions'`);
await lead.page.goto(`${BASE}/teams/${TEAM}`);
await lead.page.getByRole("button", { name: "Create join link" }).click();
const link = await lead.page.getByLabel("Team join link").inputValue();
ok(/\/join\/[A-Z0-9]{16}$/.test(link), "leader makes a join link");
await shot(lead.page, "join-link");
const code = link.split("/").pop();
const p9 = await person(demo("participant9"));
r = await p9.api("POST", `/api/teams/${TEAM}/join-link`); ok(r.status === 403, "only the leader can make a link");
ok(!JSON.stringify((await p9.api("GET", `/api/hackathons`)).json).includes(code), "the public event list doesn't carry the code");

const mate = await person();
await mate.page.goto(`${BASE}/join/${code}`);
await shot(mate.page, "join-signed-out");
await mate.page.getByRole("link", { name: "Create an account to join" }).click();
await mate.page.waitForURL("**/register**");
await mate.page.fill("#name", "Milo Mate"); await mate.page.fill("#email", "milo@example.com"); await mate.page.fill("#password", "tidal-Lantern-48");
await mate.page.click("button[type=submit]");
await mate.page.waitForURL(`**/join/${code}`);
r = await mate.api("POST", "/api/teams/join", { code }); ok(r.status === 400, "joining asks for the same sign-up answers");
ok(sql(`select count(*) from "Registration" r join "User" u on u.id=r."userId" where u.email='milo@example.com'`) === "0", "a refused join leaves no registration behind");
await mate.page.fill("#phone", "9876501234");
await mate.page.getByLabel("T-shirt size").selectOption("L");
await shot(mate.page, "join-new-person");
await mate.page.getByRole("button", { name: /Register and join/ }).click();
await mate.page.waitForURL(`**/teams/${TEAM}`);
ok(await seen(mate.page.getByText("Milo Mate").first()), "a new person registers and joins in one step");
await mate.page.reload();
ok(await mate.page.getByLabel("Team join link").count() === 0 && !(await mate.page.content()).includes(code), "members who aren't the leader don't get the link");
r = await mate.api("POST", "/api/teams/join", { code }); ok(r.status === 409, "can't join twice");
r = await (await person(demo("judge1"))).api("POST", "/api/teams/join", { code }); ok(r.status === 403, "staff accounts can't join a team");

sql(`update "Hackathon" set "maxTeamSize"=2 where id='${GREEN}'`);
r = await p9.api("POST", "/api/teams/join", { code }); ok(r.status === 400 && /full/.test(r.json.error), "a full team can't be joined");
sql(`update "Hackathon" set "maxTeamSize"=4, "maxParticipants"=1 where id='${GREEN}'`);
const late = await person();
r = await late.api("POST", "/api/auth/register", { name: "Late Comer", email: "late@example.com", password: "tidal-Lantern-49" });
const late2 = await person("late@example.com", "tidal-Lantern-49");
r = await late2.api("POST", "/api/teams/join", { code, phone: "9876501234", answers: { [question.id]: "S" } });
ok(r.status === 400 && /waitlist/.test(r.json.error) && sql(`select count(*) from "Registration" r join "User" u on u.id=r."userId" where u.email='late@example.com'`) === "0", "a full event can't be entered through a link");
sql(`update "Hackathon" set "maxParticipants"=null where id='${GREEN}'`);
const race = await Promise.all([p9, late2].map((x) => x.api("POST", "/api/teams/join", { code, phone: "9876501234", answers: { [question.id]: "S" } })));
ok(race.every((x) => x.status === 201) && sql(`select count(*) from "TeamMember" where "teamId"='${TEAM}'`) === "4", `two people joining at once both get in ${JSON.stringify(race.map((x) => x.json))}`);
const mateId = sql(`select id from "User" where email='milo@example.com'`);
await lead.api("DELETE", `/api/teams/${TEAM}/members/${mateId}`);
r = await mate.api("POST", "/api/teams/join", { code }); ok(r.status === 404, "removing someone turns the link off");
await mate.page.goto(`${BASE}/join/${code}`); ok(await seen(mate.page.getByText("This join link doesn't work")), "a dead link says so");

// ── Extra time ──
const BYTE = sql(`select id from "Team" where name='Byte Me'`);
const keep = sql(`select "submissionDeadline", "endsAt" from "Hackathon" where id='${LIVE}'`).split("|");
sql(`update "Hackathon" set "submissionDeadline"=now() at time zone 'utc' - interval '10 minutes' where id='${LIVE}'`);
const p1 = await person(demo("participant1"));
const project = { title: "ClinicQ", description: "Queueing for rural clinics, offline first and easy to use.", technologies: [], screenshots: [], documents: [], submit: true };
r = await p1.api("PUT", `/api/teams/${BYTE}/submission`, project); ok(r.status === 400 && /deadline/.test(r.json.error), "no submitting after the deadline");
r = await p1.api("PUT", `/api/admin/teams/${BYTE}/extra-time`, { until: new Date(Date.now() + 9e5).toISOString() }); ok(r.status === 403, "a team can't give itself extra time");
r = await admin.api("PUT", `/api/admin/teams/${BYTE}/extra-time`, { until: new Date(Date.now() - 6e4).toISOString() }); ok(r.status === 400, "extra time must be in the future");
r = await admin.api("PUT", `/api/admin/teams/${BYTE}/extra-time`, { until: new Date(Date.now() + 30 * 864e5).toISOString() }); ok(r.status === 400, "extra time is capped");
await a.goto(`${BASE}/admin/hackathons/${LIVE}/teams`);
await a.getByRole("button", { name: "Extra time for Byte Me" }).click();
await a.getByRole("button", { name: "+30 min" }).click();
await shot(a, "extra-time");
await a.getByRole("button", { name: "Save", exact: true }).click();
await a.getByText("The team has been told").waitFor();
await p1.page.goto(`${BASE}/teams/${BYTE}/submission`);
ok(await seen(p1.page.getByText("extra time for your team")), "the team sees its own deadline");
r = await p1.api("PUT", `/api/teams/${BYTE}/submission`, project); ok(r.status === 200, "the team can submit in its extra time");
const other = sql(`select t.id||'|'||u.email from "Team" t join "User" u on u.id=t."leaderId" where t."hackathonId"='${LIVE}' and t.id<>'${BYTE}' limit 1`).split("|");
r = await (await person(other[1])).api("PUT", `/api/teams/${other[0]}/submission`, project); ok(r.status === 400, "other teams stay closed");
sql(`delete from "Submission" where "teamId"='${BYTE}'`);
const cron = () => fetch(`${BASE}/api/cron/reminders`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
if (process.env.CRON_SECRET) {
  await cron(); await cron();
  ok(sql(`select count(*) from "Notification" n join "User" u on u.id=n."userId" where u.email='${demo("participant1")}' and n.title like '1 hour left%'`) === "1", "a team with extra time is reminded once, for its own deadline");
}
await p1.api("PUT", `/api/teams/${BYTE}/submission`, project);
r = await admin.api("PUT", `/api/admin/teams/${BYTE}/extra-time`, { until: null }); ok(r.status === 200, "extra time can be taken back");
r = await p1.api("PUT", `/api/teams/${BYTE}/submission`, project); ok(r.status === 400, "and then the team is closed again");
sql(`update "Hackathon" set "submissionDeadline"='${keep[0]}' where id='${LIVE}'`);

// ── Judging in one place, feedback, winners-only results ──
const judge = await person(demo("judge1"));
const sub = sql(`select id from "Submission" where "teamId"='${BYTE}'`);
r = await judge.api("POST", `/api/hackathons/${LIVE}/judging/claim`, { submissionId: sub });
const asg = sql(`select a.id from "JudgeAssignment" a join "User" u on u.id=a."judgeId" where a."submissionId"='${sub}' and u.email='${demo("judge1")}'`);
await judge.page.goto(`${BASE}/judge/${asg}`);
ok(await judge.page.waitForURL(`**/judge/h/nexus-hack-winter/${BYTE}`).then(() => true, () => false), "an old scorecard address opens the hackathon ID page");
ok(await seen(judge.page.getByText("Only organisers can see this")), "judges are told when comments stay private");
sql(`update "Hackathon" set "shareFeedback"=true, "resultsWinnersOnly"=true where id='${LIVE}'`);
await judge.page.reload();
ok(await seen(judge.page.getByText("without your name")), "judges are told when the team can read their comments");
await shot(judge.page, "judge-scoring");
const crit = sql(`select id from "JudgingCriterion" where "hackathonId"='${LIVE}'`).split("\n");
r = await judge.api("PUT", `/api/evaluations/${asg}`, { scores: Object.fromEntries(crit.map((c) => [c, 7])), comments: "Lovely offline-first idea. Cut the scope next time.", submit: true });
ok(r.status === 200, "judge submits scores with a comment");
await p1.page.goto(`${BASE}/teams/${BYTE}`);
ok(!(await p1.page.content()).includes("Lovely offline-first"), "the team can't read comments before results are out");
sql(`insert into "Submission" (id, "hackathonId", "teamId", title, description, "updatedAt") select 'signup-loser', '${LIVE}', id, 'Unplaced Project', 'd', now() from "Team" where name='Null Pointers' and "hackathonId"='${LIVE}'`);
sql(`update "Submission" set status='SUBMITTED', "submittedAt"=now() where "hackathonId"='${LIVE}'`);
r = await admin.api("POST", `/api/hackathons/${LIVE}/results`, { publish: true, finalistCount: 1, awards: [{ submissionId: sub, award: "Winner" }] });
ok(r.status < 300, `results published (${r.status})`);
await p1.page.reload();
ok(await seen(p1.page.getByText("Lovely offline-first")) && !(await p1.page.content()).includes("Priya"), "then the team reads the comment, without the judge's name");
await shot(p1.page, "team-feedback");
const anon = await person();
await anon.page.goto(`${BASE}/hackathons/nexus-hack-winter/results`);
const html = await anon.page.content();
const losers = sql(`select s.title from "ResultEntry" e join "Submission" s on s.id=e."submissionId" where e."hackathonId"='${LIVE}' and e.award is null and not e."isFinalist"`).split("\n").filter(Boolean);
ok(html.includes("ClinicQ") && losers.length > 0 && losers.every((t) => !html.includes(t)) && !/70\.0/.test(html), `winners-only results leave out ${losers.length} other project(s) and all scores`);
await shot(anon.page, "winners-only");
await anon.page.goto(`${BASE}/hackathons/monsoon-build-2026/results`);
ok(await seen(anon.page.getByText("Scores are weighted averages")), "events that show every score still do");

// ── Live notifications ──
const [w1, w2] = [p1, p9];
await w1.page.goto(`${BASE}/dashboard`); await w2.page.goto(`${BASE}/dashboard`);
await w1.page.waitForTimeout(1500);
await admin.api("POST", "/api/announcements", { title: "Lunch is ready", body: "Hall B", audience: "PARTICIPANTS", pinned: false, notify: true });
const popped = await Promise.all([w1, w2].map((x) => x.page.locator("[data-sonner-toast]", { hasText: "Lunch is ready" }).waitFor({ timeout: 9000 }).then(() => true, () => false)));
ok(popped.every(Boolean), "an announcement pops up for everyone within seconds");
await w1.page.waitForTimeout(6000);
ok(await w1.page.locator("[data-sonner-toast]", { hasText: "Lunch is ready" }).count() <= 1, "and only once");

// ── Hidden extras and the plain pages ──
await a.goto(`${BASE}/admin/hackathons/${LIVE}`);
ok(await a.getByRole("link", { name: "Similarity" }).count() === 0, "similarity tab is hidden");
await a.goto(`${BASE}/admin/sponsors`); ok(await a.getByText("Representatives").count() === 0 && await a.getByText("Lumen Cloud").count() > 0, "sponsor logins are hidden, sponsors stay");
await judge.page.goto(`${BASE}/judge`); ok(await judge.page.getByText("Assigned to you", { exact: true }).count() === 0, "judging has one way in");
await anon.page.goto(`${BASE}/hackathons/nexus-hack-winter`); ok(await anon.page.getByText("Lumen Cloud").count() > 0, "sponsor logos still show");
for (const [url, h1] of [["/privacy", "Privacy"], ["/terms", "Terms"], ["/code-of-conduct", "Code of conduct"]]) {
  await anon.page.goto(BASE + url); ok(await anon.page.locator("h1").innerText() === h1, `${url} opens`);
}
await shot(anon.page, "code-of-conduct");
await anon.page.setViewportSize({ width: 390, height: 844 });
for (const url of ["/privacy", "/hackathons/nexus-hack-winter/results"]) {
  await anon.page.goto(BASE + url); ok(await anon.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${url} fits a phone`);
}

ok(errors.length === 0, `no browser errors ${errors.slice(0, 5).join(" | ")}`);
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
await browser.close();
process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
