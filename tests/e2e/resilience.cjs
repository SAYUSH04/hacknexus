/* What happens when things go wrong on the day: the Wi-Fi drops at the door or
 * while judging, a tab closes before saving, two people do the same thing at
 * once, a judge submits a wrong score, teams forget to submit.
 * Needs a freshly seeded database. */
const path = require("path");
const { devices } = require("playwright");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const PHONE = { ...devices["Pixel 7"], defaultBrowserType: undefined };

(async () => {
  sql(`delete from "RateLimit"`);
  const H = sql(`select id from "Hackathon" where slug='nexus-hack-winter'`), SLUG = "nexus-hack-winter";
  sql(`update "Hackathon" set "startsAt"=now()-interval '5 hours', "submissionDeadline"=now()+interval '80 minutes', "endsAt"=now()+interval '5 hours', "minTeamSize"=1 where id='${H}'`);
  const browser = await launch();
  const errors = [];
  let offline = false;
  const login = async (who, device = PHONE) => {
    const ctx = await browser.newContext(device);
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !offline && !isExpectedConsoleError(m.text())) errors.push(`${who} ${page.url()} ${m.text()}`); });
    page.on("pageerror", (e) => { if (!offline) errors.push(`${who} ${page.url()} ${e.message}`); });
    page.on("dialog", (d) => d.accept());
    await page.goto(`${BASE}/login`);
    await page.fill("#email", `${who}@hacknexus.dev`); await page.fill("#password", "Password123");
    await page.click("button[type=submit]");
    await page.waitForURL("**/dashboard", { timeout: 15000 });
    const call = async (method, url, data) => { const r = await ctx.request.fetch(`${BASE}${url}`, { method, data }); return { status: r.status(), json: await r.json().catch(() => ({})) }; };
    return { ctx, page, call, go: (u) => page.goto(BASE + u) };
  };
  const shot = (s, name) => s.page.screenshot({ path: path.join(ART, "shots", `resilience-${name}.png`), fullPage: true });
  const until = async (query, want, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) if (sql(query) === want) return true; return false; };

  const [admin, v1, v2, judge, lead] = [await login("admin", { viewport: { width: 1360, height: 900 } }), await login("volunteer1"), await login("volunteer2"), await login("judge1"), await login("participant1")];
  for (const v of ["volunteer1", "volunteer2"]) sql(`insert into "EventStaff" (id,"hackathonId","userId",role) select 'res-${v}','${H}',id,'VOLUNTEER' from "User" where email='${v}@hacknexus.dev' on conflict do nothing`);
  sql(`insert into "EventStaff" (id,"hackathonId","userId",role) select 'res-judge','${H}',id,'JUDGE' from "User" where email='judge1@hacknexus.dev' on conflict do nothing`);
  const team = sql(`select "teamId" from "TeamMember" m join "User" u on u.id=m."userId" where u.email='participant1@hacknexus.dev' and m."hackathonId"='${H}'`);

  // ── 1. The door, without internet ────────────────────────────────────
  const [a, b] = sql(`select r."checkInCode"||'|'||u.name||'|'||r.id from "Registration" r join "User" u on u.id=r."userId" where r."hackathonId"='${H}' and r.status='APPROVED' order by u.name limit 2`).split("\n").map((l) => { const [code, name, id] = l.split("|"); return { code, name, id }; });
  sql(`delete from "Attendance" where "registrationId" in ('${a.id}','${b.id}')`);
  const inside = (p) => `select coalesce((select type::text from "Attendance" where "registrationId"='${p.id}' order by "createdAt" desc limit 1),'none')||(select count(*) from "Attendance" where "registrationId"='${p.id}')`;
  const list = await v1.call("GET", `/api/hackathons/${H}/desk/roster`);
  ok(list.status === 200 && list.json.people.length > 2 && !JSON.stringify(list.json).includes("@") && !JSON.stringify(list.json).includes(a.code), "the list kept on a volunteer's phone has no emails and no pass codes");
  ok((await lead.call("GET", `/api/hackathons/${H}/desk/roster`)).status === 403, "participants can't get that list");
  await v1.go(`/volunteer/${H}`);
  await v1.page.waitForFunction((k) => localStorage.getItem(k), `hnx-desk:${H}`);
  await v1.page.evaluate(() => { window.__same = true; });
  offline = true;
  await v1.ctx.setOffline(true);
  await v1.page.getByLabel("Check-in code", { exact: true }).fill(`hnx:${a.code}`);
  await v1.page.getByRole("button", { name: "Look up" }).click();
  await v1.page.locator("p.text-lg", { hasText: a.name }).waitFor();
  ok(true, "offline: a scanned pass still shows the person's name");
  await v1.page.getByRole("button", { name: "Check in", exact: true }).first().click();
  await v1.page.getByText("Inside", { exact: true }).waitFor();
  await v1.page.getByRole("button", { name: "Look up" }).click();
  await v1.page.getByText("Inside", { exact: true }).waitFor();
  ok(await v1.page.getByRole("button", { name: "Check in", exact: true }).first().isDisabled(), "offline: scanning the same pass twice doesn't check the person out");
  await shot(v1, "desk-offline");
  await v1.page.getByLabel("Find a participant").fill(b.name.slice(0, 6));
  await v1.page.locator("li", { hasText: b.name }).getByRole("button", { name: "Check in" }).click();
  await v1.page.locator("li", { hasText: b.name }).getByText("inside").waitFor();
  ok(true, "offline: search and check-in by name work");
  await v1.page.getByLabel("Check-in code", { exact: true }).fill("hnx:not-a-real-pass");
  await v1.page.getByRole("button", { name: "Look up" }).click();
  await v1.page.getByText(/isn't on the list saved at/).waitFor();
  ok(true, "offline: an unknown pass is stopped");
  await v1.page.waitForTimeout(23_000); // past the desk's 20-second refresh
  ok(await v1.page.evaluate(() => window.__same === true), "offline: the desk doesn't reload itself");
  // The other desk lets the first person in meanwhile.
  await admin.call("POST", `/api/hackathons/${H}/attendance`, { code: a.code, type: "CHECK_IN" });
  await v1.ctx.setOffline(false);
  ok((await until(inside(b), "CHECK_IN1")) && sql(inside(a)) === "CHECK_IN1", `back online: both are inside, each counted once (${sql(inside(a))}, ${sql(inside(b))})`);
  await v1.page.getByText(/offline scan/).first().waitFor({ state: "hidden", timeout: 10000 }).catch(() => {});
  ok((await v1.page.evaluate((k) => localStorage.getItem(k), `hnx-offline-scans:${H}`)) === "[]", "and nothing is left to sort out by hand");
  // Wi-Fi that is connected but has no internet: the phone still says it is online.
  await v1.ctx.route("**/api/**", (r) => r.abort());
  await v1.page.getByLabel("Check-in code", { exact: true }).fill(b.code);
  await v1.page.getByRole("button", { name: "Look up" }).click();
  await v1.page.locator("p.text-lg", { hasText: b.name }).waitFor();
  ok(true, "Wi-Fi without internet: names still show");
  await v1.ctx.unroute("**/api/**");
  offline = false;

  // ── 2. Help requests ─────────────────────────────────────────────────
  await lead.go("/dashboard");
  await lead.page.getByRole("button", { name: "Ask for help" }).first().click();
  await lead.page.fill("#title", "Projector cable needed"); await lead.page.fill("#location", "Table 9");
  await lead.page.getByRole("button", { name: "Send request" }).click();
  await lead.page.getByText("Help is on the way").waitFor();
  const help = sql(`select id from "HelpRequest" where title='Projector cable needed'`);
  ok(!!help, "a lead asks for help from the dashboard with a title and a table");
  const both = await Promise.all([v1, v2].map((v) => v.call("PATCH", `/api/help/${help}`, { claim: true })));
  ok(both.map((r) => r.status).sort().join() === "200,409", `two volunteers tap at once: one gets it, the other is told (${both.map((r) => r.json.error ?? "ok")})`);
  const [has, hasnt] = both[0].status === 200 ? [v1, v2] : [v2, v1];
  ok((await hasnt.call("PATCH", `/api/help/${help}`, { release: true })).status === 409 && (await lead.call("PATCH", `/api/help/${help}`, { release: true })).status === 403, "only whoever has it can hand it back");
  await has.go(`/volunteer/${H}`);
  await has.page.locator("li", { hasText: "Projector cable" }).getByRole("button", { name: "Hand back" }).click();
  await has.page.getByText("Handed back").waitFor();
  ok(sql(`select status||coalesce("assigneeId",'') from "HelpRequest" where id='${help}'`) === "OPEN" && (await hasnt.call("PATCH", `/api/help/${help}`, { claim: true })).status === 200, "handed back, then taken by someone else");
  const task = (await admin.call("POST", `/api/hackathons/${H}/tasks`, { title: "Carry the chairs" })).status < 300 && sql(`select id from "VolunteerTask" where title='Carry the chairs'`);
  const took = await Promise.all([v1, v2].map(async (v) => v.call("PATCH", `/api/tasks/${task}`, { status: "IN_PROGRESS" })));
  ok(took.filter((r) => r.status === 200).length === 1 && sql(`select "assigneeId" is not null from "VolunteerTask" where id='${task}'`) === "t", `a free task goes to one volunteer (${took.map((r) => r.status)})`);

  // ── 3. The organiser's list and reminders ────────────────────────────
  sql(`delete from "Submission" where "teamId"='${team}'`);
  sql(`update "HelpRequest" set status='OPEN', "assigneeId"=null, "createdAt"=now()-interval '9 minutes' where id='${help}'`);
  await admin.go(`/admin/hackathons/${H}`);
  const todo = admin.page.locator("section", { has: admin.page.getByRole("heading", { name: "What needs you now" }) });
  ok(await todo.getByText(/nobody has taken for 5 minutes/).isVisible() && await todo.getByText(/Projector cable needed \(Table 9\)/).isVisible(), "the organiser sees a help request nobody took");
  ok(await todo.getByText(/submitted$/).first().isVisible() && await todo.getByText(/Nothing yet: .*Byte Me/).isVisible(), "and which teams haven't submitted");
  await shot(admin, "organiser-list");
  await todo.getByRole("button", { name: "Remind them" }).click();
  await admin.page.getByText("Reminder sent").waitFor();
  const told = sql(`select title from "Notification" n join "User" u on u.id=n."userId" where u.email='participant1@hacknexus.dev' and title like 'Submit your project:%'`);
  ok(/^Submit your project: \d+ minutes left$/.test(told), `their lead is told how long is left (${told})`);
  ok((await admin.call("POST", `/api/hackathons/${H}/remind`)).status === 400, "not twice within five minutes");
  await admin.go(`/admin/hackathons/${H}/submissions`);
  ok(await admin.page.getByText("Byte Me: nothing yet").isVisible(), "the Submissions page names them too");
  await lead.go("/dashboard");
  ok(await lead.page.getByRole("heading", { name: "Start your submission" }).isVisible() && await lead.page.getByText(/1 h \d+ min left/).waitFor({ timeout: 5000 }).then(() => true, () => false), "a lead's dashboard says what to do next and how long is left");
  ok(await lead.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the dashboard fits a phone, also with two events");
  await shot(lead, "lead-dashboard");

  // ── 4. A project that isn't saved yet ────────────────────────────────
  const form = `/teams/${team}/submission`;
  await lead.go(form);
  await lead.page.fill("#title", "Bus Buddy"); await lead.page.fill("#description", "Finds the next bus.");
  await lead.page.getByText("Not saved yet. Kept on this device.").waitFor();
  await lead.go("/dashboard"); await lead.go(form);
  await lead.page.getByText(/is back in the form/).waitFor();
  ok((await lead.page.inputValue("#title")) + (await lead.page.inputValue("#description")) === "Bus BuddyFinds the next bus.", "leaving without saving doesn't lose the text");
  await shot(lead, "submission-restored");
  offline = true;
  await lead.ctx.setOffline(true);
  await lead.page.getByRole("button", { name: "Submit project" }).click();
  await lead.page.getByText(/No connection, so this isn't submitted yet/).waitFor();
  await lead.ctx.setOffline(false);
  offline = false;
  await lead.page.getByRole("button", { name: "Save draft" }).click();
  await lead.page.getByText("Draft saved").first().waitFor();
  ok(sql(`select title||status from "Submission" where "teamId"='${team}'`) === "Bus BuddyDRAFT", "submitting without internet says so, and saving works afterwards");
  ok((await lead.page.evaluate((t) => localStorage.getItem(`hnx-draft:submission:${t}`), team)) === null, "once saved, the copy on the device is gone");
  // A second device saves; the first one, still open, mustn't silently write over it.
  const project = { title: "Bus Buddy 2", description: "From another phone", technologies: [], screenshots: [], documents: [] };
  ok((await lead.call("PUT", `/api/teams/${team}/submission`, project)).status === 200, "a teammate saves from another device");
  ok((await lead.call("PUT", `/api/teams/${team}/submission`, { ...project, baseVersion: 1 })).status === 409, "saving over a newer version is stopped");
  lead.page.removeAllListeners("dialog");
  lead.page.once("dialog", (d) => d.dismiss());
  await lead.page.fill("#description", "My own words");
  await lead.page.getByRole("button", { name: "Save draft" }).click();
  await lead.page.getByText(/Reload the page to see your teammate's version/).waitFor();
  await lead.page.reload();
  await lead.page.getByText(/has saved a newer version since/).waitFor();
  ok((await lead.page.inputValue("#title")) === "Bus Buddy 2", "after a reload the teammate's version shows");
  await lead.page.getByRole("button", { name: "Use my text" }).click();
  ok((await lead.page.inputValue("#description")) === "My own words", "and their own text can be put back");
  lead.page.on("dialog", (d) => d.accept());
  await lead.page.getByRole("button", { name: "Submit project" }).click();
  await lead.page.getByText(/Project submitted/).first().waitFor();

  // ── 5. Judging, with the connection dropping ─────────────────────────
  sql(`update "Hackathon" set "submissionDeadline"=now()-interval '1 minute' where id='${H}'`);
  sql(`update "Team" set "extendedUntil"=null where "hackathonId"='${H}'`);
  await judge.go(`/judge/h/${SLUG}/${team}`);
  await judge.page.getByRole("button", { name: /Start evaluating/ }).click();
  const groups = judge.page.getByRole("radiogroup");
  await groups.first().waitFor();
  const S = sql(`select id from "Submission" where "teamId"='${team}'`);
  const marks = `select count(*) from "Score" s join "Evaluation" e on e.id=s."evaluationId" where e."submissionId"='${S}'`;
  await groups.nth(0).getByRole("radio", { name: "8", exact: true }).click();
  await judge.page.getByText("Draft saved. Not submitted yet.").waitFor();
  ok(sql(marks) === "1", "a judge's marks save by themselves");
  offline = true;
  await judge.ctx.setOffline(true);
  await groups.nth(1).getByRole("radio", { name: "7", exact: true }).click();
  await judge.page.fill("#comments", "Typed on the train");
  await judge.page.getByText(/Kept on this device/).waitFor();
  await shot(judge, "judge-offline");
  await judge.page.goto("about:blank").catch(() => {});
  await judge.ctx.setOffline(false);
  await judge.go(`/judge/h/${SLUG}/${team}`);
  offline = false;
  ok((await until(marks, "2")) && (await judge.page.inputValue("#comments")) === "Typed on the train", "marks made offline come back after the page was closed, and are saved");
  const n = await groups.count();
  for (let i = 2; i < n; i++) await groups.nth(i).getByRole("radio", { name: "6", exact: true }).click();
  await judge.page.getByRole("button", { name: "Submit evaluation" }).click();
  await judge.page.waitForURL(`**/judge/h/${SLUG}`);
  await judge.page.waitForTimeout(1500);
  ok(sql(`select status from "Evaluation" where "submissionId"='${S}'`) === "SUBMITTED", "a late auto-save doesn't undo submitting");

  // ── 6. A wrong score ─────────────────────────────────────────────────
  const asg = sql(`select "assignmentId" from "Evaluation" where "submissionId"='${S}'`);
  ok((await judge.call("POST", `/api/hackathons/${H}/judging/reopen`, { assignmentId: asg })).status === 403, "a judge can't reopen scores alone");
  await admin.go(`/admin/hackathons/${H}/judging`);
  await admin.page.getByRole("button", { name: /^Let .* change the scores for Byte Me$/ }).first().click();
  await admin.page.getByText(/can change their scores now/).waitFor();
  await admin.go(`/admin/hackathons/${H}`);
  ok(await admin.page.getByText(/scorecards? started but not submitted/).isVisible(), "the organiser reopens it, and the list says it still has to come back");
  await judge.go(`/judge/h/${SLUG}`);
  await judge.page.getByRole("link", { name: /Finish Byte Me/ }).click();
  await groups.first().waitFor();
  ok(await groups.nth(0).getByRole("radio", { name: "8", exact: true }).getAttribute("aria-checked") === "true", "the judge finds the old marks filled in");
  await groups.nth(0).getByRole("radio", { name: "3", exact: true }).click();
  await judge.page.getByRole("button", { name: "Submit evaluation" }).click();
  await judge.page.waitForURL(`**/judge/h/${SLUG}`);
  ok(sql(`select e.status::text||(select value::int from "Score" s join "JudgingCriterion" c on c.id=s."criterionId" where s."evaluationId"=e.id order by c."order" limit 1) from "Evaluation" e where "submissionId"='${S}'`) === "SUBMITTED3", "and submits the corrected score");
  sql(`update "Hackathon" set "resultsPublishedAt"=now() where id='${H}'`);
  ok((await admin.call("POST", `/api/hackathons/${H}/judging/reopen`, { assignmentId: asg })).status === 400, "once results are published, scores stay closed");

  // ── 7. Signing out ───────────────────────────────────────────────────
  await v1.go("/dashboard");
  await v1.page.evaluate(() => localStorage.setItem("hnx-draft:score:x", "{}"));
  await v1.page.getByLabel("Account menu").click();
  await v1.page.getByRole("menuitem", { name: "Sign out" }).click();
  await v1.page.waitForURL("**/login");
  ok((await v1.page.evaluate(() => Object.keys(localStorage).filter((k) => /^hnx-(desk|draft):/.test(k)).length)) === 0, "signing out removes the list and drafts from the phone");

  ok(errors.length === 0, `no page errors ${[...new Set(errors)].join(" | ")}`);
  await browser.close();
  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
