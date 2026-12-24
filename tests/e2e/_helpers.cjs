/* Shared setup for the end-to-end suites. Run against a server started with
 * `npm run build && npm start` and a freshly seeded database (`npm run db:seed`). */
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const BASE = (process.env.E2E_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const ART = process.env.E2E_ARTIFACTS || path.join(os.tmpdir(), "hacknexus-e2e");
fs.mkdirSync(path.join(ART, "shots"), { recursive: true });

// psql doesn't understand Prisma's extra URL options (?schema=..., ?pgbouncer=...).
const DB_URL = (process.env.DATABASE_URL || "").split("?")[0];
if (!DB_URL) throw new Error("Set DATABASE_URL so the tests can read test data.");

/** Runs one SQL query and returns its text output (psql -At). */
function sql(query) {
  return execFileSync("psql", [DB_URL, "-At", "-c", query]).toString().trim();
}

/** Starts Chromium. Set PW_EXECUTABLE_PATH to use a browser that's already installed. */
async function launch() {
  const browser = await chromium.launch(process.env.PW_EXECUTABLE_PATH ? { executablePath: process.env.PW_EXECUTABLE_PATH } : {});
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const ctx = await newContext(...args);
    ctx.on("page", settleAfterLoading);
    return ctx;
  };
  return browser;
}

/** Pages stream in: just after loading, parts of them still sit in a hidden <div id="S:…">, or are there twice.
 * Makes goto and reload wait until those parts are in place, so a check never looks too early. */
function settleAfterLoading(page) {
  for (const name of ["goto", "reload"]) {
    const load = page[name].bind(page);
    page[name] = async (...args) => {
      const response = await load(...args);
      // A page that moves on by itself (a redirect) ends the wait early, which is fine.
      await page.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'), null, { timeout: 10_000 }).catch(() => {});
      return response;
    };
  }
}

/** Console noise the suites cause on purpose (a hidden draft's 404, an invalid sign-up's 400). */
function isExpectedConsoleError(text) {
  return /Failed to load resource: the server responded with a status of 4\d\d/.test(text);
}

module.exports = { BASE, ART, sql, launch, isExpectedConsoleError };
