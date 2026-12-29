/* Security suite: can anyone reach data that isn't theirs?
 * Signs in over HTTP (no browser), then tries every door from the wrong side:
 * signed out, as another team, as the wrong role. Needs a freshly seeded database. */
const fs = require("fs");
const path = require("path");
const { BASE, ART, sql } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const ROOT = path.join(__dirname, "..", "..");
const NOWHERE = "cnothing0000000000000000a";

/** A tiny HTTP client with its own cookie jar. */
class Client {
  constructor() { this.jar = new Map(); }
  async req(method, url, { data, form, headers = {}, multipart } = {}) {
    const res = await fetch(url.startsWith("http") ? url : BASE + url, {
      method,
      redirect: "manual",
      headers: {
        ...(this.jar.size ? { cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
        ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: multipart ?? (form ? new URLSearchParams(form) : data !== undefined ? JSON.stringify(data) : undefined),
    });
    for (const c of res.headers.getSetCookie()) {
      const [k, ...v] = c.split(";")[0].split("=");
      if (v.join("=")) this.jar.set(k, v.join("=")); else this.jar.delete(k);
    }
    const text = /event-stream/.test(res.headers.get("content-type") ?? "") ? (await res.body.cancel(), "") : await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, headers: res.headers, text, json };
  }
  get(url, o) { return this.req("GET", url, o); }
  async signIn(email, password = "Password123") {
    const { json } = await this.get("/api/auth/csrf");
    await this.req("POST", "/api/auth/callback/credentials", { form: { csrfToken: json.csrfToken, email, password }, headers: { "x-auth-return-redirect": "1" } });
    const s = await this.get("/api/auth/session");
    if (s.json?.user?.email !== email) throw new Error(`couldn't sign in as ${email}`);
    return this;
  }
}
const as = (email, pw) => new Client().signIn(email, pw);
const demo = (n) => `${n}@hacknexus.dev`;

/** Every route handler in app/api with the source of each method. */
function routes() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === "route.ts") {
        const url = "/" + path.relative(path.join(ROOT, "app"), dir).split(path.sep).join("/");
        const parts = fs.readFileSync(p, "utf8").split(/^export (?:const|async function) (GET|POST|PUT|PATCH|DELETE)\b/m);
        for (let i = 1; i < parts.length; i += 2) out.push({ url, method: parts[i], src: parts[i + 1] });
      }
    }
  };
  walk(path.join(ROOT, "app", "api"));
  return out.filter((r) => !r.url.includes("[...nextauth]"));
}
const fill = (url) => url.replace(/\[\w+\]/g, NOWHERE);

/** Doors that are open to signed-out visitors on purpose. A new public route must be added here deliberately. */
const PUBLIC = new Set([
  "POST /api/auth/register", "POST /api/auth/forgot-password", "POST /api/auth/reset-password",
  "GET /api/hackathons", "GET /api/files/[id]", "GET /api/screen/[slug]",
  "POST /api/sponsor-engagement", "GET /api/sponsor-visit/[hsId]", "DELETE /api/push",
]);

