/* Paper judging: the assistant makes score sheets, filled sheets come back as a
 * scanned PDF and as tilted phone photos, the admin confirms, the ranking follows.
 * Needs a freshly seeded database. */
(async () => {
const fs = require("fs");
const path = require("path");
const { PDFDocument, rgb } = require("pdf-lib");
require("tsx/cjs"); // the tests tick boxes where the app's own layout puts them
const { layoutSheet, PAGE, BOX } = require("../../lib/score-sheets/layout.ts");
const { parseCategories } = require("../../lib/score-sheets/categories.ts");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");
const out = path.join(ART, "shots");
const ROOT = path.join(__dirname, "..", "..");
const browser = await launch();
const errors = [];
let fails = 0, step = 0;
const ok = (c, m) => { if (c) console.log("ok  ", m); else { fails++; console.log("FAIL", m); } };

// ── Typed categories ──
const short = (t) => parseCategories(t).map((c) => `${c.name}/${c.maxScore ?? "-"}/${c.weight ?? "-"}`).join("|");
ok(short("Innovation 10, Design - 20 marks, Pitch (25%)") === "Innovation/10/-|Design/20/-|Pitch/-/25", "categories: marks, units and percentages");
ok(short("1. Innovation\n2) UI/UX: 10\n• Research and development 5") === "Innovation/-/-|UI/UX/10/-|Research and development/5/-", "categories: numbered and bulleted lists");
ok(short("innovation, design and pitch") === "Innovation/-/-|Design/-/-|Pitch/-/-", "categories: \"a, b and c\"");

const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${page.url()} ${m.text()}`); });
page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
page.on("response", (r) => { if (r.status() >= 500) errors.push(`[5xx] ${r.url()} ${r.status()}`); });
page.on("dialog", (d) => d.accept());
const shot = async (name) => { await page.waitForLoadState("networkidle").catch(() => {}); await page.screenshot({ path: `${out}/paper-${String(++step).padStart(2, "0")}-${name}.png`, fullPage: true }); };

await page.goto(`${BASE}/login`);
await page.fill("#email", "admin@hacknexus.dev"); await page.fill("#password", "Password123");
await page.click("button[type=submit]");
await page.waitForURL("**/dashboard", { timeout: 15000 });

// An event with teams but no online projects, judges or scores: judged on paper only.
const SLUG = "paper-hack";
const cols = sql(`select string_agg('"'||column_name||'"', ',') from information_schema.columns where table_name='Hackathon' and column_name not in ('id','slug','title','displayKey')`);
sql(`insert into "Hackathon" ("id","slug","title",${cols}) select 'paperhack0001','${SLUG}','Paper Hack 2026',${cols} from "Hackathon" where slug='nexus-hack-winter'`);
sql(`update "Hackathon" set "resultsPublishedAt"=null, "autoTieBreak"=true where id='paperhack0001'`);
const TEAMS = ["Byte Bakers", "Null Pointers", "Team 3"];
TEAMS.forEach((t, i) => sql(`insert into "Team" ("id","hackathonId","name","leaderId","updatedAt") select 'paperteam${i}','paperhack0001','${t}',id,now() from "User" where email='participant${i + 1}@hacknexus.dev'`));
const EV = `/admin/hackathons/paperhack0001`;

// ── The assistant ──
await page.goto(`${BASE}/admin/score-sheets`);
const chat = page.getByTestId("sheet-chat");
const box = page.getByLabel("Your answer");
async function reply(text, expectNext) {
  await box.fill(text); await box.press("Enter");
  await chat.getByText(expectNext).last().waitFor({ timeout: 10000 });
}
await reply("no-such-hack", "can't find a hackathon with that ID");
await reply(SLUG, "Found it: Paper Hack 2026");
await reply("Innovation, Technical build 20, Business impact 50, Design", "How many marks is each one out of?");
await reply("10", "Who is judging?");
await reply("2", "Which ones should get sheets?");
await page.getByRole("button", { name: "All teams" }).click();
await chat.getByText("Which date should I print").waitFor();
await reply("26 December 2026", "Here's what I'll print");
ok(/2: Judge 1, Judge 2/.test(await chat.innerText()) && /out of 50, counts 56%/.test(await chat.innerText()), "assistant: summary shows judges, marks and how much each counts");
await shot("assistant");
await page.getByRole("button", { name: "Make the sheets" }).click();
await chat.getByText("Done! I made 6 sheets").waitFor({ timeout: 15000 });
const href = await page.getByRole("link", { name: "Open the PDF" }).getAttribute("href");
ok(sql(`select string_agg(name||':'||"maxScore"||':'||weight, ',' order by "order") from "JudgingCriterion" where "hackathonId"='paperhack0001'`) === "Innovation:10:10,Technical build:20:20,Business impact:50:50,Design:10:10", "the typed categories became the event's categories");
ok(sql(`select count(*) from "User" where email like 'paper-judge-%' and not "isActive"`) === "2", "paper judges are records that can't sign in");

const res = await ctx.request.get(BASE + href);
const pdfBytes = await res.body();
ok(res.status() === 200 && res.headers()["content-type"] === "application/pdf", "PDF downloads");
const blankPdf = await PDFDocument.load(pdfBytes);
ok(blankPdf.getPageCount() === 6, "one page per team and judge");
const batchId = href.split("/").pop();
const oneJudge = sql(`select "judgeId" from "ScoreSheet" where "batchId"='${batchId}' order by "judgeId" limit 1`);
ok((await PDFDocument.load(await (await ctx.request.get(`${BASE}${href}?judge=${oneJudge}`)).body())).getPageCount() === 3, "one judge's pack has only their pages");

// ── Fill the sheets like judges would: ticks, crosses, filled boxes ──
const CRIT = [10, 20, 50, 10].map((maxScore) => ({ maxScore }));
const layout = layoutSheet(CRIT);
// Page order is judge, then team. null = left blank, an array = several boxes marked.
const MARKS = [
  [8, 15, 42, 7], [5, 11, 30, 0], [10, 20, 50, 10],
  [7, 14, 39, 8], [6, null, 28, 3], [9, 18, [40, 5, 6], 10],
];
const blue = rgb(0.1, 0.2, 0.65), pencil = rgb(0.35, 0.35, 0.38);
function mark(pg, x, y, style) {
  const Y = PAGE.height - y, h = BOX / 2;
  const line = (x1, y1, x2, y2, color, thickness) => pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness });
  if (style === 0) { line(x - 3.5, Y, x - 0.8, Y - 3.8, blue, 1.1); line(x - 0.8, Y - 3.8, x + 5, Y + 6, blue, 1.1); } // tick that leaves the box
  if (style === 1) { line(x - 4, Y - 4, x + 4, Y + 4, blue, 1.1); line(x - 4, Y + 4, x + 4, Y - 4, blue, 1.1); } // cross
  if (style === 2) pg.drawRectangle({ x: x - h + 1, y: Y - h + 1, width: BOX - 2.5, height: BOX - 2, color: pencil }); // filled in pencil
}
function boxesFor(row, value) {
  if (value === null) return [];
  if (row.lines[0].kind === "value") return [row.lines.flatMap((l) => l.boxes).find((b) => b.value === value)];
  const [tens, ...units] = Array.isArray(value) ? value : [Math.floor(value / 10) * 10, value % 10];
  return [row.lines[0].boxes.find((b) => b.value === tens), ...units.map((u) => row.lines[1].boxes[u])];
}
blankPdf.getPages().forEach((pg, p) => layout.rows.forEach((row, r) => boxesFor(row, MARKS[p][r]).forEach((b) => mark(pg, b.x, b.y, (p + r) % 3))));
const filled = Buffer.from(await blankPdf.save());
fs.writeFileSync(path.join(ART, "filled.pdf"), filled);

// Pages 4 to 6 come back as phone photos: tilted, in perspective, unevenly lit, on a dark table.
const lab = await browser.newContext({ viewport: { width: 1500, height: 2000 } });
await lab.route("http://lab.test/**", (r) => {
  const p = new URL(r.request().url()).pathname;
  if (p === "/") return r.fulfill({ contentType: "text/html", body: "<body style='margin:0;overflow:hidden'></body>" });
  if (p === "/filled.pdf") return r.fulfill({ contentType: "application/pdf", body: filled });
  return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(ROOT, "node_modules/pdfjs-dist/build", path.basename(p))) });
});
const labPage = await lab.newPage();
await labPage.goto("http://lab.test/");
async function photo(n, transform) {
  await labPage.evaluate(async ({ n, transform }) => {
    const pdfjs = await import("http://lab.test/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "http://lab.test/pdf.worker.min.mjs";
    const doc = await pdfjs.getDocument("http://lab.test/filled.pdf").promise;
    const pg = await doc.getPage(n);
    const viewport = pg.getViewport({ scale: 2 });
    const c = document.createElement("canvas");
    c.width = viewport.width; c.height = viewport.height;
    await pg.render({ canvasContext: c.getContext("2d"), viewport }).promise;
    c.style.cssText = `position:absolute;left:155px;top:158px;transform:${transform}`;
    const shade = document.createElement("div");
    shade.style.cssText = "position:absolute;inset:0;background:linear-gradient(115deg, rgba(60,45,20,0.05), rgba(30,25,40,0.5))";
    document.body.style.background = "#4a3526";
    document.body.replaceChildren(c, shade);
  }, { n, transform });
  return { name: `IMG_${n}.jpg`, mimeType: "image/jpeg", buffer: await labPage.screenshot({ type: "jpeg", quality: 70 }) };
}
const photos = [
  await photo(4, "perspective(2600px) rotateX(9deg) rotateY(-7deg) rotateZ(4deg)"),
  await photo(5, "rotate(180deg) scale(0.93)"),
  await photo(6, "perspective(2400px) rotateX(-8deg) rotateZ(-6deg) scale(0.95)"),
];
photos.forEach((p) => fs.writeFileSync(path.join(ART, p.name), p.buffer));
await lab.close();

// ── Upload ──
await page.goto(`${BASE}${EV}/judging`);
await page.getByRole("main").getByText("0 of 6 sheets saved").waitFor();
await page.getByRole("link", { name: "Upload filled sheets" }).click();
await page.waitForURL("**/judging/paper");
const scanned = await PDFDocument.create();
(await scanned.copyPages(blankPdf, [0, 1, 2])).forEach((p) => scanned.addPage(p));
const files = page.getByTestId("sheet-files");
const queue = page.getByTestId("sheet-queue");
const idle = () => page.getByText("Choose files or drop them here").waitFor({ timeout: 30000 });
await files.setInputFiles([{ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(await scanned.save()) }]);
await queue.locator("li").nth(2).waitFor({ timeout: 30000 }); await idle();
ok((await queue.getByText("Clear", { exact: true }).count()) === 3, "scanned PDF: all three pages read without doubt");
await files.setInputFiles(photos);
await queue.locator("li").nth(5).waitFor({ timeout: 30000 }); await idle();

const inputs = () => page.locator("form input[type=number]").evaluateAll((els) => els.map((e) => e.value));
const read = [];
for (let i = 0; i < 6; i++) { await queue.locator("li button").nth(i).click(); read.push(await inputs()); }
const want = MARKS.map((m) => m.map((v) => (v === null || Array.isArray(v) ? "" : String(v))));
ok(JSON.stringify(read.slice(0, 3)) === JSON.stringify(want.slice(0, 3)), `scan: every mark is right (${JSON.stringify(read.slice(0, 3))})`);
ok(JSON.stringify(read.slice(3)) === JSON.stringify(want.slice(3)), `photos: every mark is right and doubtful rows stay empty (${JSON.stringify(read.slice(3))})`);
await queue.locator("li button").nth(4).click();
ok(await page.getByText("No box marked").isVisible(), "a row left blank is pointed out");
ok(await page.getByRole("button", { name: "Save marks" }).isDisabled(), "an incomplete sheet can't be saved");
await shot("review-blank-row");
await queue.locator("li button").nth(5).click();
ok(await page.getByText("More than one box marked").isVisible(), "two marks in one row are pointed out");
await shot("review-two-marks");

// Same page again is skipped; a page without a code asks which sheet it is.
await files.setInputFiles([photos[0], { name: "other.png", mimeType: "image/png", buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 230, height: 230 } }) }]);
await queue.locator("li").nth(6).waitFor({ timeout: 30000 }); await idle();
ok((await queue.locator("li").count()) === 7, "the same sheet twice is only listed once");
await queue.locator("li button").nth(6).click();
ok(await page.getByLabel("Which sheet is this?").isVisible(), "a page without a readable code can be matched by hand");
await page.getByRole("button", { name: "Discard" }).click();

// ── Confirm ──
ok(sql(`select count(*) from "Evaluation" e join "Submission" s on s.id=e."submissionId" where s."hackathonId"='paperhack0001'`) === "0", "nothing counts before the admin saves");
await page.getByRole("button", { name: "Save 4 clear sheets" }).click();
await page.getByText("Marks saved from 4 sheets").waitFor({ timeout: 20000 });
ok((await queue.locator("li").count()) === 2, "the two doubtful sheets stay in the list");
await queue.locator("li button").nth(0).click();
await page.getByLabel("Technical build").fill("12");
await page.getByRole("button", { name: "Save marks" }).click();
await page.waitForFunction(() => document.querySelectorAll('[data-testid="sheet-queue"] li').length === 1);
await page.getByLabel("Business impact").fill("51");
ok(await page.getByRole("button", { name: "Save marks" }).isDisabled(), "a mark over the maximum can't be saved");
await page.getByLabel("Business impact").fill("45");
await page.getByRole("button", { name: "Save marks" }).click();
await page.getByText("6 of 6 saved").waitFor({ timeout: 15000 });
await shot("all-saved");

// ── Ranking ──
await page.goto(`${BASE}${EV}/judging`);
await page.getByRole("main").getByText("All 6 sheets are saved").waitFor();
const board = await page.getByRole("main").locator("table").last().innerText();
const at = (t) => board.indexOf(t);
ok(at("Team 3") < at("Byte Bakers") && at("Byte Bakers") < at("Null Pointers"), "ranking follows the paper marks");
// Byte Bakers: 72 and 68 out of 90, so 77.8% on average.
ok(/77\.8/.test(board), "score is the judges' average out of 100");
await shot("ranking");

// ── Corrections and refusals ──
const sheet = (j, t) => sql(`select s.id from "ScoreSheet" s join "User" u on u.id=s."judgeId" join "Team" t on t.id=s."teamId" where s."batchId"='${batchId}' and u.name='${j}' and t.name='${t}'`);
const marksUrl = (id, ev = "paperhack0001") => `${BASE}/api/hackathons/${ev}/score-sheets/marks/${id}`;
const s1 = sheet("Judge 1", "Byte Bakers");
ok((await ctx.request.put(marksUrl(s1), { data: { marks: [9, 15, 42, 7] } })).status() === 200 && sql(`select count(*) from "Evaluation" e join "Submission" s on s.id=e."submissionId" where s."teamId"='paperteam0'`) === "2", "a saved sheet can be corrected without counting twice");
ok((await ctx.request.put(marksUrl(s1), { data: { marks: [11, 15, 42, 7] } })).status() === 400, "server refuses a mark over the maximum");
ok((await ctx.request.put(marksUrl(s1), { data: { marks: [1, 1, 1] } })).status() === 400, "server refuses a missing category");
const other = sql(`select id from "Hackathon" where slug='nexus-hack-winter'`);
ok((await ctx.request.put(marksUrl(s1, other), { data: { marks: [1, 1, 1, 1] } })).status() === 404, "a sheet can't be saved into another event");
const img = sql(`select "imageFileId" from "ScoreSheet" where id='${s1}'`);
ok((await ctx.request.get(`${BASE}/api/files/${img}`)).status() === 200, "admin can open the stored picture");
const pctx = await browser.newContext();
const csrf = await (await pctx.request.get(`${BASE}/api/auth/csrf`)).json();
await pctx.request.post(`${BASE}/api/auth/callback/credentials`, { form: { csrfToken: csrf.csrfToken, email: "participant1@hacknexus.dev", password: "Password123" }, headers: { "x-auth-return-redirect": "1" } });
ok((await pctx.request.get(`${BASE}/api/files/${img}`)).status() === 404, "the team can't open its judge's sheet");
await pctx.close();

const again = async (body) => ctx.request.post(`${BASE}/api/hackathons/paperhack0001/score-sheets`, { data: { criteria: null, judgeIds: [], newJudges: ["judge 1"], teamIds: ["paperteam0"], dateText: "Again", ...body } });
ok((await again({ criteria: [{ name: "Only this", weight: 1, maxScore: 10 }] })).status() === 409, "categories are locked once marks are in");
const second = await (await again({})).json();
const dup = sql(`select id from "ScoreSheet" where "batchId"='${second.batchId}'`);
ok(sql(`select count(*) from "User" where email like 'paper-judge-%'`) === "2", "a judge with the same name is reused");
ok((await ctx.request.put(marksUrl(dup), { data: { marks: [1, 1, 1, 1] } })).status() === 409, "a second sheet for the same judge and team can't overwrite the first");
ok((await ctx.request.delete(`${BASE}/api/hackathons/paperhack0001/score-sheets/${batchId}`)).status() === 400, "a set with saved marks can't be deleted");
ok((await ctx.request.delete(`${BASE}/api/hackathons/paperhack0001/score-sheets/${second.batchId}`)).status() === 200, "an unused set can");

// Two admins saving the same judge and team at the same moment: one evaluation.
for (const t of [0, 1, 2]) for (const j of ["Judge 1", "Judge 2"]) await ctx.request.delete(marksUrl(sheet(j, TEAMS[t])));
ok(sql(`select count(*) from "Submission" where "hackathonId"='paperhack0001'`) === "0", "removing all marks takes the teams out of the ranking again");
ok(sql(`select count(*) from "StoredFile" where purpose='score-sheet'`) === "0", "and deletes the pictures");
await Promise.all(["Judge 1", "Judge 2", "Judge 1", "Judge 2"].map((j) => ctx.request.put(marksUrl(sheet(j, TEAMS[0])), { data: { marks: [5, 5, 5, 5] } })));
ok(sql(`select count(*)||'/'||(select count(*) from "Submission" where "teamId"='paperteam0') from "Evaluation" e join "Submission" s on s.id=e."submissionId" where s."teamId"='paperteam0'`) === "2/1", "saves at the same moment don't clash or double up");
await ctx.request.post(`${BASE}/api/hackathons/paperhack0001/results`, { data: { publish: true, finalistCount: 1, awards: [] } });
ok((await ctx.request.put(marksUrl(s1), { data: { marks: [1, 1, 1, 1] } })).status() === 400, "published results lock paper marks");

await browser.close();
if (errors.length) { fails++; console.log("Browser errors:\n" + errors.join("\n")); }
console.log(fails ? `\n${fails} FAILED` : "\nAll paper judging checks passed");
process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
