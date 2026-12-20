/* Runs live-rehearsal.js in a real browser tab against E2E_BASE_URL (default: local).
 * Sponsor: pass REHEARSAL_SPONSOR_ID, or it uses the demo seed's sponsor via psql when DATABASE_URL is set. */
(async () => {
  const fs = require("fs");
  const path = require("path");
  const { BASE, launch, sql } = require("./_helpers.cjs");
  const src = fs.readFileSync(path.join(__dirname, "live-rehearsal.js"), "utf8");
  const sponsorId = process.env.REHEARSAL_SPONSOR_ID ||
    sql(`select "sponsorId" from "User" where email='sponsor1@hacknexus.dev'`) || null;
  const browser = await launch();
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/`);
  await page.addScriptTag({ content: src });
  const res = await page.evaluate((sponsorId) => window.hnxRehearsal({ sponsorId }), sponsorId);
  for (const l of res.log) console.log(l);
  console.log("\ncreated:", JSON.stringify(res.created));
  await browser.close();
  if (!res.ok) { console.log(`\n${res.failures.length} FAILED`); process.exitCode = 1; } else console.log("\nALL PASSED");
})().catch((e) => { console.error(e); process.exit(1); });