(async () => {
  const anon = new Client();
  const all = routes();
  sql(`delete from "RateLimit"`);

  // ── 1. Every API route, signed out and as the wrong role ─────────────
  {
    const open = [];
    for (const r of all) {
      const res = await anon.req(r.method, fill(r.url), r.method === "GET" ? {} : { data: {} });
      const key = `${r.method} ${r.url}`;
      if (key === "GET /api/cron/reminders" ? ![401, 503].includes(res.status) : !PUBLIC.has(key) && res.status !== 401) open.push(`${key} → ${res.status}`);
    }
    ok(all.length > 80 && open.length === 0, `signed out: ${all.length} API methods checked, all private ones refuse ${open.join(", ")}`);

    const adminOnly = all.filter((r) => /apiRole\("ADMIN"\)/.test(r.src));
    for (const who of ["participant1", "volunteer1", "judge1", "mentor1", "sponsor1"]) {
      const c = await as(demo(who));
      const bad = [];
      for (const r of adminOnly) {
        const res = await c.req(r.method, fill(r.url), r.method === "GET" ? {} : { data: {} });
        if (res.status !== 403) bad.push(`${r.method} ${r.url} → ${res.status}`);
      }
      ok(adminOnly.length > 40 && bad.length === 0, `${who}: refused by all ${adminOnly.length} admin API methods ${bad.join(", ")}`);
    }
  }

  const LIVE = sql(`select id from "Hackathon" where slug='nexus-hack-winter'`);
  const DONE = sql(`select id from "Hackathon" where slug='monsoon-build-2026'`);
  const team = (name) => sql(`select id from "Team" where name='${name}'`);
  const user = (n) => sql(`select id from "User" where email='${demo(n)}'`);
  const A = team("Byte Me"); // participants 1 to 3
  const p1 = await as(demo("participant1"));
  const p2 = await as(demo("participant2"));
  const p4 = await as(demo("participant4")); // leads another team in the same event
  const judge = await as(demo("judge1"));
  const admin = await as(demo("admin"));

  // ── 2. Admin pages, including requests that try to skip the layout ───
  {
    const pages = [];
    const walk = (dir, url) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) walk(path.join(dir, e.name), `${url}/${e.name}`);
        else if (e.name === "page.tsx") pages.push(url);
      }
    };
    walk(path.join(ROOT, "app", "(dashboard)", "admin"), "/admin");
    // What a browser sends when it says "I already have the admin layout, just send me the page".
    const have = (segs) => segs.reduceRight((child, s) => [s, { children: child }], ["__PAGE__", {}]);
    const leaks = [];
    let opened = 0;
    for (const p of pages) {
      const url = p.replace("[id]", LIVE);
      const depth = p.includes("[id]")
        ? ["(dashboard)", "admin", "hackathons", ["id", LIVE, "d", null], "nowhere"]
        : ["(dashboard)", "admin", "nowhere"];
      const tree = have(["", ...depth]);
      tree[2] = null; tree[3] = null; tree[4] = 1;
      const headers = { RSC: "1", "Next-Router-State-Tree": encodeURIComponent(JSON.stringify(tree)) };
      for (const c of [p4, judge]) {
        for (const o of [{}, { headers }]) {
          let res = await c.get(url, o);
          const to = res.headers.get("location");
          if (to?.includes("_rsc=")) res = await c.get(new URL(to, BASE).href, o);
          const blocked = [302, 303, 307].includes(res.status) ? /denied=1|\/login/.test(res.headers.get("location")) : /NEXT_REDIRECT;[^"]*denied=1/.test(res.text);
          if (!blocked) leaks.push(`${p}${o.headers ? " (layout skipped)" : ""} → ${res.status}`);
        }
      }
      let mine = await admin.get(url, { headers });
      const to = mine.headers.get("location");
      if (to?.includes("_rsc=")) mine = await admin.get(new URL(to, BASE).href, { headers });
      if (mine.status === 200 && !/NEXT_REDIRECT/.test(mine.text)) opened++;
    }
    ok(leaks.length === 0, `admin pages: ${pages.length} pages closed to a participant and a judge, even with the layout skipped ${[...new Set(leaks)].join(", ")}`);
    ok(opened === pages.length, `the same requests work for an admin (${opened}/${pages.length}), so the check above is real`);
  }

  // ── 3. Another team's pages and actions, with real ids ───────────────
  {
    const before = sql(`select row_to_json(t)::text from "Team" t where id='${A}'`) + sql(`select count(*) from "TeamMember" where "teamId"='${A}'`) + sql(`select "updatedAt" from "Submission" where "teamId"='${A}'`);
    for (const url of [`/teams/${A}`, `/teams/${A}/submission`]) {
      const mine = await p1.get(url);
      const theirs = await p4.get(url);
      ok(mine.status === 200 && mine.text.includes("Byte Me"), `own team can open ${url.replace(A, "…")}`);
      ok(!/Byte Me|ClinicQ|participant[123]@/.test(theirs.text), `another team can't open ${url.replace(A, "…")}`);
    }
    const tries = [
      ["PATCH", `/api/teams/${A}`, { name: "Stolen" }],
      ["PUT", `/api/teams/${A}/submission`, { title: "Stolen", description: "x", submit: true }],
      ["POST", `/api/teams/${A}/invites`, { email: demo("participant7") }],
      ["POST", `/api/teams/${A}/leader`, { userId: user("participant4") }],
      ["POST", `/api/teams/${A}/matches`, { ai: false }],
      ["DELETE", `/api/teams/${A}/members/${user("participant2")}`],
      ["POST", `/api/hackathons/${LIVE}/mentor-requests`, { teamId: A, topic: "Hello there", details: "Trying to post as another team" }],
      ["DELETE", `/api/mentor-slots/${sql(`select id from "MentorSession" where "teamId"='${A}' limit 1`)}/booking`],
      ["POST", `/api/mentor-slots/${sql(`select id from "MentorSession" where "teamId" is null limit 1`)}/booking`, { teamId: A }],
    ];
    for (const [m, url, data] of tries) {
      const r = await p4.req(m, url, { data });
      ok([403, 404].includes(r.status), `another team refused: ${m} ${url.replace(/c[a-z0-9]{20,}/g, "…")} (${r.status})`);
    }
    const after = sql(`select row_to_json(t)::text from "Team" t where id='${A}'`) + sql(`select count(*) from "TeamMember" where "teamId"='${A}'`) + sql(`select "updatedAt" from "Submission" where "teamId"='${A}'`);
    ok(before === after, "nothing about the team changed");

    // Members who aren't the leader can't run the team.
    ok((await p2.req("PATCH", `/api/teams/${A}`, { data: { name: "Renamed" } })).status === 403, "a member can't rename the team");
    ok((await p2.req("DELETE", `/api/teams/${A}/members/${user("participant3")}`)).status === 403, "a member can't remove a teammate");

    const help = sql(`select id from "HelpRequest" where "requesterId"='${user("participant4")}' limit 1`);
    ok((await p1.req("PATCH", `/api/help/${help}`, { data: { status: "RESOLVED" } })).status === 403, "can't close another team's help request");
    const mreq = sql(`select id from "MentorRequest" limit 1`);
    ok((await p1.req("PATCH", `/api/mentor-requests/${mreq}`, { data: { action: "cancel" } })).status === 403, "can't cancel another team's mentor request");

    const cert = sql(`select code from "Certificate" where "userId"='${user("participant1")}' limit 1`);
    ok((await p4.get(`/api/certificates/${cert}/pdf`)).status === 403, "can't download someone else's certificate");
    ok((await p1.get(`/api/certificates/${cert}/pdf`)).status === 200, "own certificate downloads");
    const note = sql(`select id from "Notification" where "userId"='${user("participant1")}' and "readAt" is null limit 1`);
    await p4.req("POST", "/api/notifications/read", { data: { ids: [note] } });
    ok(sql(`select "readAt" is null from "Notification" where id='${note}'`) === "t", "can't touch someone else's notifications");
  }

  // ── 4. What pages and APIs quietly send along ────────────────────────
  {
    const space = await p4.get("/my/events/nexus-hack-winter");
    ok(space.status === 200 && space.text.includes("Null Pointers") && !space.text.includes("Byte Me") && !space.text.includes(A), "event page doesn't carry another team's mentor bookings");
    ok((await p1.get("/my/events/nexus-hack-winter")).text.includes("Byte Me"), "a team still sees its own booking");

    sql(`update "Hackathon" set "displayKey"='test-display-key-0123456789' where id='${LIVE}'`);
    const list = await anon.get("/api/hackathons");
    const page = await anon.get("/hackathons/nexus-hack-winter");
    ok(list.json.hackathons.length > 0 && !/displayKey|screenState|test-display-key/.test(list.text + page.text), "projector link secret isn't in public responses");
    ok((await anon.get("/api/screen/nexus-hack-winter?k=wrong")).status === 404 && (await anon.get("/api/screen/nexus-hack-winter?k=test-display-key-0123456789")).status === 200, "the projector link itself still works");

    const teams = await p1.get("/api/teams");
    ok(teams.status === 200 && !/\$2[aby]\$|"password"/.test(teams.text), "team API has no password hashes");
    ok(/no-store/.test(teams.headers.get("cache-control")), "private API answers are never cached");
  }

  // ── 5. Looking people up through invites ─────────────────────────────
  {
    const invite = (email) => p1.req("POST", `/api/teams/${A}/invites`, { data: { email } });
    const [nobody, unregistered, taken] = [await invite("nobody@example.com"), await invite(demo("participant12")), await invite(demo("participant4"))];
    ok([nobody, unregistered, taken].every((r) => r.status === 400) && nobody.text === unregistered.text && nobody.text === taken.text, "invite gives one answer for no account, not registered and already on a team");
    ok(!/Null Pointers|Rohan/.test(taken.text), "invite doesn't name the person or their team");
    const good = await invite(demo("participant7"));
    ok(good.status === 201, `a valid invite still works (${good.status})`);
  }

  // ── 6. Uploaded files ────────────────────────────────────────────────
  {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("secret design")]);
    const upload = async (c, purpose) => {
      const body = new FormData();
      body.append("purpose", purpose);
      body.append("file", new Blob([png], { type: "image/png" }), "design.png");
      return (await c.req("POST", "/api/uploads", { multipart: body })).json.url;
    };
    const outsider = await as(demo("participant12"));
    const refused = new FormData();
    refused.append("purpose", "document");
    refused.append("file", new Blob([png], { type: "image/png" }), "filler.png");
    ok((await outsider.req("POST", "/api/uploads", { multipart: refused })).status === 403, "someone without a team can't fill the storage with uploads");
    const status = async (c, url) => (await c.get(url.replace(/^https?:\/\/[^/]+/, ""))).status;
    const shot = await upload(p1, "screenshot");
    ok((await status(p1, shot)) === 200, "uploader can open their file");
    ok((await status(p2, shot)) === 404, "teammate can't open it before it's in the submission");

    const S = { title: "ClinicQ", description: "Queueing for rural clinics." };
    const steal = await p4.req("PUT", `/api/teams/${team("Null Pointers")}/submission`, { data: { ...S, title: "Mine now", screenshots: [shot] } });
    ok(steal.status === 400 && (await status(p4, shot)) === 404, "another team can't gain access by listing the file as its own");

    const draft = await p1.req("PUT", `/api/teams/${A}/submission`, { data: { ...S, screenshots: [shot] } });
    ok(draft.status === 200, `team can list its own upload (${draft.status} ${draft.json?.error ?? ""})`);
    ok((await status(p2, shot)) === 200, "teammate can open it once it's in the submission");
    for (const [c, who] of [[anon, "signed-out visitor"], [p4, "another team"], [judge, "judge, while the project is a draft"], [await as(demo("volunteer1")), "volunteer"], [await as(demo("sponsor1")), "sponsor"]])
      ok((await status(c, shot)) === 404, `file closed to: ${who}`);

    const dossier = await judge.get(`/judge/h/nexus-hack-winter/${A}`);
    ok(dossier.text.includes("Byte Me") && !dossier.text.includes("Queueing for rural clinics"), "judges don't see a draft project's content");
    const final = await p1.req("PUT", `/api/teams/${A}/submission`, { data: { ...S, screenshots: [shot], submit: true } });
    ok(final.status === 200 && (await status(judge, shot)) === 200, "judge can open it after the team submits");
    ok((await judge.get(`/judge/h/nexus-hack-winter/${A}`)).text.includes("Queueing for rural clinics"), "judges see the project after it's submitted");
    ok((await status(admin, shot)) === 200, "admin can open it");
    ok((await status(anon, shot)) === 404 && (await status(p4, shot)) === 404, "still closed to everyone else after submitting");
    const banner = await upload(admin, "banner");
    ok((await status(anon, banner)) === 200 && (await status(anon, banner)) === 200, "event banners stay public");
    ok((await anon.get(banner.replace(/^https?:\/\/[^/]+/, ""))).text.includes("secret design"), "and come back whole the second time, from memory");
    const opens = await Promise.all(Array.from({ length: 110 }, () => status(p2, shot)));
    ok(opens.includes(429) && opens.filter((s) => s === 200).length >= 90 && (await status(admin, shot)) === 200, "opening one file in a loop is stopped, without stopping organisers");
  }

  // ── 7. Losing a role or an account takes effect at once ──────────────
  {
    const v = await as(demo("volunteer2"));
    const desk = () => v.get(`/api/hackathons/${LIVE}/desk/search?q=participant`);
    const found = await desk();
    ok(found.status === 200 && found.json.results.length > 0, "volunteer can search the desk");
    ok(found.json.results.every((r) => r.email.includes("…")), "volunteers see shortened emails, not everyone's address");
    ok((await admin.get(`/api/hackathons/${LIVE}/desk/search?q=participant`)).json.results.every((r) => /^[^…]+@/.test(r.email)), "admins see them in full");
    sql(`update "User" set role='PARTICIPANT' where email='${demo("volunteer2")}'`);
    ok((await desk()).status === 403, "desk closes the moment the volunteer role is removed");
    sql(`update "User" set "isActive"=false where email='${demo("volunteer2")}'`);
    ok((await desk()).status === 401, "a deactivated account is signed out");
    sql(`update "User" set role='VOLUNTEER', "isActive"=true where email='${demo("volunteer2")}'`);
    ok((await v.get(`/api/hackathons/${sql(`select id from "Hackathon" where slug='greenstack-2027'`)}/desk/search?q=participant`)).status === 403, "volunteers can't search an event they aren't on");
    const s = await as(demo("sponsor1"));
    ok((await s.get(`/api/hackathons/${DONE}/talent`)).status === 403, "sponsors can't export people from an event they don't sponsor");
  }

  // ── 7b. A project judged on paper that its team never submitted ───────
  {
    const id = sql(`select r."submissionId" from "ResultEntry" r where r."hackathonId"='${DONE}' order by r.rank limit 1`);
    const [title, team] = sql(`select s.title || '|' || t.name from "Submission" s join "Team" t on t.id=s."teamId" where s.id='${id}'`).split("|");
    const slug = sql(`select slug from "Hackathon" where id='${DONE}'`);
    const results = async () => (await anon.get(`/hackathons/${slug}/results`)).text;
    sql(`update "Submission" set "githubUrl"='https://github.com/example/secret-draft' where id='${id}'`);
    ok((await results()).includes("secret-draft"), "public results link to a submitted project");
    sql(`update "Submission" set "submittedAt"=null where id='${id}'`);
    const text = await results();
    ok(!text.includes("secret-draft") && !text.includes(title) && text.includes(team), "a draft only judged on paper is listed by team name, without its links");
    sql(`update "Submission" set "submittedAt"=now() - interval '28 days' where id='${id}'`);
  }

  // ── 8. Accounts and requests ─────────────────────────────────────────
  {
    const reg = (password) => anon.req("POST", "/api/auth/register", { data: { name: "Test Person", email: `sec${Date.now()}@example.com`, password, role: "ADMIN" } });
    ok((await reg("Password123")).status === 400, "well-known passwords are refused at sign-up");
    const r = await reg("violet-Otter-58");
    ok(r.status === 201 && r.json.user.role === "PARTICIPANT", "asking for the admin role at sign-up is ignored");
    ok(sql(`select count(*) from "AuditLog" where action='auth.admin_sign_in'`) !== "0", "admin sign-ins are in the audit log");
    const key = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };
    for (const endpoint of ["https://127.0.0.1/x", "https://169.254.169.254/latest", "https://db.internal/x", "https://localhost/x", "https://example.com:8443/x"])
      ok((await p1.req("POST", "/api/push", { data: { endpoint, keys: key } })).status === 400, `push alerts can't be pointed at ${endpoint}`);
    ok((await p1.req("PATCH", "/api/me/profile", { data: { name: "Evil" }, headers: { Origin: "https://evil.example" } })).status === 403, "requests from another website are blocked");
    const h = (await anon.get("/")).headers;
    ok(/frame-ancestors 'none'/.test(h.get("content-security-policy")) && h.get("x-content-type-options") === "nosniff" && h.get("cross-origin-opener-policy") === "same-origin", "security headers are on");
  }

  // ── 9. Links that try to send people elsewhere after sign-in ─────────
  {
    const { launch } = require("./_helpers.cjs");
    const browser = await launch();
    for (const [target, expected] of [["/\\evil.example/x", "/dashboard"], ["//evil.example", "/dashboard"], ["/\t/evil.example", "/dashboard"], ["/.//evil.example/dashboard", "/evil.example/dashboard"], ["/profile", "/profile"]]) {
      const page = await (await browser.newContext()).newPage();
      let left = false;
      page.on("request", (q) => { if (q.url().includes("evil.example")) left = left || new URL(q.url()).hostname === "evil.example"; });
      await page.goto(`${BASE}/login?callbackUrl=${encodeURIComponent(target)}`);
      await page.fill("#email", demo("participant8")); await page.fill("#password", "Password123");
      await page.click("button[type=submit]");
      await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15000 }).catch(() => {});
      ok(!left && new URL(page.url()).pathname === expected, `sign-in with callback ${JSON.stringify(target)} lands on ${expected}`);
      await page.context().close();
    }
    await browser.close();
  }

  // ── 10. Two requests at the same moment ──────────────────────────────
  {
    const all = (list) => Promise.all(list);
    sql(`delete from "RateLimit"`);
    sql(`update "Hackathon" set "registrationClosesAt"=now()+interval '1 hour', "startsAt"=now()-interval '1 hour', "submissionDeadline"=now()+interval '5 hours', "endsAt"=now()+interval '9 hours', "maxTeamSize"=6, "maxParticipants"=(select count(*) from "Registration" where "hackathonId"='${LIVE}' and status in ('PENDING','APPROVED'))+20 where id='${LIVE}'`);
    const N = 25;
    sql(`insert into "User"(id,name,email,password,"updatedAt") select 'rush'||i, 'Rush '||i, 'rush'||i||'@example.com', (select password from "User" where email='${demo("participant1")}'), now() from generate_series(1,${N}) i`);
    const crowd = await all(Array.from({ length: N }, (_, i) => as(`rush${i + 1}@example.com`)));
    const regs = await all(crowd.map((c, i) => c.req("POST", `/api/hackathons/${LIVE}/register`, { data: { teamName: `Rush ${i + 1}` } })));
    ok(regs.every((r) => r.status === 201), `${N} people registering at once all get through (${[...new Set(regs.map((r) => r.status))]})`);
    const seats = sql(`select count(*) filter (where status <> 'WAITLISTED'), count(*) filter (where status = 'WAITLISTED') from "Registration" where "userId" like 'rush%'`);
    ok(seats === "20|5", `the last seats go to exactly 20 of them and 5 are waitlisted (${seats})`);
    sql(`update "Registration" set status='APPROVED' where "hackathonId"='${LIVE}' and "userId" like 'rush%'`);

    const pass = sql(`select id from "Registration" where "userId"='rush1'`);
    const vol = await as(demo("volunteer1"));
    const scans = await all([1, 2, 3, 4].map(() => vol.req("POST", `/api/hackathons/${LIVE}/desk/check-in`, { data: { registrationId: pass, type: "CHECK_IN" } })));
    ok(scans.filter((r) => r.status === 200).length === 1 && sql(`select count(*) from "Attendance" where "registrationId"='${pass}'`) === "1", "four desks scanning one pass record one check-in");

    sql(`update "MentorSession" set "teamId"=null`);
    sql(`insert into "MentorSession"(id,"hackathonId","mentorId","startsAt","endsAt") select 'slot'||i, '${LIVE}', '${user("mentor1")}', now()+i*interval '1 hour', now()+i*interval '1 hour'+interval '10 min' from generate_series(1,5) i`);
    const books = await all([1, 2, 3, 4, 5].map((i) => p1.req("POST", `/api/mentor-slots/slot${i}/booking`, { data: { teamId: A } })));
    ok(books.filter((r) => r.status === 200).length === 2, "a team can't get past the 2-session limit by booking all at once");

    const S = { title: "ClinicQ", description: "Queueing for rural clinics." };
    let kept = 0;
    for (let i = 0; i < 6; i++) {
      sql(`update "Submission" set status='DRAFT', "submittedAt"=null where "teamId"='${A}'`);
      await all([true, false].map((submit, n) => [p1, p2][n].req("PUT", `/api/teams/${A}/submission`, { data: { ...S, submit } })));
      if (sql(`select status from "Submission" where "teamId"='${A}'`) === "SUBMITTED") kept++;
    }
    ok(kept === 6, `a teammate saving a draft can't undo the final submission (${kept}/6)`);

    const sub = sql(`select id from "Submission" where "teamId"='${A}'`);
    const criteria = sql(`select id from "JudgingCriterion" where "hackathonId"='${LIVE}'`).split("\n");
    let final = 0;
    for (let i = 0; i < 6; i++) {
      sql(`delete from "JudgeAssignment" where "submissionId"='${sub}'`);
      sql(`insert into "JudgeAssignment"(id,"hackathonId","submissionId","judgeId") values ('card${i}','${LIVE}','${sub}','${user("judge1")}')`);
      const rs = await all([1, 2, 3].map((v) => judge.req("PUT", `/api/evaluations/card${i}`, { data: { submit: true, scores: Object.fromEntries(criteria.map((c) => [c, v])) } })));
      const won = rs.findIndex((r) => r.status === 200) + 1;
      const stored = sql(`select string_agg(distinct s.value::text, ',') from "Score" s join "Evaluation" e on e.id=s."evaluationId" where e."assignmentId"='card${i}'`);
      if (rs.filter((r) => r.status === 200).length === 1 && stored === String(won)) final++;
    }
    ok(final === 6, `submitted scores can't be overwritten by a second tab (${final}/6)`);
    ok((await (await as(demo("judge2"))).req("PUT", "/api/evaluations/card5", { data: { submit: false, scores: { [criteria[0]]: 1 } } })).status === 403, "a judge can't fill in another judge's scorecard");

    sql(`delete from "TeamInvitation" where "teamId"='${A}'`);
    sql(`delete from "Team" where "leaderId"='rush2'`);
    const inv = await p1.req("POST", `/api/teams/${A}/invites`, { data: { userId: "rush2" } });
    const page = (await p1.get(`/teams/${A}`)).text;
    ok(inv.status === 201 && page.includes("Rush 2") && !page.includes("rush2@example.com"), "inviting a suggested teammate doesn't reveal their email");
    ok((await p4.req("POST", `/api/invitations/${inv.json.invitation.id}`, { data: { accept: true } })).status === 404, "can't accept someone else's invite");
  }

  // ── 11. Leaked passwords, and the outside list being down ────────────
  {
    const http = require("http");
    const crypto = require("crypto");
    const sha = (p) => crypto.createHash("sha1").update(p).digest("hex").toUpperCase();
    const reg = (password) => anon.req("POST", "/api/auth/register", { data: { name: "Test Person", email: `leak${Date.now()}@example.com`, password } });
    const leaked = "tulip-Meadow-77", padded = "cobalt-Lantern-31";
    let asked = [];
    let mode = "up";
    const list = http.createServer((q, s) => {
      asked.push(q.url);
      if (mode === "slow") return;
      if (mode === "error") { s.statusCode = 503; return s.end(); }
      s.end(`${"0".repeat(35)}:3\r\n${sha(leaked).slice(5)}:42\r\n${sha(padded).slice(5)}:0\r\n`);
    });
    await new Promise((r) => list.listen(3999, "127.0.0.1", r));
    const r = await reg(leaked);
    ok(r.status === 400 && /data leak/.test(r.json.error), "a password from a known leak is refused");
    ok(asked.length === 1 && asked[0] === `/range/${sha(leaked).slice(0, 5)}`, `only 5 characters of its fingerprint leave the server (${asked[0]})`);
    ok((await reg(padded)).status === 201, "padding lines in the answer don't count as leaks");
    mode = "error";
    ok((await reg(leaked)).status === 201, "sign-up still works when the list answers with an error");
    mode = "slow";
    const t = Date.now();
    ok((await reg(leaked)).status === 201 && Date.now() - t < 4000, "sign-up still works when the list hangs");
    list.closeAllConnections();
    await new Promise((done) => list.close(done));
    ok((await reg(leaked)).status === 201, "sign-up still works when the list can't be reached");
  }

  // ── 12. Two-step sign-in ─────────────────────────────────────────────
  {
    const crypto = require("crypto");
    /** Written separately from the app's version, so both have to agree with the standard. */
    const totp = (secret, offset = 0) => {
      const bits = [...secret].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
      const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
      const step = Buffer.alloc(8);
      step.writeUInt32BE(Math.floor(Date.now() / 30000) + offset, 4);
      const h = crypto.createHmac("sha1", key).update(step).digest();
      return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
    };
    const email = demo("admin"), password = "Password123", url = "/api/me/two-step";
    const attempt = async (code) => {
      sql(`delete from "RateLimit"`);
      const c = new Client();
      const { json } = await c.get("/api/auth/csrf");
      const res = await c.req("POST", "/api/auth/callback/credentials", { form: { csrfToken: json.csrfToken, email, password, ...(code ? { code } : {}) }, headers: { "x-auth-return-redirect": "1" } });
      return { in: !!(await c.get("/api/auth/session")).json?.user, code: new URL(res.json.url).searchParams.get("code"), c };
    };
    /** Lets the same time window be used again, instead of waiting 30 seconds per check. */
    const forget = () => sql(`update "User" set "totpLastStep"=null where email='${email}'`);

    ok((await p1.req("POST", url, { data: { password } })).status === 403, "only admins are offered two-step sign-in");
    ok((await admin.req("POST", url, { data: { password: "wrong" } })).status === 400, "setting it up needs the password");
    const { secret, qr } = (await admin.req("POST", url, { data: { password } })).json;
    ok(/^[A-Z2-7]{32}$/.test(secret) && qr.startsWith("data:image/png"), "setup gives a key and a QR code");
    ok((await attempt()).in, "starting setup without finishing it changes nothing at sign-in");
    ok(!sql(`select "totpSecret" from "User" where email='${email}'`).includes(secret), "the key is stored encrypted");
    ok((await admin.req("PUT", url, { data: { code: totp(secret, 20) } })).status === 400, "a wrong code doesn't switch it on");
    const on = await admin.req("PUT", url, { data: { code: totp(secret) } });
    const codes = on.json.recoveryCodes;
    ok(on.status === 200 && codes.length === 10, "the right code switches it on and gives 10 recovery codes");
    ok(!sql(`select array_to_string("recoveryCodes", ',') from "User" where email='${email}'`).includes(codes[0].replace("-", "")), "recovery codes are stored hashed");

    const none = await attempt();
    ok(!none.in && none.code === "code_needed", "the password alone no longer signs in");
    forget();
    const wrong = await attempt("000000" === totp(secret) ? "111111" : "000000");
    ok(!wrong.in && wrong.code === "wrong_code" && sql(`select count(*) from "AuditLog" where action='auth.wrong_code'`) === "1", "a wrong code is refused and logged");
    const good = totp(secret);
    ok((await attempt(good)).in, "password and code sign in");
    ok(!(await attempt(good)).in, "the same code doesn't work twice");
    ok((await attempt(codes[0].toLowerCase())).in, "a recovery code signs in without the phone");
    ok(!(await attempt(codes[0])).in, "each recovery code works once");
    const race = await Promise.all([attempt(codes[1]), attempt(codes[1])]);
    ok(race.filter((r) => r.in).length === 1, "even when used twice at the same moment");
    const pages = (await admin.get("/profile")).text + (await admin.get("/admin/users")).text;
    ok(!pages.includes(secret) && !/totpSecret|recoveryCodes/.test(pages), "pages never carry the key or the codes");

    // In the browser, the way an admin does it.
    const { launch } = require("./_helpers.cjs");
    const browser = await launch();
    const page = await (await browser.newContext()).newPage();
    sql(`delete from "RateLimit"`);
    await page.goto(`${BASE}/login?callbackUrl=/profile`);
    await page.fill("#email", email); await page.fill("#password", password);
    await page.click("button[type=submit]");
    await page.waitForSelector("#code");
    forget();
    await page.fill("#code", totp(secret)); await page.click("button[type=submit]");
    await page.waitForURL((u) => u.pathname === "/profile");
    ok(await page.waitForSelector("text=You have 8 recovery codes left", { timeout: 10000 }).then(() => true, () => false), "the sign-in page asks for the code, then opens the profile");
    forget();
    await page.fill("#ts-password", password); await page.fill("#ts-code", totp(secret));
    await page.getByRole("button", { name: "Turn off" }).click();
    await page.waitForSelector("#ts-start");
    ok((await attempt()).in, "turning it off in the profile brings back password-only sign-in");
    await page.fill("#ts-start", password); await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
    const key2 = (await page.getByTestId("totp-secret").textContent()).replace(/ /g, "");
    await page.screenshot({ path: path.join(ART, "shots", "two-step-setup.png"), fullPage: true });
    await page.fill("#ts-confirm", totp(key2)); await page.getByRole("button", { name: "Turn on", exact: true }).click();
    const shown = await page.waitForSelector("[data-testid=recovery-codes] li:nth-child(10)", { timeout: 10000 }).then(() => true, () => false);
    await page.screenshot({ path: path.join(ART, "shots", "two-step-codes.png") });
    ok(shown, "setting it up in the profile shows the recovery codes");
    ok(await page.getByRole("button", { name: "Done" }).isDisabled(), "Done stays off until you say the codes are saved");
    await browser.close();

    // Lost phone and lost codes.
    const id = user("admin");
    ok((await admin.req("DELETE", `/api/admin/users/${id}/two-step`)).status === 400, "an admin's open session can't quietly remove their own second step");
    sql(`update "User" set role='ADMIN' where email='${demo("participant9")}'`);
    const other = await as(demo("participant9"));
    ok((await other.req("DELETE", `/api/admin/users/${id}/two-step`)).status === 200 && (await attempt()).in, "another admin can let them back in");
    ok(sql(`select count(*) from "AuditLog" where action='user.two_step_reset'`) === "1", "and that is in the audit log");
    sql(`update "User" set "totpEnabledAt"=now(), "totpSecret"='unreadable' where email='${email}'`);
    require("child_process").execSync(`npx tsx scripts/reset-two-step.ts ${email}`, { cwd: ROOT, stdio: "pipe" });
    ok((await attempt()).in, "the command-line reset works when there is no other admin");
  }

  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
  if (fails) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exit(1); });
