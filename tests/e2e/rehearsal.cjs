/* Runs live-rehearsal.js in a real browser tab against E2E_BASE_URL (default: local).
 * REHEARSAL_NO_DEMO=1 leaves out the seeded demo staff, like a run on the live site.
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
  const demo = { demoPassword: "Password123", judgeEmail: "judge1@hacknexus.dev", volunteerEmail: "volunteer1@hacknexus.dev", mentorEmail: "mentor1@hacknexus.dev", sponsorEmail: "sponsor1@hacknexus.dev", sponsorId };
  const run = page.evaluate((o) => window.hnxRehearsal(o), process.env.REHEARSAL_NO_DEMO ? {} : demo);
  // The script asks for the admin password in the page.
  await page.locator("dialog input[type=password]").fill("Password123");
  await page.getByRole("button", { name: "Start rehearsal" }).click();
  const res = await run;
  for (const l of res.log) console.log(l);
  console.log("\ncreated:", JSON.stringify(res.created));
  await browser.close();
  if (!res.ok) { console.log(`\n${res.failures.length} FAILED`); process.exitCode = 1; } else console.log("\nALL PASSED");
})().catch((e) => { console.error(e); process.exit(1); });
