/* A small event run with 10 one-login teams and 8 volunteers split by duty:
 * creating the logins, what a team lead can do, who hears about help requests,
 * and what each duty's desk shows. Needs a freshly seeded database. */
const path = require("path");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const NEW_PASSWORD = "Crew-pass-2026";

(async () => {
  sql(`delete from "RateLimit"`);
  const H = sql(`select id from "Hackathon" where slug='nexus-hack-winter'`);
  sql(`update "Hackathon" set "maxParticipants"=null, "minTeamSize"=2, "maxTeamSize"=4 where id='${H}'`);
  const browser = await launch();
  const errors = [];
  const watch = (page) => {
    page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`${page.url()} ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
  };
  const login = async (email, password = "Password123", viewport = { width: 1280, height: 900 }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    watch(page);
    await page.goto(`${BASE}/login`);
    await page.fill("#email", email); await page.fill("#password", password);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/(dashboard|set-password)/, { timeout: 15000 });
    return { ctx, page };
  };
  /** First sign-in with a slip: choose a password, then carry on. */
  const firstLogin = async (slip, viewport) => {
    const s = await login(slip.email, slip.password, viewport);
    await s.page.waitForURL("**/set-password", { timeout: 15000 });
    if (/^Team \d+ lead$/.test(slip.name)) await s.page.fill("#name", `Lead of ${slip.note}`);
    await s.page.fill("#currentPassword", slip.password); await s.page.fill("#newPassword", NEW_PASSWORD); await s.page.fill("#confirm", NEW_PASSWORD);
    await s.page.getByRole("button", { name: "Save and continue" }).click();
    await s.page.waitForURL("**/dashboard", { timeout: 15000 });
    return s;
  };
  const call = async (s, method, url, data) => { const r = await s.ctx.request.fetch(`${BASE}${url}`, { method, data }); return { status: r.status(), json: await r.json().catch(() => ({})) }; };
  const slipsIn = (page) => page.getByRole("dialog").locator("tbody tr").evaluateAll((rows) => rows.map((r) => {
    const [who, email, password] = [...r.children].map((c) => c);
    return { name: who.firstChild.textContent, note: who.querySelector("span")?.textContent, email: email.textContent, password: password.textContent };
  }));
  const shot = (page, name) => page.screenshot({ path: path.join(ART, "shots", `crew-${name}.png`), fullPage: true });

  // ── 1. The organiser makes 10 team logins and 8 volunteer logins ─────
  const admin = await login("admin@hacknexus.dev");
  const before = Number(sql(`select count(*) from "Team" where "hackathonId"='${H}'`));
  await admin.page.goto(`${BASE}/admin/hackathons/${H}/teams`);
  await admin.page.getByRole("button", { name: "Create team logins" }).click();
  await admin.page.fill("#tl-list", "Quiet Storm, Priya Raman\nZero Day Club, Arjun Mehta, arjun.crew@college.test");
  await shot(admin.page, "01-team-logins");
  await admin.page.getByRole("button", { name: "Create 10 team logins" }).click();
  await admin.page.getByText("Print login slips").waitFor();
  const teams = await slipsIn(admin.page);
  await shot(admin.page, "02-team-slips");
  ok(teams.length === 10 && teams[0].note === "Quiet Storm" && teams[1].email === "arjun.crew@college.test" && teams[2].name === "Team 01 lead", `10 slips, one per team (${teams.map((t) => t.note)})`);
  ok(Number(sql(`select count(*) from "Team" where "hackathonId"='${H}'`)) === before + 10 && sql(`select count(*) from "Team" where "oneLogin" and "needsName"`) === "8", "10 teams exist; the 8 without a name are marked");
  ok((await call(admin, "POST", `/api/hackathons/${H}/team-logins`, { teams: [{ name: "quiet storm" }] })).status === 409, "a team name that's taken is refused");
  ok((await call(admin, "POST", `/api/hackathons/${H}/team-logins`, { teams: [{ email: "arjun.crew@college.test" }] })).status === 409, "an email that has an account is refused");

  await admin.page.goto(`${BASE}/admin/hackathons/${H}/people`);
  await admin.page.getByRole("button", { name: "Create volunteer logins" }).click();
  await admin.page.getByLabel("Names for Technical help").fill("Tara, Vikram");
  await shot(admin.page, "03-volunteer-logins");
  await admin.page.getByRole("button", { name: "Create 8 logins" }).click();
  await admin.page.getByText("Print login slips").waitFor();
  const crew = await slipsIn(admin.page);
  ok(crew.map((c) => c.note).join() === "Registration,Registration,Technical help,Technical help,Technical help,All-round support,All-round support,All-round support", `8 volunteers with their duty on the slip (${crew.map((c) => c.name)})`);
  ok(crew[2].name === "Tara" && crew[4].name === "Technical help 3", "typed names are used and the rest are numbered");
  await admin.page.keyboard.press("Escape");
  await shot(admin.page, "04-people");

  // ── 2. A team lead sets the team up ──────────────────────────────────
  const phone = { width: 390, height: 844 };
  const lead = await firstLogin(teams[2], phone);
  const teamId = sql(`select id from "Team" where "hackathonId"='${H}' and name='Team 01'`);
  await lead.page.goto(`${BASE}/teams/${teamId}`);
  await lead.page.fill("#name", "Lunar Owls");
  await lead.page.getByRole("button", { name: "Save changes" }).click();
  await lead.page.getByRole("heading", { name: "Lunar Owls" }).waitFor();
  for (const mate of ["Asha Rao", "Ravi Kumar", "Meera Nair"]) {
    await lead.page.getByLabel("Teammate's full name").fill(mate);
    await lead.page.getByRole("button", { name: "Add", exact: true }).click();
    await lead.page.locator("li", { hasText: mate }).first().waitFor();
  }
  await lead.page.reload();
  await shot(lead.page, "05-lead-team");
  ok((await lead.page.locator("h3:has-text('Team passes')").count()) === 1 && (await lead.page.locator("li svg[shape-rendering]").count()) === 4, "the lead sees a pass for each of the 4 people");
  const ticket = await lead.page.getByLabel("Entry pass for Ravi Kumar").innerText();
  const [eventTitle, eventPlace, eventDay, passCode] = sql(`select h.title, h.location, to_char(h."startsAt" + interval '330 minutes', 'FMDD Mon'), r."checkInCode" from "Registration" r join "User" u on u.id=r."userId" join "Hackathon" h on h.id=r."hackathonId" where h.id='${H}' and u.name='Ravi Kumar'`).split("|");
  ok([eventTitle, eventPlace, eventDay, passCode, "Ravi Kumar", "Lunar Owls"].every((t) => ticket.includes(t)), "each ticket shows the event, date, venue, team, person and pass code");
  ok((await lead.page.getByText("@hnx.local").count()) === 0 && (await lead.page.getByText("Invite teammates").count()) === 0, "no made-up logins or invite links on the lead's page");
  ok((await lead.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), "the team page fits a phone");
  const add = (s, id, name) => call(s, "POST", `/api/teams/${id}/members`, { name });
  ok((await add(lead, teamId, "One Toomany")).status === 400, "a full team takes nobody else");

  const lead2 = await firstLogin(teams[3]);
  const team2 = sql(`select id from "Team" where "hackathonId"='${H}' and name='Team 02'`);
  ok((await add(lead2, teamId, "Spy")).status === 403 && !/Asha Rao|Lunar Owls/.test(await (await lead2.ctx.request.get(`${BASE}/teams/${teamId}`)).text()), "another team's lead can't add to or open this team");
  const both = await Promise.all(["Aa Bb", "Cc Dd", "Ee Ff", "Gg Hh", "Ii Jj"].map((n) => add(lead2, team2, n)));
  ok(both.filter((r) => r.status === 201).length === 3, "five adds at once still stop at the team size");
  ok((await add(lead2, team2, "x")).status === 400, "a one-letter name is refused");
  const mate2 = sql(`select "userId" from "TeamMember" where "teamId"='${team2}' and role='MEMBER' limit 1`);
  ok((await call(lead2, "POST", `/api/teams/${team2}/leader`, { userId: mate2 })).status === 400, "the lead can't hand the team to someone without a login");
  const lead2Id = sql(`select "leaderId" from "Team" where id='${team2}'`);
  ok((await call(lead2, "DELETE", `/api/teams/${team2}/members/${lead2Id}`)).status === 400, "or leave it");
  ok((await call(lead2, "DELETE", `/api/hackathons/${H}/register`)).status === 400 && sql(`select count(*) from "Team" where id='${team2}'`) === "1", "or cancel, which would delete the team");
  ok((await call(lead2, "DELETE", `/api/teams/${team2}/members/${mate2}`)).status === 200 && sql(`select status from "Registration" where "userId"='${mate2}'`) === "CANCELLED", "removing a teammate frees their seat");
  sql(`update "Hackathon" set "maxParticipants"=1 where id='${H}'`);
  ok((await add(lead2, team2, "No Seat")).status === 400, "a full event takes nobody else");
  sql(`update "Hackathon" set "maxParticipants"=null where id='${H}'`);
  const own = await login("participant1@hacknexus.dev");
  const byteMe = sql(`select id from "Team" where name='Byte Me' and "hackathonId"='${H}'`);
  ok((await add(own, byteMe, "Sneaky Name")).status === 403, "a normal team's lead can't register people by name");
  const el = await call(lead, "GET", `/teams/${teamId}/submission`);
  ok(el.status === 200 && sql(`select count(*) from "TeamMember" m join "Registration" r on r."userId"=m."userId" and r."hackathonId"=m."hackathonId" where m."teamId"='${teamId}' and r.status='APPROVED'`) === "4", "everyone on the team is approved, so the lead can submit");

  // New slips go to the lead only.
  const again = await call(admin, "POST", `/api/hackathons/${H}/team-import/logins`, { teamIds: [teamId, team2, sql(`select id from "Team" where name='Team 03' and "hackathonId"='${H}'`)] });
  ok(again.json.credentials.length === 1 && again.json.credentials[0].team === "Team 03", "new slips go only to leads who haven't signed in");

  // ── 3. Help requests reach the right duty ────────────────────────────
  const alerted = (title) => sql(`select string_agg(distinct coalesce(s.duty::text,'NONE'), ',' order by coalesce(s.duty::text,'NONE')) from "Notification" n join "EventStaff" s on s."userId"=n."userId" and s."hackathonId"='${H}' where n.title like '%${title}'`);
  await lead.page.goto(`${BASE}/my/events/nexus-hack-winter`);
  await lead.page.getByRole("button", { name: "Ask for help" }).click();
  await lead.page.fill("#title", "Laptop has no Wi-Fi"); await lead.page.fill("#description", "It drops every minute"); await lead.page.fill("#location", "Table 4");
  await lead.page.getByRole("button", { name: "Send request" }).click();
  await lead.page.getByText("Laptop has no Wi-Fi").waitFor();
  ok(alerted("Laptop has no Wi-Fi") === "NONE,SUPPORT,TECHNICAL", `technical help alerts technical and all-round volunteers (${alerted("Laptop has no Wi-Fi")})`);
  ok((await call(lead, "POST", `/api/hackathons/${H}/help`, { title: "Need a chair", description: "One short here", kind: "GENERAL" })).status === 201, "anything else can be asked too");
  ok(alerted("Need a chair") === "NONE,SUPPORT", `and alerts all-round support (${alerted("Need a chair")})`);

  // ── 4. Each duty's desk ──────────────────────────────────────────────
  const tech = await firstLogin(crew[2], phone);
  await tech.page.goto(`${BASE}/volunteer/${H}`);
  await tech.page.getByText("Your duty:").waitFor();
  await shot(tech.page, "06-technical-desk");
  ok(!(await tech.page.getByText("Walk-in registration", { exact: true }).isVisible()) && (await tech.page.getByText("Laptop has no Wi-Fi").isVisible()), "technical: requests first, check-in tucked away");
  const order = await tech.page.locator("li:has(button:has-text(\"I'll help\")) p.text-sm").allTextContents();
  ok(order.indexOf("Laptop has no Wi-Fi") < order.indexOf("Need a chair"), `technical requests are on top (${order})`);
  await tech.page.getByText("Check-in, walk-ins and meals").click();
  ok(await tech.page.getByText("Walk-in registration", { exact: true }).isVisible(), "and one tap opens the rest");
  await tech.page.locator("li", { hasText: "Laptop has no Wi-Fi" }).getByRole("button", { name: "I'll help" }).click();
  await tech.page.getByText("Tara on it").waitFor();

  const desk = await firstLogin(crew[0]);
  await desk.page.goto(`${BASE}/volunteer/${H}`);
  await desk.page.getByLabel("Find a participant").fill("Lunar Owls");
  await desk.page.locator("li", { hasText: "Asha Rao" }).getByRole("button", { name: "Check in" }).click();
  await desk.page.locator("li", { hasText: "Asha Rao" }).getByText("inside").waitFor();
  ok(!(await desk.page.getByText("Need a chair").isVisible()), "registration: check-in first, help requests tucked away");
  await shot(desk.page, "07-registration-desk");
  const ravi = sql(`select r."checkInCode" from "Registration" r join "User" u on u.id=r."userId" where u.name='Ravi Kumar' and r."hackathonId"='${H}'`);
  ok((await call(desk, "POST", `/api/hackathons/${H}/attendance`, { code: `hnx:${ravi}` })).status === 200, "a teammate's pass from the lead's phone scans");
  const support = await firstLogin(crew[5]);
  await support.page.goto(`${BASE}/volunteer/${H}`);
  ok((await support.page.getByText("Need a chair").isVisible()) && (await support.page.getByText("Walk-in registration", { exact: true }).isVisible()), "all-round support: everything is open");

  // ── 5. Changing a duty ───────────────────────────────────────────────
  const staffId = sql(`select s.id from "EventStaff" s join "User" u on u.id=s."userId" where u.email='${crew[1].email}'`);
  ok((await call(desk, "PATCH", `/api/hackathons/${H}/staff/${staffId}`, { duty: "SUPPORT" })).status === 403, "volunteers can't change duties");
  await admin.page.goto(`${BASE}/admin/hackathons/${H}/people`);
  await admin.page.getByLabel(`Duty of ${crew[1].name}`).selectOption("SUPPORT");
  await admin.page.getByText("Duty changed").waitFor();
  ok(sql(`select duty from "EventStaff" where id='${staffId}'`) === "SUPPORT", "the organiser can move a volunteer to another duty");
  const judge = sql(`select id from "EventStaff" where role='JUDGE' and "hackathonId"='${H}' limit 1`);
  ok((await call(admin, "PATCH", `/api/hackathons/${H}/staff/${judge}`, { duty: "SUPPORT" })).status === 404, "judges have no duty to set");

  // ── 6. The same event, with sign-ups from a Google Form ──────────────
  // Headings repeat for each person, every member is required, and one question only sounds like a list of members.
  sql(`update "Hackathon" set "minTeamSize"=5, "maxTeamSize"=5 where id='${H}'`);
  const each = ["Email", "Phone No", "Semester", "Section", "Diet choice"];
  const head = ["Timestamp", "Team Name", "Team Leader Name", ...each, ...[2, 3, 4, 5].flatMap((n) => [`Member ${n}`, ...each]), "Prior experience if any", "Payment UPI reference id", "Join the what's app group and add your team members"];
  const person = (name, diet = "veg") => (name === "-" ? ["-", "-", "-", "S4", "A", diet] : [name, `${name.toLowerCase().replace(/\W+/g, ".")}@form.test`, "9000000000", "S4", "A", diet]);
  const answer = (team, names) => ["12/25/2026 10:00:00", team, ...names.flatMap((n, i) => person(n, i === 1 ? "non - veg" : "veg")), "No", "UPI123", "Joined"];
  const rows = [
    answer("Segfault Squad", ["Nila Das", "Omar Ali", "Pia Roy", "Quin Paul", "Rhea Sen"]),
    answer("Four Loops", ["Sam Iyer", "Tia Bose", "Uma Nair", "Vik Rao", "-"]),
    answer("quiet storm", ["Wren Lal", "Xena Pai", "Yash Jain", "Zara Khan", "Abel Roy"]),
    answer("New Name", ["Priya Raman", "Bina Shah", "Cyra Jose", "Dan Mani", "Esha Babu"]),
  ];
  const csv = [head, ...rows].map((r) => r.map((v) => `"${v}"`).join(",")).join("\r\n");
  const teamsNow = () => Number(sql(`select count(*) from "Team" where "hackathonId"='${H}'`));
  const had = teamsNow();
  const upload = async () => {
    await admin.page.goto(`${BASE}/admin/hackathons/${H}/teams/import`);
    await admin.page.setInputFiles("input[type=file]", { name: "form.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await admin.page.getByText("Teams to register").waitFor();
  };
  const row = (n) => admin.page.getByLabel(`Pick row ${n}`);
  await upload();
  ok(await admin.page.getByText("made with Create team logins have no name yet").isVisible(), "the import page warns about logins that were made without a team name");
  ok(await row(2).isChecked() && !(await admin.page.getByText("Joined", { exact: true }).count() > 1), "a team of five is ready, without a sixth person called Joined");
  ok(await row(3).isChecked() && await admin.page.getByText("Only 4 of at least 5 people").isVisible(), "a team of four is let in, with a warning");
  ok(await row(4).isDisabled() && await admin.page.getByText("A team called Quiet Storm is already here").isVisible(), "a team that already got a login can't be imported again");
  ok(!(await row(5).isChecked()) && await admin.page.getByText("Someone called Priya Raman already leads").isVisible(), "a lead who already has a login under another team name starts unticked");
  await shot(admin.page, "08-form-import");
  await admin.page.getByRole("button", { name: "Register 2 teams" }).click();
  await admin.page.getByText("2 teams registered, 9 people in all.").waitFor();
  ok(sql(`select string_agg(x->>'q' || '=' || (x->>'a'), ',') from "Registration" r join "User" u on u.id=r."userId", jsonb_array_elements(r."formAnswers") x where u.email='nila.das@form.test' and x->>'q' like 'Diet%'`) === "Diet choice (Nila Das)=veg,Diet choice (Omar Ali)=non - veg,Diet choice (Pia Roy)=veg,Diet choice (Quin Paul)=veg,Diet choice (Rhea Sen)=veg", "each diet choice says whose it is");
  await upload();
  ok(await admin.page.getByText("Already registered as Segfault Squad.").isVisible() && await admin.page.getByRole("button", { name: "Register 0 teams" }).isDisabled(), "importing the same sheet again adds nobody");

  await admin.page.goto(`${BASE}/admin/hackathons/${H}/teams`);
  await admin.page.getByRole("button", { name: "Create team logins" }).click();
  ok(await admin.page.getByText("2 of them came from your Google Form").isVisible(), "Create team logins points form teams to Login slips instead");
  await admin.page.keyboard.press("Escape");
  await admin.page.getByLabel("Search teams").fill("form.test");
  await admin.page.getByRole("button", { name: "Login slips", exact: true }).click();
  await admin.page.getByRole("button", { name: /One login per team/ }).click();
  await admin.page.getByText("Print login slips").waitFor();
  const formSlips = await slipsIn(admin.page);
  ok(formSlips.map((s) => s.email).sort().join() === "nila.das@form.test,sam.iyer@form.test" && teamsNow() === had + 2, `one slip per form team, for its lead, and no team twice (${formSlips.map((s) => s.email)})`);
  const formLead = await firstLogin(formSlips.find((s) => s.email.startsWith("nila")), phone);
  const formTeam = sql(`select id from "Team" where name='Segfault Squad'`);
  await formLead.page.goto(`${BASE}/teams/${formTeam}`);
  ok((await formLead.page.locator("li svg[shape-rendering]").count()) === 5, "the lead has all five passes on their phone");
  await shot(formLead.page, "09-form-lead");

  ok(errors.length === 0, `no page errors ${errors.join(" | ")}`);
  await browser.close();
  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
