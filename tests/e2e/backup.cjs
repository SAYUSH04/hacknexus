/* Full backups: saving to a folder from the Backups page, loading the copy into a
 * second, empty site at /restore, and who is refused. Needs a freshly seeded
 * database, the app built, and the server started with RESTORE_KEY set.
 * Starts its own spare site on port 3100 with its own database, and drops it afterwards. */
const fs = require("fs");
const path = require("path");
const { spawn, execFileSync } = require("child_process");
const { BASE, ART, sql, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const KEY = process.env.RESTORE_KEY;
if (!KEY) throw new Error("Set RESTORE_KEY to the same value the server has.");
const ROOT = path.join(__dirname, "..", "..");
const SPARE = "http://localhost:3100";
const MAIN_DB = process.env.DATABASE_URL.split("?")[0];
const SPARE_DB = MAIN_DB.replace(/\/[^/]+$/, "/hnx_backup_test");
const psql = (db, q) => execFileSync("psql", [db, "-At", "-c", q], { maxBuffer: 1 << 28 }).toString().trim();
const PASSWORD = "Password123";

// Every row of every table as text, except what a backup leaves out on purpose.
const tables = sql(`select tablename from pg_tables where schemaname='public' and tablename not in ('_prisma_migrations','RateLimit','PasswordResetToken') order by 1`).split("\n");
const fingerprint = (db, t, skip = "") => psql(db, `select count(*) || ' ' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '') from "${t}" x ${skip}`);

/** Next's polite shutdown waits for open connections, sometimes for minutes, so don't ask politely. */
const stop = (child) => new Promise((done) => {
  if (child.exitCode !== null || child.signalCode !== null) return done();
  child.once("exit", done);
  child.kill("SIGKILL");
});

/** Stands in for the folder picker, which a test can't click: files land in window.__saved. */
const fakeFolder = () => {
  window.__saved = {};
  const folder = (prefix, name) => ({
    name,
    getDirectoryHandle: async (n) => folder(`${prefix}${n}/`, n),
    getFileHandle: async (n) => ({
      createWritable: async () => {
        if (window.__locked === prefix + n) throw new Error("The file is open in another program.");
        let data;
        return { write: async (d) => { data = d; }, close: async () => { window.__saved[prefix + n] = data; } };
      },
    }),
  });
  window.showDirectoryPicker = async () => folder("", "HackNexus backups");
};

(async () => {
  const work = fs.mkdtempSync("/tmp/hnx-backup-");
  let spare;
  const browser = await launch();
  const errors = [];
  const watch = (p) => {
    p.on("pageerror", (e) => errors.push(`[pageerror] ${p.url()} ${e.message}`));
    p.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(`[console] ${p.url()} ${m.text()}`); });
  };
  const login = async (page, base, email) => {
    await page.goto(`${base}/login`);
    await page.fill("#email", email);
    await page.fill("#password", PASSWORD);
    await page.getByRole("button", { name: /^Sign in/ }).click();
    await page.waitForURL(/dashboard/);
  };
  try {
    // A real upload with every byte value, and text that breaks careless copying.
    const bytes = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from(Array.from({ length: 70_000 }, (_, i) => i % 256))]);
    const owner = sql(`select id from "User" where email='participant1@hacknexus.dev'`);
    sql(`insert into "StoredFile" (id,"ownerId",purpose,filename,"mimeType",size,data) values ('cbackuptestfile0000000001','${owner}','document','a.pdf','application/pdf',${bytes.length}, decode('${bytes.toString("base64")}','base64'))`);
    // A team's PPT is kept in pieces that point at it.
    sql(`insert into "SlideDeck" (id,"teamId","uploadedById",filename,size,"mimeType","uploadKey","finishedAt") select 'cbackuptestdeck0000000001', id, '${owner}', 'pitch.pdf', ${bytes.length}, 'application/pdf', 'k', now() from "Team" where name='Byte Me'`);
    sql(`insert into "StoredFile" (id,"ownerId",purpose,filename,"mimeType",size,data,"deckId",part) select 'cbackuptestpart0000000001', "ownerId", 'deck', 'part-0', 'application/octet-stream', size, data, 'cbackuptestdeck0000000001', 0 from "StoredFile" where id='cbackuptestfile0000000001'`);
    sql(`update "User" set bio = E'नमस्ते 🎉 "quotes" \\\\ back\\nline', skills = array['a,b','{c}','"d"'] where id='${owner}'`);

    // ── 1. Saving copies ───────────────────────────────────────────────
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    watch(page);
    await page.addInitScript(fakeFolder);
    await page.clock.install();
    await login(page, BASE, "admin@hacknexus.dev");
    await page.goto(`${BASE}/admin/backups`);
    await page.screenshot({ path: path.join(ART, "backups-start.png") });
    await page.fill("#backup-password", "not-the-password1");
    await page.getByRole("button", { name: /Pick a folder/ }).click();
    await page.getByRole("alert").filter({ hasText: "password is incorrect" }).waitFor();
    ok(Object.keys(await page.evaluate(() => window.__saved)).length === 0, "a wrong password saves nothing");

    await page.fill("#backup-password", PASSWORD);
    await page.getByRole("button", { name: /Pick a folder/ }).click();
    await page.getByText("Saving a copy every 10 minutes").waitFor();
    const names = () => page.evaluate(() => Object.keys(window.__saved));
    let saved = await names();
    ok(saved.filter((n) => /^hacknexus-\d{8}-\d{6}\.hnx$/.test(n)).length === 1, "starting saves a full copy at once");
    ok(saved.includes("uploads/cbackuptestfile0000000001.hnx"), "uploaded files are saved too");
    ok(saved.includes("nexus-hack-winter.xlsx"), "each event also gets a plain Excel file");

    const before = Object.fromEntries(tables.map((t) => [t, null]));
    await page.evaluate(() => { window.__locked = "nexus-hack-winter.xlsx"; });
    await page.clock.fastForward("10:05");
    await page.waitForFunction(() => Object.keys(window.__saved).filter((n) => /^hacknexus-/.test(n)).length === 2);
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="Recent copies"] li').length === 2);
    saved = await names();
    ok(saved.some((n) => /^nexus-hack-winter-\d+-\d+\.xlsx$/.test(n)), "an Excel file that's open doesn't stop the next copy");

    await ctx.setOffline(true);
    await page.clock.fastForward("10:05");
    await page.getByRole("alert").filter({ hasText: "Trying again every minute" }).waitFor();
    ok(true, "losing the internet shows a warning");
    errors.length = 0; // failed requests while offline are the point
    await ctx.setOffline(false);
    for (const t of tables) before[t] = fingerprint(MAIN_DB, t);
    await page.clock.fastForward("01:05");
    await page.waitForFunction(() => Object.keys(window.__saved).filter((n) => /^hacknexus-/.test(n)).length === 3);
    await page.getByRole("alert").filter({ hasText: "Trying again" }).waitFor({ state: "detached" });
    ok(true, "copies start again by themselves when the internet is back");
    ok(sql(`select count(*) from "AuditLog" where action='export.full_backup'`) === "1", "repeated copies are logged once an hour, not every time");
    await page.screenshot({ path: path.join(ART, "backups-running.png") });

    const out = await page.evaluate(() => Object.entries(window.__saved).map(([n, d]) => { let s = ""; for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192)); return [n, btoa(s)]; }));
    const folder = path.join(work, "HackNexus backups");
    fs.mkdirSync(path.join(folder, "uploads"), { recursive: true });
    for (const [n, d] of out) fs.writeFileSync(path.join(folder, n), Buffer.from(d, "base64"));
    const raw = Buffer.concat(fs.readdirSync(folder).filter((n) => n.endsWith(".hnx")).map((n) => fs.readFileSync(path.join(folder, n))));
    ok(!raw.includes("hacknexus.dev") && !/\$2[aby]\$/.test(raw.toString("latin1")), "backup files are unreadable without the password");

    await page.getByRole("button", { name: "Stop" }).click();
    await page.fill("#backup-password", PASSWORD);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download one copy" }).click()]);
    const single = path.join(work, dl.suggestedFilename());
    await dl.saveAs(single);
    ok(fs.statSync(single).size > bytes.length, "one download holds the data and the uploads");

    // ── 2. Who is refused ──────────────────────────────────────────────
    const req = ctx.request;
    ok((await req.get(`${BASE}/api/restore`, { headers: { "x-restore-key": "wrong" } })).status() === 401, "an admin without the restore key can't restore");
    ok((await req.post(`${BASE}/api/admin/backup`, { data: {} })).status() === 400, "a signed-in admin still needs their password for a full copy");

    // ── 3. A spare site, empty, with its own database ──────────────────
    psql(MAIN_DB, `drop database if exists hnx_backup_test`);
    psql(MAIN_DB, `create database hnx_backup_test`);
    const env = { ...process.env, DATABASE_URL: SPARE_DB, DIRECT_URL: SPARE_DB, PORT: "3100", BACKUP_SITE: "separate", RESTORE_KEY: "spare-site-restore-key-123", AUTH_SECRET: "a-different-secret-from-the-main-site-0123456789" };
    execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: ROOT, env, stdio: "ignore" });
    spare = spawn("node", [path.join(ROOT, "node_modules/next/dist/bin/next"), "start"], { cwd: ROOT, env, stdio: "ignore" });
    for (let i = 0; i < 60; i++) {
      if (await fetch(`${SPARE}/offline`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    const sctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const sp = await sctx.newPage();
    watch(sp);
    const open = async (input, target, { key = env.RESTORE_KEY, password = PASSWORD } = {}) => {
      await sp.goto(`${SPARE}/restore`);
      await sp.fill("#restore-key", key);
      await sp.getByLabel(input, { exact: true }).setInputFiles(target);
      await sp.fill("#backup-password", password);
      await sp.getByRole("button", { name: "Check this backup" }).click();
    };
    await open("Backup folder", folder, { password: "WrongPass123" });
    await sp.getByRole("alert").filter({ hasText: "Wrong password" }).waitFor();
    ok(true, "a wrong password can't open the backup");
    await open("Backup folder", folder, { key: "not-the-key" });
    await sp.getByRole("alert").filter({ hasText: "restore key is wrong" }).waitFor();
    ok(psql(SPARE_DB, `select count(*) from "User"`) === "0", "a wrong key changes nothing");

    await open("Backup folder", folder);
    await sp.getByText("Nothing yet.").waitFor();
    ok(await sp.getByRole("button", { name: /Replace this site/ }).isDisabled(), "nothing happens until REPLACE is typed");
    await sp.fill("#confirm", "REPLACE");
    await sp.screenshot({ path: path.join(ART, "restore-check.png") });
    await sp.getByRole("button", { name: /Replace this site/ }).click();
    await sp.getByText("The backup is loaded").waitFor({ timeout: 30_000 });
    ok(!(await sp.getByText(/missing/).isVisible()), "no uploaded files are missing");

    const compare = (label) => {
      const differ = tables.filter((t) => fingerprint(SPARE_DB, t, t === "AuditLog" ? `where action <> 'system.restore'` : "") !== before[t]);
      ok(tables.length > 35 && !differ.length, `${label}: all ${tables.length} tables match the original, byte for byte ${differ.join(", ")}`);
    };
    compare("folder restore");

    await login(sp, SPARE, "admin@hacknexus.dev");
    ok(await sp.getByText("Spare site with its own copy").isVisible(), "people sign in with their usual password, and the site says it's the spare");
    const f = await sctx.request.get(`${SPARE}/api/files/cbackuptestfile0000000001`);
    const ppt = await sctx.request.get(`${SPARE}/api/teams/${psql(SPARE_DB, `select "teamId" from "SlideDeck"`)}/deck`);
    ok(ppt.ok() && (await ppt.body()).equals(bytes), "a team's PPT opens on the spare site");
    ok(f.ok() && (await f.body()).equals(bytes), "an uploaded file opens on the spare site, unchanged");
    await sp.goto(`${SPARE}/admin/hackathons`);
    ok(await sp.getByText(sql(`select title from "Hackathon" where slug='nexus-hack-winter'`)).first().isVisible(), "events are there");

    // ── 4. Loading over existing data ─────────────────────────────────
    await open("Backup file", single);
    await sp.getByText("This site has changes made after the backup").waitFor();
    ok(true, "warns before newer data is replaced");
    const users = psql(SPARE_DB, `select count(*) from "User"`);
    const post = (data) => sctx.request.post(`${SPARE}/api/restore`, { headers: { "x-restore-key": env.RESTORE_KEY }, data });
    const gz = (o) => require("zlib").gzipSync(JSON.stringify(o));
    ok((await post(gz({ format: 1, migration: "99990101000000_future", files: [], tables: { User: [{ role: "ADMIN", isActive: true }] } }))).status() === 409, "a backup from a newer version is refused");
    ok((await post(gz({ format: 1, migration: "0", files: [], tables: { User: [{ id: "x", role: "ADMIN", isActive: true }] } }))).status() >= 400, "a broken backup is refused");
    ok(psql(SPARE_DB, `select count(*) from "User"`) === users, "a refused backup leaves the old data in place");
    await sp.fill("#confirm", "REPLACE");
    await sp.getByRole("button", { name: /Replace this site/ }).click();
    await sp.getByText("The backup is loaded").waitFor({ timeout: 30_000 });
    compare("single-file restore");

    // A site without the key has no restore door at all.
    await sctx.close();
    await stop(spare);
    spare = spawn("node", [path.join(ROOT, "node_modules/next/dist/bin/next"), "start"], { cwd: ROOT, env: { ...env, RESTORE_KEY: "" }, stdio: "ignore" });
    for (let i = 0; i < 60; i++) {
      if (await fetch(`${SPARE}/offline`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    ok((await fetch(`${SPARE}/api/restore`)).status === 404 && (await fetch(`${SPARE}/restore`)).status === 404, "without RESTORE_KEY, restoring doesn't exist");
  } finally {
    await browser.close();
    if (spare) await stop(spare);
    psql(MAIN_DB, `drop database if exists hnx_backup_test with (force)`);
    fs.rmSync(work, { recursive: true, force: true });
  }
  console.log(errors.length ? `\n${errors.length} browser errors:\n${errors.join("\n")}` : "\nno browser errors");
  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails || errors.length ? 1 : 0);
})();
