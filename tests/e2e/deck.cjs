/* Teams' PPTs: uploading in pieces over a bad connection, who may open one, the
 * limits, the deadline, and the optional storage bucket. Needs a freshly seeded
 * database. Starts its own second copy of the app on port 3101, connected to a
 * stand-in bucket on port 3997 that checks every request's signature. */
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const ROOT = path.join(__dirname, "..", "..");
const WITH_BUCKET = "http://localhost:3101";
const PIECE = 2 * 1024 * 1024;

/** A file with PowerPoint's fingerprints: the right first bytes, and the name of the part every .pptx has. */
const pptx = (size, marker = "ppt/presentation.xml") => {
  const b = crypto.randomBytes(size);
  Buffer.from("504b0304", "hex").copy(b);
  b.write(marker, size - 100);
  return b;
};

// ── A private bucket that speaks just enough S3, and refuses a wrong signature ──
const bucket = new Map();
const BUCKET = { BUCKET_ENDPOINT: "http://127.0.0.1:3997", BUCKET_REGION: "ap-southeast-1", BUCKET_NAME: "ppts", BUCKET_KEY_ID: "test-key", BUCKET_SECRET: "test-secret" };
let bucketBroken = false;
let refused = 0;
const hmac = (key, s) => crypto.createHmac("sha256", key).update(s).digest();
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
function signedRight(req, body) {
  const m = /^AWS4-HMAC-SHA256 Credential=test-key\/(\d{8})\/ap-southeast-1\/s3\/aws4_request, SignedHeaders=([^,]+), Signature=(\w+)$/.exec(req.headers.authorization ?? "");
  if (!m || req.headers["x-amz-content-sha256"] !== sha(body)) return false;
  const [, day, names, signature] = m;
  const url = new URL(req.url, "http://x");
  const query = [...url.searchParams].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).sort().join("&");
  const canonical = [req.method, url.pathname, query, ...names.split(";").map((n) => `${n}:${req.headers[n]}`), "", names, sha(body)].join("\n");
  const key = ["ap-southeast-1", "s3", "aws4_request"].reduce(hmac, hmac("AWS4test-secret", day));
  return hmac(key, ["AWS4-HMAC-SHA256", req.headers["x-amz-date"], `${day}/ap-southeast-1/s3/aws4_request`, sha(canonical)].join("\n")).toString("hex") === signature;
}
const standIn = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const send = (status, data = "") => { res.writeHead(status); res.end(data); };
  if (bucketBroken) return send(403, "over the limit");
  if (!signedRight(req, body)) { refused++; return send(403, "SignatureDoesNotMatch"); }
  const url = new URL(req.url, "http://x");
  const key = url.pathname.replace(/^\/ppts\//, "");
  if (req.method === "PUT") { bucket.set(key, body); return send(200); }
  if (req.method === "DELETE") { bucket.delete(key); return send(204); }
  if (!key) {
    // One key a page, so listing has to follow the pages.
    const all = [...bucket.keys()].filter((k) => k.startsWith(url.searchParams.get("prefix")));
    const at = Number((url.searchParams.get("continuation-token") ?? "p+0=").slice(2, -1));
    const more = at + 1 < all.length;
    return send(200, `<R><IsTruncated>${more}</IsTruncated>${all[at] ? `<Contents><Key>${all[at]}</Key></Contents>` : ""}${more ? `<NextContinuationToken>p+${at + 1}=</NextContinuationToken>` : ""}</R>`);
  }
  return bucket.has(key) ? send(200, bucket.get(key)) : send(404);
});

