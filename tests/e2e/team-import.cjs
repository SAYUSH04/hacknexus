/* Registering teams from a Google Form: reading .csv / .xlsx / a linked sheet,
 * matching columns, previewing, importing twice, naming teams later, login
 * slips, and who may see the details. Needs a freshly seeded database, and the
 * server started with GOOGLE_SHEETS_URL=http://127.0.0.1:3998. */
const http = require("http");
const path = require("path");
const { deflateRawSync } = require("zlib");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
const csv = (rows) => rows.map((r) => r.map(q).join(",")).join("\r\n");

const HEAD = ["Timestamp", "Email Address", "Team Leader Name", "Leader Phone Number", "College Name", "Member 2 Name", "Member 2 Email", "Member 3 Name", "Member 3 Email", "Roll Number"];
const ROWS = [
  ["12/20/2026 10:00:00", "asha@college.test", "Asha Rao", "+91 98765 43210", "RV College", "Ravi Kumar", "ravi@college.test", "Meera \"Mee\" Nair", "", "1RV21CS001"],
  ["12/20/2026 10:05:00", "omar@college.test", "Omar Khan", "9000000002", "PES University", "Lena, Jr. Das", "", "N/A", "", "PES1"],
  ["12/20/2026 10:06:00", "omar@college.test", "Omar Khan", "9000000002", "PES University", "Lena Das", "not-an-email", "-", "", "PES1"],
  ["12/20/2026 10:07:00", "judge1@hacknexus.dev", "Sneaky Judge", "9000000003", "Nowhere", "", "", "", "", ""],
  ["12/20/2026 10:08:00", "", "", "9000000004", "Nowhere", "", "", "", "", ""],
];

