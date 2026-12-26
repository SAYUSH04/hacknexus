/* An organiser's own certificate design: uploading it, placing the name, who may
 * touch it, and that certificates never stop working. Needs a freshly seeded
 * database, whose finished event already has certificates. */
const fs = require("fs");
const path = require("path");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const shot = (name) => path.join(ART, "shots", `${name}.png`);

/** The text on a PDF's pages, with where it is: 0 to 1 from the top left. */
async function read(bytes) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const { width, height } = page.getViewport({ scale: 1 });
  const items = (await page.getTextContent()).items.filter((i) => i.str.trim()).map((i) => ({ text: i.str, x: (i.transform[4] + i.width / 2) / width, y: 1 - i.transform[5] / height, w: i.width / width }));
  await task.destroy();
  return { width, height, items, text: items.map((i) => i.text).join(" ") };
}

(async () => {
  const browser = await launch();
  const errors = [];
  const signIn = async (who, viewport = { width: 1360, height: 1000 }) => {
    const ctx = await browser.newContext({ viewport, acceptDownloads: true });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`[pageerror] ${page.url()} ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${page.url()} ${m.text()}`); });
    await page.goto(`${BASE}/login`);
    await page.fill("#email", `${who}@hacknexus.dev`);
    await page.fill("#password", "Password123");
    await page.getByRole("button", { name: /^Sign in/ }).click();
    await page.waitForURL(/dashboard/);
    return { ctx, page, req: ctx.request };
  };
  try {
    const cert = (type) => {
      const [code, name, title, email, H] = sql(`select c.code, u.name, c.title, u.email, c."hackathonId" from "Certificate" c join "User" u on u.id=c."userId" where c.type='${type}' and c."revokedAt" is null order by c.code limit 1`).split("|");
      return { code, name, title, who: email.split("@")[0], H };
    };
    const part = cert("PARTICIPATION"), win = cert("WINNER"), H = part.H;
    const API = `${BASE}/api/hackathons/${H}/certificate-template`;
    const admin = await signIn("admin");
    const a = admin.page;
    const pdfOf = async (c, who = admin) => { const r = await who.req.get(`${BASE}/api/certificates/${c.code}/pdf`); return { status: r.status(), type: r.headers()["content-type"], ...(r.ok() ? await read(await r.body()) : {}) }; };

    // ── 1. Without a design, nothing changes ───────────────────────────
    const before = await pdfOf(part);
    ok(before.width === 842 && before.text.includes("CERTIFICATE OF PARTICIPATION") && before.text.includes(part.name), "without a design, certificates use HackNexus' own");

    // ── 2. Upload a PDF design ─────────────────────────────────────────
    const design = async (title, w = 1123, h = 794) => {
      const pdf = await PDFDocument.create();
      const p = pdf.addPage([w, h]);
      const f = await pdf.embedFont(StandardFonts.HelveticaBold);
      p.drawRectangle({ x: 0, y: 0, width: w, height: h, color: rgb(0.93, 0.94, 1) });
      p.drawRectangle({ x: 30, y: 30, width: w - 60, height: h - 60, borderColor: rgb(0.2, 0.25, 0.7), borderWidth: 6 });
      p.drawText(title, { x: (w - f.widthOfTextAtSize(title, 40)) / 2, y: h * 0.75, size: 40, font: f, color: rgb(0.2, 0.25, 0.7) });
      p.drawLine({ start: { x: w * 0.2, y: h * 0.47 }, end: { x: w * 0.8, y: h * 0.47 }, thickness: 2 });
      pdf.addPage([200, 200]);
      return Buffer.from(await pdf.save());
    };
    const file = (name, buffer) => ({ name, mimeType: "application/octet-stream", buffer });
    await a.goto(`${BASE}/admin/hackathons/${H}/certificates`);
    const section = (n) => a.getByRole("region", { name: `${n} design` });
    const P = section("Participation"), W = section("Finalists and winners");
    await P.locator('input[type="file"]').setInputFiles(file("design.pptx", Buffer.from("PK")));
    await a.getByText("Save the design as a PDF first").waitFor();
    ok(true, "a PowerPoint file is answered with how to save it as a PDF");
    await P.locator('input[type="file"]').setInputFiles(file("broken.pdf", Buffer.from("%PDF-nope")));
    await a.getByText("This file couldn't be opened").waitFor();
    ok(sql(`select count(*) from "CertificateTemplate"`) === "0", "a broken file is refused and saves nothing");
    await P.locator('input[type="file"]').setInputFiles(file("design.pdf", await design("CERTIFICATE OF PARTICIPATION")));
    const name = P.getByRole("button", { name: /^Name\. Drag/ });
    await name.waitFor({ timeout: 30_000 });
    const [w, h, mime] = sql(`select t.width, t.height, f."mimeType" from "CertificateTemplate" t join "StoredFile" f on f.id=t."fileId"`).split("|");
    ok(w === "3000" && Math.abs(h - 3000 * 794 / 1123) < 2 && mime === "image/jpeg", `a PDF's first page becomes the design (${w}x${h} ${mime})`);
    ok(await P.locator("img").evaluate(async (i) => { await i.decode(); return i.naturalWidth; }) === 3000, "the organiser sees it");

    // ── 3. Place the name ──────────────────────────────────────────────
    const stage = await P.locator("img").boundingBox();
    const from = await name.boundingBox();
    await a.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2);
    await a.mouse.down();
    await a.mouse.move(from.x + from.width / 2 + 60, from.y + from.height / 2 + 30, { steps: 4 });
    await a.mouse.move(stage.x + stage.width * 0.6 + 20, stage.y + stage.height * 0.4, { steps: 4 });
    await a.mouse.up();
    await name.press("ArrowDown");
    ok(await a.getByText("isn't saved yet").isVisible(), "the page says the placement isn't saved yet");
    await P.getByLabel("Try a name").fill("Muhammed Shahabudheen Kunnathupeedikakkal Abdurahman");
    const [dl] = await Promise.all([a.waitForEvent("download"), P.getByRole("button", { name: "Save and test" }).click()]);
    const test = await read(fs.readFileSync(await dl.path()));
    const long = test.items.find((i) => i.text.startsWith("Muhammed"));
    ok(long && long.w <= 0.705 && Math.abs(long.x - 0.6) < 0.01, `a long name shrinks to fit (${long && long.w.toFixed(2)} of the page)`);
    ok(test.text.includes("HNX-TEST-0000"), "the test certificate can't be taken for a real one");
    const layout = JSON.parse(sql(`select layout from "CertificateTemplate"`));
    ok(Math.abs(layout.name.x - 0.6) < 0.005 && Math.abs(layout.name.y - 0.405) < 0.005, `dragging and arrow keys place the name (${layout.name.x}, ${layout.name.y})`);

    // ── 4. Certificates already issued ─────────────────────────────────
    const mine = await signIn(part.who);
    const got = await pdfOf(part, mine);
    const n = got.items?.find((i) => i.text === part.name);
    // The baseline sits a third of the text's size (38 of 595) under the middle.
    ok(got.type === "application/pdf" && n && Math.abs(n.x - 0.6) < 0.01 && Math.abs(n.y - (0.405 + (38 * 0.34) / 595.3)) < 0.01, "a participant's certificate has their name where it was placed");
    ok(got.text?.includes(part.code) && !got.text.includes("This certifies that"), "with its own ID, and nothing of HackNexus' design");
    ok((await pdfOf(win)).text.includes("CERTIFICATE OF ACHIEVEMENT"), "winners keep HackNexus' design until they get one");

    // ── 5. Winners' design, from a portrait picture ────────────────────
    const png = Buffer.from((await a.evaluate(() => { const c = document.createElement("canvas"); c.width = 1240; c.height = 1754; const x = c.getContext("2d"); x.fillStyle = "#fff4d6"; x.fillRect(0, 0, 1240, 1754); return c.toDataURL("image/png"); })).split(",")[1], "base64");
    await W.locator('input[type="file"]').setInputFiles(file("winner.png", png));
    await W.getByRole("button", { name: /^Award\. Drag/ }).waitFor({ timeout: 30_000 });
    const award = await pdfOf(win);
    ok(award.height > award.width && award.text.includes(win.name) && award.text.includes(win.title), `a winner's certificate has the name and "${win.title}"`);
    await a.screenshot({ path: shot("certificate-designs"), fullPage: true });
    await W.getByLabel(/Print the QR code/).uncheck();
    await W.getByRole("button", { name: "Save placement" }).click();
    await a.getByText("Placement saved").last().waitFor();
    ok(!(await pdfOf(win)).text.includes(win.code), "the QR code can be left out");

    // ── 6. A corrected design keeps the placement, and frees the old file ──
    const oldFile = sql(`select "fileId" from "CertificateTemplate" where kind='PARTICIPATION'`);
    await P.locator('input[type="file"]').setInputFiles(file("design2.pdf", await design("PARTICIPATION, CORRECTED")));
    await a.waitForFunction((id) => !document.querySelector(`img[src$="${id}"]`), oldFile, { timeout: 30_000 });
    ok(JSON.parse(sql(`select layout from "CertificateTemplate" where kind='PARTICIPATION'`)).name.x === layout.name.x, "replacing the design keeps the placement");
    ok(sql(`select count(*) from "StoredFile" where purpose='certificate'`) === "2", "and deletes the old picture");

    // ── 7. Who may touch it ────────────────────────────────────────────
    const fileId = sql(`select "fileId" from "CertificateTemplate" where kind='PARTICIPATION'`);
    const tries = [await mine.req.get(`${API}?kind=PARTICIPATION`), await mine.req.post(API, { multipart: { kind: "PARTICIPATION" } }), await mine.req.patch(API, { data: {} }), await mine.req.delete(API, { data: { kind: "PARTICIPATION" } })].map((r) => r.status());
    ok(tries.every((s) => s === 403), `a participant can't open, change or remove a design (${tries})`);
    ok((await mine.req.get(`${BASE}/api/files/${fileId}`)).status() === 404, "nor open the empty design to fill in themselves");
    const post = async (buffer) => (await admin.req.post(API, { multipart: { kind: "PARTICIPATION", file: { name: "x.jpg", mimeType: "image/jpeg", buffer } } })).status();
    const bad = [await post(Buffer.from("<script>")), await post(png), await post(Buffer.from("ffd8ffe000104a46", "hex")), (await admin.req.patch(API, { data: { kind: "PARTICIPATION", layout: { name: { x: 9 } } } })).status()];
    ok(bad.every((s) => s === 400), `the server refuses what isn't a JPEG, and a placement off the page (${bad})`);

    // ── 8. Certificates never stop working ─────────────────────────────
    sql(`update "StoredFile" set data=''::bytea where id='${fileId}'`);
    ok((await pdfOf(part)).text?.includes("This certifies that"), "a design whose picture is missing (mid-restore) falls back to HackNexus' design");
    sql(`update "StoredFile" set data=decode(repeat('00', size), 'hex') where id='${fileId}'`);
    ok((await pdfOf(part)).text?.includes("This certifies that"), "so does a damaged one");
    sql(`update "User" set name='Łucja Śmith' where name='${part.name.replace(/'/g, "''")}'`);
    const odd = await admin.req.get(`${BASE}/api/certificates/${part.code}/pdf`);
    ok(odd.status() === 400 && /Łucja/.test((await odd.json()).error), "a name the lettering can't show gets a clear answer, not a certificate with letters missing");
    sql(`update "User" set name='${part.name.replace(/'/g, "''")}' where name='Łucja Śmith'`);

    a.once("dialog", (d) => d.accept());
    await P.getByRole("button", { name: "Remove design" }).click();
    await a.getByText("Design removed").waitFor();
    ok((await pdfOf(part)).text.includes("This certifies that") && sql(`select count(*) from "StoredFile" where purpose='certificate'`) === "1", "removing the design brings HackNexus' own back");

    const phone = await signIn("admin", { width: 390, height: 844 });
    await phone.page.goto(`${BASE}/admin/hackathons/${H}/certificates`);
    await phone.page.getByRole("button", { name: /^Award\. Drag/ }).waitFor();
    ok(await phone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "the page fits a phone");
    ok(errors.length === 0, `no page errors ${[...new Set(errors)].join(" | ")}`);
  } finally {
    await browser.close();
  }
  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