(async () => {
  const browser = await launch();
  const errors = [];
  let second;
  const signIn = async (who, base = BASE, viewport = { width: 1280, height: 900 }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${page.url()} ${m.text()}`); });
    await page.goto(`${base}/login`);
    await page.fill("#email", `${who}@hacknexus.dev`);
    await page.fill("#password", "Password123");
    await page.getByRole("button", { name: /^Sign in/ }).click();
    await page.waitForURL(/dashboard/);
    return { ctx, page, req: ctx.request };
  };
  try {
    sql(`delete from "RateLimit"`);
    const [team, event] = sql(`select t.id, t."hackathonId" from "Team" t join "Hackathon" h on h.id=t."hackathonId" where t.name='Byte Me' and h."submissionDeadline" > now()`).split("|");
    const other = sql(`select id from "Team" where name='Null Pointers' and "hackathonId"='${event}'`);
    const deckUrl = `${BASE}/api/teams/${team}/deck`;
    const pieces = () => Number(sql(`select count(*) from "StoredFile" where "deckId" is not null`));
    const lead = await signIn("participant1");
    const rival = await signIn("participant4");
    const admin = await signIn("admin");
    const judge = await signIn("judge1");
    const volunteer = await signIn("volunteer1");
    const start = (who, data, base = BASE, id = team) => who.req.post(`${base}/api/teams/${id}/deck`, { data });
    const put = (who, id, n, data, base = BASE) => who.req.put(`${base}/api/teams/${team}/deck/${id}/parts/${n}`, { data, headers: { "Content-Type": "application/octet-stream" } });
    const finish = (who, id, base = BASE) => who.req.post(`${base}/api/teams/${team}/deck/${id}`);

    // ── 1. Uploading on the page, with the connection dropping halfway ──
    const file = pptx(3 * PIECE + 12_345);
    const { page } = lead;
    await page.goto(`${BASE}/teams/${team}/submission`);
    await page.getByText("Nothing uploaded yet.").waitFor();
    const sent = [];
    let drops = 2;
    await page.route("**/deck/*/parts/*", (r) => {
      const n = r.request().url().split("/").pop();
      if (n === "1" && drops-- > 0) return r.abort("internetdisconnected");
      sent.push(n);
      return r.continue();
    });
    await page.getByLabel("PPT file").setInputFiles({ name: "Our pitch ✨.pptx", mimeType: "", buffer: file });
    await page.getByText("The connection dropped.").waitFor();
    await page.screenshot({ path: path.join(ART, "ppt-dropped.png") });
    await page.getByText("Our pitch ✨.pptx").and(page.locator("p")).waitFor({ timeout: 20_000 });
    errors.length = 0; // the dropped requests are the point
    ok(sent.join() === "0,1,2,3", `a dropped connection carries on by itself, without sending a piece twice (${sent.join()})`);
    await page.unroute("**/deck/*/parts/*");
    const opened = await lead.req.get(deckUrl);
    ok(opened.status() === 200 && (await opened.body()).equals(file), "the team gets back exactly the file it uploaded");
    const head = opened.headers();
    ok(/^attachment;/.test(head["content-disposition"]) && head["content-disposition"].includes(encodeURIComponent("Byte Me - Our pitch ✨.pptx")) && head["cache-control"] === "private, no-store", "it downloads under the team's name and is never cached or shown as a page");
    await page.screenshot({ path: path.join(ART, "ppt-team.png"), fullPage: true });

    // ── 2. Who may open it ──────────────────────────────────────────────
    const status = async (who) => (await who.req.get(deckUrl)).status();
    ok((await fetch(deckUrl)).status === 401, "signed out: refused");
    ok((await status(rival)) === 404, "another team can't open it, or tell that it exists");
    ok((await status(volunteer)) === 404, "volunteers can't open it");
    ok((await status(judge)) === 404, "judges can't open it while the project is a draft");
    ok((await status(admin)) === 200, "organisers can open it");
    const deckId = sql(`select id from "SlideDeck" where "teamId"='${team}'`);
    const piece = sql(`select id from "StoredFile" where "deckId"='${deckId}' and part=0`);
    ok((await rival.req.get(`${BASE}/api/files/${piece}`)).status() === 404, "another team can't open a single piece either");
    const good = { filename: "x.pptx", size: 10_000, uploadKey: "x" };
    const tries = [await start(rival, good), await put(rival, deckId, 0, Buffer.alloc(10)), await finish(rival, deckId), await rival.req.delete(deckUrl), await start(admin, good), await start(judge, good)];
    ok(tries.every((r) => r.status() === 404) && pieces() === 4, `only the team can change it ${tries.map((r) => r.status())}`);
    const rivalPage = await rival.ctx.newPage();
    await rivalPage.goto(`${BASE}/teams/${other}/submission`);
    ok(!(await rivalPage.content()).includes("Our pitch"), "another team's page doesn't mention it");
    sql(`update "Submission" set status='SUBMITTED', "submittedAt"=now() where "teamId"='${team}'`);
    ok((await status(judge)) === 200, "the event's judges can open it once the project is submitted");
    const slug = sql(`select slug from "Hackathon" where id='${event}'`);
    await judge.page.goto(`${BASE}/judge/h/${slug}/${team}`);
    ok(await judge.page.getByRole("link", { name: /Download PPT/ }).isVisible(), "judges find it on the team's page");
    sql(`delete from "EventStaff" where "hackathonId"='${event}' and "userId"=(select id from "User" where email='judge1@hacknexus.dev')`);
    ok((await status(judge)) === 404, "a judge of another event can't open it");

    await admin.page.goto(`${BASE}/admin/hackathons/${event}/submissions`);
    ok(await admin.page.getByText(/PPTs: 1 of \d+ teams/).isVisible() && await admin.page.getByRole("link", { name: "Download the PPT of Byte Me" }).isVisible(), "organisers see every team's PPT in one list");
    ok((await admin.page.getByText("No PPT yet").count()) >= 2, "and which teams have none");
    await admin.page.screenshot({ path: path.join(ART, "ppt-organiser.png"), fullPage: true });

    // ── 3. What is refused ──────────────────────────────────────────────
    const said = async (r) => `${r.status()} ${(await r.json()).error}`;
    ok(/^400 .*25 MB/.test(await said(await start(lead, { ...good, size: 25 * 1024 * 1024 + 1 }))), "a file over 25 MB is refused before anything is sent");
    ok(/^400 .*PowerPoint/.test(await said(await start(lead, { ...good, filename: "virus.exe" }))), "other kinds of file are refused by name");
    const upload = async (who, filename, data, base = BASE) => {
      const { id } = await (await start(who, { filename, size: data.length, uploadKey: crypto.randomUUID() }, base)).json();
      for (let i = 0; i * PIECE < data.length; i++) await put(who, id, i, data.subarray(i * PIECE, (i + 1) * PIECE), base);
      return finish(who, id, base);
    };
    ok(/^400 That isn't a PowerPoint/.test(await said(await upload(lead, "essay.pptx", pptx(50_000, "word/document.xml")))), "a Word file renamed to .pptx is refused");
    ok(/^400 That isn't a PowerPoint/.test(await said(await upload(lead, "page.pdf", Buffer.from("<html><script>alert(1)</script></html>")))), "a web page renamed to .pdf is refused");
    ok((await (await lead.req.get(deckUrl)).body()).equals(file) && pieces() === 4, "a refused file leaves the current PPT alone and takes no space");
    const half = await (await start(lead, { filename: "h.pptx", size: 2 * PIECE, uploadKey: "half" })).json();
    ok((await put(lead, half.id, 0, Buffer.alloc(100))).status() === 400, "an incomplete piece is refused");
    ok((await put(lead, half.id, 2, Buffer.alloc(100))).status() === 400, "a piece past the end is refused");
    await put(lead, half.id, 0, pptx(PIECE));
    ok(/^409 .*missing/.test(await said(await finish(lead, half.id))), "an upload can't finish with pieces missing");
    const again = await (await start(lead, { filename: "h.pptx", size: 2 * PIECE, uploadKey: "half" })).json();
    ok(again.id === half.id && again.have.join() === "0", "choosing the same file again carries on where it stopped");
    await start(lead, { ...good, uploadKey: "newer" });
    ok((await put(lead, half.id, 1, Buffer.alloc(PIECE))).status() === 409, "a newer upload by the team takes over from the older one");
    ok(pieces() === 4, "and frees its space");

    const next = Buffer.concat([Buffer.from("%PDF-1.7\n"), crypto.randomBytes(30_000)]);
    ok((await upload(lead, "Final.pptx", next)).status() === 200 && pieces() === 1, "a new PPT replaces the old one and frees its space");
    const pdf = await lead.req.get(deckUrl);
    ok(pdf.headers()["content-type"] === "application/pdf" && /Final\.pdf/.test(pdf.headers()["content-disposition"]), "a PDF named .pptx gets the name it needs to open");
    const old = Buffer.concat([Buffer.from("d0cf11e0a1b11ae1", "hex"), crypto.randomBytes(9000), Buffer.from("PowerPoint Document", "utf16le")]);
    ok((await upload(lead, "old.ppt", old)).status() === 200, "an old .ppt is accepted");

    sql(`insert into "StoredFile" (id,"ownerId",purpose,filename,"mimeType",size,data) select 'cfull0000000000000000001', id, 'document', 'f', 'x', 734000000, '' from "User" limit 1`);
    ok(/^400 .*no room/.test(await said(await start(lead, { ...good, uploadKey: "full" }))), "uploads stop before the database is full");
    sql(`delete from "StoredFile" where id='cfull0000000000000000001'`);

    // ── 4. The deadline ─────────────────────────────────────────────────
    const deadline = sql(`select "submissionDeadline" from "Hackathon" where id='${event}'`);
    const late = pptx(20_000);
    const begun = await (await start(lead, { filename: "late.pptx", size: late.length, uploadKey: "late" })).json();
    sql(`update "Hackathon" set "submissionDeadline"=(now() at time zone 'utc') - interval '2 minutes' where id='${event}'`);
    ok(/^400 .*deadline/.test(await said(await start(lead, good))) && (await lead.req.delete(deckUrl)).status() === 400, "after the deadline a team can't upload, replace or remove");
    sql(`update "Hackathon" set "submissionDeadline"=(now() at time zone 'utc') - interval '11 minutes' where id='${event}'`);
    ok((await put(lead, begun.id, 0, late)).status() === 400, "an upload can't drag on for more than 10 minutes past it");
    sql(`update "Hackathon" set "submissionDeadline"=(now() at time zone 'utc') - interval '2 minutes' where id='${event}'`);
    ok((await put(lead, begun.id, 0, late)).status() === 200 && (await finish(lead, begun.id)).status() === 200, "an upload that began in time may finish just after it");
    ok((await status(lead)) === 200, "the team can still open its PPT afterwards");
    await page.goto(`${BASE}/teams/${team}/submission`);
    ok(await page.getByText("late.pptx").isVisible() && !(await page.getByRole("button", { name: "Replace PPT" }).isVisible()), "the page shows it without a way to change it");
    sql(`update "Hackathon" set "submissionDeadline"='${deadline}' where id='${event}'`);

    // ── 5. With a storage bucket ────────────────────────────────────────
    await new Promise((r) => standIn.listen(3997, "127.0.0.1", r));
    second = spawn("node", [path.join(ROOT, "node_modules/next/dist/bin/next"), "start"], { cwd: ROOT, env: { ...process.env, ...BUCKET, PORT: "3101", APP_URL: WITH_BUCKET }, stdio: ["ignore", "ignore", fs.openSync(path.join(ART, "ppt-bucket-server.log"), "w")] });
    for (let i = 0; i < 60 && !(await fetch(`${WITH_BUCKET}/offline`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 500));
    sql(`delete from "RateLimit"`);
    // Same address, other port: the sessions from above work here too.
    const inBucket = pptx(PIECE + 5000);
    ok((await upload(lead, "big.pptx", inBucket, WITH_BUCKET)).status() === 200 && bucket.size === 2 && refused === 0, "with a bucket, pieces go there, correctly signed");
    ok(sql(`select sum(octet_length(data)) from "StoredFile" where "deckId" is not null`) === "0", "and take no room in the database");
    const bucketDeck = `${WITH_BUCKET}/api/teams/${team}/deck`;
    ok((await (await lead.req.get(bucketDeck)).body()).equals(inBucket), "the team gets back exactly the file it uploaded");
    ok((await rival.req.get(bucketDeck)).status() === 404, "another team still can't open it");
    const first = sql(`select id from "StoredFile" where "deckId" is not null and part=0`);
    ok((await (await admin.req.get(`${WITH_BUCKET}/api/files/${first}`)).body()).equals(inBucket.subarray(0, PIECE)), "backups can still copy it");
    await admin.page.goto(`${WITH_BUCKET}/admin/hackathons/${event}/submissions`);
    ok(await admin.page.getByText(/of 4608\.0 MB, in the storage bucket/).isVisible() && !(await admin.page.getByText(/isn't answering/).isVisible()), "organisers see the room left");

    bucketBroken = true;
    ok((await upload(lead, "saved.pptx", inBucket, WITH_BUCKET)).status() === 200 && (await (await lead.req.get(bucketDeck)).body()).equals(inBucket), "if the bucket stops working, the database takes over");
    await admin.page.reload();
    ok(await admin.page.getByText(/isn't answering/).isVisible(), "and organisers are told");
    bucketBroken = false;
    ok(bucket.size === 2, "files the bucket couldn't delete stay behind for now");
    await fetch(`${WITH_BUCKET}/api/cron/reminders`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    ok(bucket.size === 0, "and the daily tidy-up removes them");
    await upload(lead, "last.pptx", inBucket, WITH_BUCKET);
    ok(bucket.size === 2 && (await lead.req.delete(bucketDeck)).status() === 200 && bucket.size === 0 && pieces() === 0, "removing a PPT frees its space everywhere");

    ok(errors.length === 0, `no errors in the browser ${errors.slice(0, 3).join(" ")}`);
  } catch (e) {
    fails++;
    console.log("FAIL", e.stack);
  } finally {
    await browser.close();
    second?.kill("SIGKILL");
    standIn.close();
  }
  console.log(fails ? `\n${fails} failed` : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