/** A minimal .xlsx the way Google exports it: shared strings, numbers and a date style. */
function xlsx(sheets) {
  const strings = [];
  const s = (v) => { let i = strings.indexOf(v); if (i < 0) i = strings.push(v) - 1; return i; };
  const e = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const files = sheets.map(([, rows], n) => [`xl/worksheets/sheet${n + 1}.xml`, `<worksheet><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => (v === "" ? "" : typeof v === "number" ? `<c r="${String.fromCharCode(65 + x)}${y + 1}"${v < 99999 ? ' s="1"' : ""}><v>${v > 1e9 ? v.toExponential() : v}</v></c>` : `<c r="${String.fromCharCode(65 + x)}${y + 1}" t="s"><v>${s(v)}</v></c>`)).join("")}</row>`).join("")}</sheetData></worksheet>`]);
  files.push(
    ["xl/workbook.xml", `<workbook><sheets>${sheets.map(([name], i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships>${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`],
    ["xl/styles.xml", `<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`],
    ["xl/sharedStrings.xml", `<sst>${strings.map((v) => `<si><t>${e(v)}</t></si>`).join("")}</sst>`],
  );
  return zip(files.map(([name, text]) => [name, Buffer.from(text)]));
}
function zip(files) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), z = deflateRawSync(data), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(z.length, 18); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(l, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, end]);
}

const SHEET = "1".repeat(44), PRIVATE = "2".repeat(44), EVIL = "3".repeat(44);
let linked = [HEAD, ROWS[0]];
let evilHits = 0;
const google = http.createServer((req, res) => {
  if (req.url === "/evil") { evilHits++; return res.end("secret"); }
  if (req.url.includes(SHEET) && req.url.includes("format=csv") && req.url.includes("gid=77")) return res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8" }).end(csv(linked));
  if (req.url.includes(PRIVATE)) return res.writeHead(302, { Location: "https://accounts.google.com/ServiceLogin" }).end();
  if (req.url.includes(EVIL)) return res.writeHead(302, { Location: "http://localhost:3998/evil" }).end();
  res.writeHead(404).end();
});

(async () => {
  await new Promise((r) => google.listen(3998, "127.0.0.1", r));
  sql(`delete from "RateLimit"`);
  const browser = await launch();
  const errors = [];
  const login = async (email, password = "Password123") => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`${page.url()} ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
    await page.goto(`${BASE}/login`);
    await page.fill("#email", email); await page.fill("#password", password);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/(dashboard|set-password)/, { timeout: 15000 });
    return { ctx, page };
  };
  const { ctx, page } = await login("admin@hacknexus.dev");
  const H = sql(`select id from "Hackathon" where slug='nexus-hack-winter'`);
  const api = `${BASE}/api/hackathons/${H}/team-import`;
  const post = async (url, data, c = ctx) => { const r = await c.request.post(url, { data }); return { status: r.status(), json: await r.json().catch(() => ({})) }; };
  const read = async (multipart) => { const r = await ctx.request.post(`${api}/read`, { multipart }); return { status: r.status(), json: await r.json().catch(() => ({})) }; };
  const file = (buffer, name = "answers.csv") => read({ file: { name, mimeType: "application/octet-stream", buffer: Buffer.from(buffer) } });
  const link = (sheetUrl) => read({ sheetUrl });
  const count = (t, where = "true") => Number(sql(`select count(*) from "${t}" where ${where}`));

  // ── 1. Reading sheets ────────────────────────────────────────────────
  const a = await file(csv([HEAD, ...ROWS]));
  ok(a.status === 200 && a.json.rows.length === 5 && a.json.rows[0][7] === 'Meera "Mee" Nair', "a .csv is read, with quotes and commas inside cells");
  ok(a.json.columns.join() === "skip,p0.email,p0.name,p0.phone,p0.organization,p1.name,p1.email,p2.name,p2.email,note", `columns are guessed (${a.json.columns})`);
  const x = await file(xlsx([["Notes", [["hello"]]], ["Form Responses 1", [["Timestamp", "Team Leader", "WhatsApp Number", "Member names", "Date of birth"], [46000.5, "Zoya & Co", 9876543210, "Ira\nDev", 38000]]]]), "x.xlsx");
  ok(x.status === 200 && x.json.rows[0][1] === "Zoya & Co" && x.json.rows[0][2] === "9876543210" && x.json.rows[0][4] === "2004-01-14", `an .xlsx is read: the form's tab, long numbers and dates (${JSON.stringify(x.json.rows)})`);
  ok(x.json.columns.join() === "skip,p0.name,p0.phone,members,note", "and a single 'Member names' column is recognised");
  const bomb = await file(zip([["xl/workbook.xml", Buffer.alloc(40 * 1024 * 1024, 32)]]), "x.xlsx");
  ok(bomb.status === 400, "an .xlsx that unpacks to something huge is refused");
  const bad = await Promise.all([file("%PDF-1.4 x"), file(""), file("PK\u0003\u0004junk"), file("<!doctype html><p>hi"), file("Name,Email")]);
  ok(bad.every((r) => r.status === 400 && r.json.error), "other files, broken files and sheets without answers get a clear refusal");

  const L = `https://docs.google.com/spreadsheets/d/${SHEET}/edit?usp=sharing#gid=77`;
  const g = await link(L);
  ok(g.status === 200 && g.json.rows.length === 1, "a linked Google Sheet is read, using the tab in the link");
  const priv = await link(`https://docs.google.com/spreadsheets/d/${PRIVATE}/edit`);
  ok(priv.status === 400 && /Anyone with the link/.test(priv.json.error), "a private sheet explains how to share it");
  const evil = await link(`https://docs.google.com/spreadsheets/d/${EVIL}/edit`);
  ok(evil.status === 400 && evilHits === 0, "a redirect to another site isn't followed");
  const wrong = await Promise.all(["http://127.0.0.1:5432/", "https://docs.google.com.evil.test/spreadsheets/d/" + SHEET, `file:///etc/passwd`, `https://evil.test/spreadsheets/d/${SHEET}/edit`].map(link));
  ok(wrong.every((r) => r.status === 400), "only Google Sheets links are accepted");
  ok(/form itself/.test((await link("https://forms.gle/abc")).json.error), "a link to the form itself says which link is needed");

  // ── 2. Preview and import ────────────────────────────────────────────
  const plan = { headers: a.json.headers, rows: a.json.rows, columns: a.json.columns };
  const before = { users: count("User"), teams: count("Team", `"hackathonId"='${H}'`) };
  const p = await post(`${api}/preview`, plan);
  const st = p.json.teams?.map((t) => t.state).join();
  ok(st === "ready,done,ready,blocked,blocked", `each answer gets a verdict: repeat answers, staff emails and missing leaders are held back (${st})`);
  ok(p.json.teams[2].people.length === 2 && p.json.teams[2].people[1].email === "" && /isn't valid/.test(p.json.teams[2].messages.join()), "a wrong member email is left out and pointed out");
  ok(p.json.teams[0].people[2].organization === "RV College", "the college covers the whole team");
  ok(count("User") === before.users && count("Team", `"hackathonId"='${H}'`) === before.teams, "the preview changes nothing");
  ok((await post(`${api}/preview`, { ...plan, columns: plan.columns.map((c, i) => (i === 9 ? "p0.name" : c)) })).status === 400, "two columns can't hold the same thing");

  const twice = await Promise.all([1, 2].map(() => post(api, { plan, pick: [0, 1, 2, 3, 4], sheetUrl: L })));
  ok(twice.map((r) => r.status).sort().join() === "201,400", `pressing Register twice at once adds the teams once (${twice.map((r) => r.status)})`);
  const done = twice.find((r) => r.status === 201).json;
  ok(done.teams.length === 2 && done.people === 5 && done.needNames === 2, `2 teams and 5 people registered (${JSON.stringify(done)})`);
  const asha = sql(`select t.id from "Team" t join "User" u on u.id=t."leaderId" where u.email='asha@college.test'`);
  ok(sql(`select string_agg(u.name || ':' || m.role, ',' order by m."joinedAt") from "TeamMember" m join "User" u on u.id=m."userId" where m."teamId"='${asha}'`) === 'Asha Rao:LEADER,Ravi Kumar:MEMBER,Meera "Mee" Nair:MEMBER', "leader first, then members in the form's order");
  ok(sql(`select r.status || r.phone || (r."formAnswers"->0->>'a') from "Registration" r join "User" u on u.id=r."userId" where u.email='asha@college.test'`) === "APPROVED+91 98765 432101RV21CS001", "approved, with phone and the extra answer kept");
  ok(/^Team \d\d$/.test(sql(`select name from "Team" where id='${asha}'`)) && sql(`select "needsName" from "Team" where id='${asha}'`) === "t", "with no team name in the form, they get a stand-in name");
  ok(count("User", `email like 'member-%@hnx.local'`) === 2, "members without an email get a made-up login");

  linked = [HEAD, ROWS[0], ["12/21/2026", "newbie@college.test", "New Bie", "", "", "", "", "", "", ""]];
  const again = await link(L);
  const p2 = await post(`${api}/preview`, { headers: again.json.headers, rows: again.json.rows, columns: again.json.columns });
  ok(p2.json.teams.map((t) => t.state).join() === "done,ready", "loading the linked sheet again only offers the new answer");
  const max = sql(`select coalesce("maxParticipants"::text,'null') from "Hackathon" where id='${H}'`);
  sql(`update "Hackathon" set "maxParticipants"=1 where id='${H}'`);
  ok((await post(api, { plan: { headers: again.json.headers, rows: again.json.rows, columns: again.json.columns }, pick: [1] })).status === 400, "the event's seat limit is respected");
  sql(`update "Hackathon" set "maxParticipants"=${max} where id='${H}'`);
  // Someone who already signed up on the site, then also filled in the form.
  sql(`insert into "User" (id, name, email, password, "updatedAt") values ('early-bird', 'Early Bird', 'early@college.test', 'x', now())`);
  sql(`insert into "Registration" (id, "hackathonId", "userId", status, phone, "formAnswers", "checkInCode", "updatedAt") values ('early-reg', '${H}', 'early-bird', 'APPROVED', '111 222 3333', '[{"q":"T-shirt size","a":"M"}]', 'EARLYBIRD1', now())`);
  const early = { headers: HEAD, columns: a.json.columns, rows: [["12/22/2026", "early@college.test", "Early Bird", "999", "", "", "", "", "", "1RV21CS777"]] };
  const er = await post(api, { plan: early, pick: [0] });
  ok(er.status === 201 && sql(`select phone || (select string_agg(x->>'a', ',') from jsonb_array_elements("formAnswers") x) from "Registration" where id='early-reg'`) === "111 222 3333M,1RV21CS777", `an import keeps the phone number and answers someone gave on the site (${er.status})`);

  // ── 3. In the browser: import a file, name a team, edit, print logins ─
  await page.goto(`${BASE}/admin/hackathons/${H}/teams/import`);
  const ui = [["Timestamp", "Leader", "Phone", "Member 2", "Member 3"], ["1", "Kabir Shah", "9111111111", "Tara Iyer", "Neil Roy"], ["2", "Asha Rao", "", "", ""]];
  await page.setInputFiles("input[type=file]", { name: "form.csv", mimeType: "text/csv", buffer: Buffer.from(csv(ui)) });
  await page.getByRole("button", { name: "Register 1 team" }).waitFor();
  ok((await page.getByText("Someone called Asha Rao already leads").isVisible()) && !(await page.getByLabel("Pick row 3").isChecked()), "a likely repeat without an email is pointed out and left unticked");
  await page.screenshot({ path: path.join(ART, "shots", "team-import-preview.png"), fullPage: true });
  await page.getByRole("button", { name: "Register 1 team" }).click();
  await page.getByText("1 team registered, 3 people in all.").waitFor();
  await page.getByRole("link", { name: "Go to teams" }).click();
  await page.waitForURL("**/teams");
  await page.getByLabel("Search teams").fill("kabir");
  await page.getByPlaceholder("Team name").fill("Night Owls");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Edit Night Owls" }).waitFor();
  ok(sql(`select "needsName" from "Team" where name='Night Owls'`) === "f", "the admin names a team straight from the list");
  await page.getByLabel("Search teams").fill("");
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(ART, "shots", "team-import-teams.png"), fullPage: true });
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  // Polled, because the "Team saved" note and Nexi's speech bubble pass over it for a few seconds.
  const clear = () => page.locator("main button").last().evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
  let free = false;
  for (let i = 0; i < 40 && !(free = await clear()); i++) await page.waitForTimeout(250);
  ok(free, "Nexi doesn't cover the last row's buttons");
  await page.getByRole("button", { name: "Edit Night Owls" }).click();
  const tara = page.getByRole("dialog").locator("li", { hasText: "Tara Iyer" });
  await tara.getByLabel("Email").fill("tara@college.test");
  await tara.getByRole("button", { name: "Save details" }).click();
  await page.getByText("Details saved").waitFor();
  ok(count("User", `email='tara@college.test' and name='Tara Iyer'`) === 1, "a member's missing email is filled in later");
  await page.screenshot({ path: path.join(ART, "shots", "team-import-edit.png") });
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Login slips for this team" }).click();
  const slip = page.getByRole("dialog").locator("tr", { hasText: "tara@college.test" });
  await slip.waitFor();
  const password = await slip.locator("td").nth(2).textContent();
  await page.screenshot({ path: path.join(ART, "shots", "team-import-logins.png") });
  const t = await login("tara@college.test", password);
  await t.page.waitForURL("**/set-password", { timeout: 15000 }).catch(() => {});
  ok(/set-password/.test(t.page.url()), "the login slip works, and asks for their own password first");
  await t.page.fill("#currentPassword", password); await t.page.fill("#newPassword", "Owl-night-2468"); await t.page.fill("#confirm", "Owl-night-2468");
  await t.page.getByRole("button", { name: "Save and continue" }).click();
  await t.page.waitForURL("**/dashboard");

  // ── 4. Guard rails ───────────────────────────────────────────────────
  const owls = sql(`select id from "Team" where name='Night Owls'`);
  const id = (e) => sql(`select id from "User" where email='${e}'`);
  const hash = sql(`select password from "User" where email='tara@college.test'`);
  const slips = await post(`${api}/logins`, { teamIds: [owls] });
  ok(slips.json.credentials.length === 2 && sql(`select password from "User" where email='tara@college.test'`) === hash, "new slips never reset someone who has signed in");
  const patch = async (tid, uid, data) => (await ctx.request.patch(`${BASE}/api/admin/teams/${tid}/members/${uid}`, { data })).status();
  ok((await patch(owls, id("tara@college.test"), { name: "Tara Iyer", email: "thief@evil.test", phone: "" })) === 400, "nor can their email be changed any more");
  ok((await patch(asha, id("ravi@college.test"), { name: "Ravi", email: "participant1@hacknexus.dev" })) === 409, "an email that has an account can't be taken over");
  ok((await patch(asha, id("tara@college.test"), { name: "Tara Iyer", email: "tara@college.test" })) === 404, "members can only be edited through their own team");
  ok((await post(`${BASE}/api/admin/teams/${asha}/members`, { name: "Judge", email: "judge1@hacknexus.dev" })).status === 400, "staff can't be added to a team");
  ok((await ctx.request.patch(`${BASE}/api/admin/teams/${asha}`, { data: { name: "night owls" } })).status() === 409, "two teams can't share a name");

  const teamPage = await (await t.ctx.request.get(`${BASE}/teams/${owls}`)).text();
  const event = await (await t.ctx.request.get(`${BASE}/hackathons/nexus-hack-winter`)).text();
  ok(teamPage.includes("Night Owls") && ![teamPage, event].some((h) => /9111111111|98765 43210|1RV21CS001|importKey|formAnswers|spreadsheets\/d/.test(h)), "participants never see phone numbers, extra answers or the sheet link");
  const desk = await login("volunteer1@hacknexus.dev");
  const found = await (await desk.ctx.request.get(`${BASE}/api/hackathons/${H}/desk/search?q=kabir`)).text();
  ok(found.includes("Kabir Shah") && !found.includes("9111111111"), "the desk finds imported people, without their phone number");
  const out = await (await ctx.request.get(`${BASE}/api/hackathons/${H}/export?type=registrations`)).text();
  ok(out.includes("9111111111"), "the admin's CSV export has the phone numbers");
  const me = await t.ctx.request.get(`${BASE}/my/events/nexus-hack-winter`);
  ok(me.status() === 200 && !me.url().includes("login"), "an imported member has their own event page");
  ok((await ctx.request.delete(api)).status() === 200 && sql(`select coalesce("sheetUrl",'none') from "FormImport"`) === "none", "the sheet link can be forgotten");

  await page.goto(`${BASE}/admin/hackathons/${H}/teams/import`);
  await page.setViewportSize({ width: 390, height: 844 });
  ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "the import page fits a phone");
  ok(errors.length === 0, `no browser errors ${errors.join(" | ")}`);
  await browser.close();
  google.close();
  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
  if (fails) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exit(1); });
