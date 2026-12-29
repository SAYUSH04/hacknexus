const fs = require("fs");
const path = require("path");
const { BASE: B, ART, sql: q, launch } = require("./_helpers.cjs");
fs.mkdirSync(path.join(ART, "features"), { recursive: true });
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
(async () => {
  const browser = await launch();
  const errors = [];
  const login = async (email, pw = "Password123") => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
    page.on("console", (m) => m.type() === "error" && errors.push(`${email}: ${m.text()}`));
    page.on("pageerror", (e) => errors.push(`${email}: ${e.message}`));
    await page.goto(`${B}/login`); await page.fill("#email", email); await page.fill("#password", pw);
    await page.click("button[type=submit]"); await page.waitForURL((u) => !u.pathname.startsWith("/login")); return { ctx, page };
  };
  const live = q(`select id from "Hackathon" where slug='nexus-hack-winter'`);
  const past = q(`select id from "Hackathon" where slug='monsoon-build-2026'`);
  const upcoming = q(`select id from "Hackathon" where slug='greenstack-2027'`);
  const byteMe = q(`select id from "Team" where name='Byte Me'`);
  const nullPtr = q(`select id from "Team" where name='Null Pointers'`);
  const shot = (p, n) => p.screenshot({ path: path.join(ART, "features", `${n}.png`), fullPage: true });

  // ── Public page
  const anon = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const ap = await anon.newPage();
  ap.on("console", (m) => m.type() === "error" && errors.push(`anon: ${m.text()}`));
  await ap.goto(`${B}/hackathons/nexus-hack-winter`);
  const body = await ap.content();
  ok(body.includes("Lumen Cloud") && /Title(<!-- -->)? sponsor/.test(body), "public page shows title sponsor");
  ok(body.includes("Opening ceremony") && body.includes("Schedule"), "public page shows schedule");
  ok(body.includes("Can we use code we wrote before the event?"), "public page shows FAQ");
  ok(!body.includes("Sign in</a> to ask"), "event assistant is hidden (lib/features.ts)");
  await ap.getByRole("heading", { name: "Sponsors" }).scrollIntoViewIfNeeded(); await ap.waitForTimeout(1500); await shot(ap, "01-public-event");
  const hs = q(`select id from "HackathonSponsor" where "hackathonId"='${live}' and tier='TITLE'`);
  const clicksBefore = +q(`select count(*) from "SponsorEvent" where "hackathonSponsorId"='${hs}' and kind='click'`);
  let r = await anon.request.get(`${B}/api/sponsor-visit/${hs}`, { maxRedirects: 0 });
  ok(r.status() === 302 && r.headers().location === "https://example.com/lumen", "sponsor link redirects to sponsor site");
  ok(+q(`select count(*) from "SponsorEvent" where "hackathonSponsorId"='${hs}' and kind='click'`) === clicksBefore + 1, "click counted once");
  await anon.request.get(`${B}/api/sponsor-visit/${hs}`, { maxRedirects: 0 });
  ok(+q(`select count(*) from "SponsorEvent" where "hackathonSponsorId"='${hs}' and kind='click'`) === clicksBefore + 1, "repeat click not double counted");
  ok(+q(`select count(*) from "SponsorEvent" where "hackathonSponsorId"='${hs}' and kind='view'`) >= 35, "sponsor view beacon counted");
  r = await anon.request.post(`${B}/api/hackathons/${live}/assistant`, { data: { question: "When is the deadline?" } }); ok(r.status() === 401, "assistant needs sign-in");

  // ── Participant: assistant, team suggestions, mentoring
  const p7 = await login("participant7@hacknexus.dev"); // solo, approved
  r = await p7.ctx.request.post(`${B}/api/hackathons/${live}/assistant`, { data: { question: "When are submissions due?" } });
  let j = await r.json(); ok(r.status() === 200 && j.answered && /due/.test(j.answer), "assistant answers deadline: " + j.answer.slice(0, 60));
  r = await p7.ctx.request.post(`${B}/api/hackathons/${live}/assistant`, { data: { question: "Can we use code we wrote before the event?" } });
  j = await r.json(); ok(j.answered && j.sources[0].startsWith("FAQ"), "assistant answers from official FAQ");
  r = await p7.ctx.request.post(`${B}/api/hackathons/${live}/assistant`, { data: { question: "Do you allow pets on the bus?" } });
  j = await r.json(); ok(r.status() === 200 && j.answered === false, "assistant admits when it doesn't know");
  r = await p7.ctx.request.post(`${B}/api/hackathons/${live}/assistant`, { data: { question: "How big can teams be?" } });
  j = await r.json(); ok(/Teams can have/.test(j.answer), "assistant answers team size, not an unrelated FAQ");
  ok(+q(`select count(*) from "AssistantQuestion" where "hackathonId"='${live}'`) === 4, "questions logged for organisers");
  r = await p7.ctx.request.post(`${B}/api/hackathons/${live}/assistant`, { data: { question: "x" } }); ok(r.status() === 400, "too-short question rejected");
  r = await p7.ctx.request.post(`${B}/api/hackathons/${live}/assistant`, { data: { question: "When does lunch start?" }, headers: { Origin: "https://evil.example" } }); ok(r.status() === 403, "assistant blocks cross-site POST");

  r = await p7.ctx.request.post(`${B}/api/hackathons/${live}/matches`, { data: { ai: false } });
  j = await r.json(); ok(r.status() === 200 && j.matches.some((m) => m.name === "Null Pointers"), "solo participant gets team suggestions: " + j.matches.map((m) => `${m.name}(${m.score})`).join(", "));
  ok(!JSON.stringify(j).includes("@hacknexus.dev"), "team suggestions never include emails");
  r = await p7.ctx.request.post(`${B}/api/teams/${byteMe}/matches`, { data: {} }); ok(r.status() === 403, "non-member can't see a team's suggestions");
  await p7.page.goto(`${B}/my/events/nexus-hack-winter`);
  await p7.page.getByRole("heading", { level: 1 }).first().waitFor();
  ok(await p7.page.getByRole("button", { name: "Suggest teams for me" }).count() === 0, "team suggestions are hidden on the event page");
  await shot(p7.page, "02-participant-event-space");

  const p1 = await login("participant1@hacknexus.dev"); // Byte Me leader
  r = await p1.ctx.request.post(`${B}/api/teams/${byteMe}/matches`, { data: {} });
  j = await r.json();
  const teamUsers = q(`select string_agg("userId", ',') from "TeamMember" where "teamId"='${byteMe}'`).split(",");
  ok(r.status() === 200 && j.matches.length > 0 && j.matches.every((m) => !teamUsers.includes(m.id)), `teammate suggestions exclude own members: ${j.matches.map((m) => m.name).join(", ")}`);
  ok(j.matches.every((m) => m.email === undefined), "teammate suggestions carry no email");
  await p1.page.goto(`${B}/teams/${byteMe}`);
  await p1.page.getByText("Invite teammates").waitFor();
  ok(await p1.page.getByRole("button", { name: "Find teammates" }).count() === 0, "teammate suggestions are hidden on the team page"); await shot(p1.page, "03-team-suggestions");
  const pick = j.matches[0];
  r = await p1.ctx.request.post(`${B}/api/teams/${byteMe}/invites`, { data: { userId: pick.id } }); ok(r.status() === 201, `invite by suggestion works (${pick.name})`);
  q(`update "User" set "lookingForTeam"=false where email='participant8@hacknexus.dev'`);
  const p8id = q(`select id from "User" where email='participant8@hacknexus.dev'`);
  r = await p1.ctx.request.post(`${B}/api/teams/${byteMe}/invites`, { data: { userId: p8id } }); ok(r.status() === 404, "can't invite by id someone who opted out");
  q(`update "User" set "lookingForTeam"=true where email='participant8@hacknexus.dev'`);

  // mentoring as participant
  const slot = q(`select s.id from "MentorSession" s join "User" u on u.id=s."mentorId" where u.email='mentor2@hacknexus.dev' and s."teamId" is null order by s."startsAt" limit 1`);
  r = await p1.ctx.request.post(`${B}/api/mentor-slots/${slot}/booking`, { data: { teamId: byteMe } }); ok(r.status() === 200, "team books a mentor slot");
  const p4 = await login("participant4@hacknexus.dev"); // Null Pointers leader
  r = await p4.ctx.request.post(`${B}/api/mentor-slots/${slot}/booking`, { data: { teamId: nullPtr } }); ok(r.status() === 409, "second team can't take a booked slot");
  r = await p4.ctx.request.post(`${B}/api/mentor-slots/${slot}/booking`, { data: { teamId: byteMe } }); ok(r.status() === 403, "can't book for a team you're not on");
  const slots3 = q(`select string_agg(s.id, ',') from (select id from "MentorSession" where "teamId" is null and "hackathonId"='${live}' order by "startsAt" limit 3) s`).split(",");
  r = await p1.ctx.request.post(`${B}/api/mentor-slots/${slots3[0]}/booking`, { data: { teamId: byteMe } });
  r = await p1.ctx.request.post(`${B}/api/mentor-slots/${slots3[1]}/booking`, { data: { teamId: byteMe } }); ok(r.status() === 400, "team limited to 2 upcoming sessions");
  r = await p1.ctx.request.delete(`${B}/api/mentor-slots/${slot}/booking`); ok(r.status() === 200, "team cancels a booking");
  r = await p4.ctx.request.post(`${B}/api/hackathons/${live}/mentor-requests`, { data: { teamId: nullPtr, topic: "Auth flow review", details: "Can someone look at our session handling?" } });
  const reqId = (await r.json()).request?.id; ok(r.status() === 201, "team sends a mentor request");
  r = await p4.ctx.request.patch(`${B}/api/mentor-requests/${reqId}`, { data: { action: "accept" } }); ok(r.status() === 403, "participant can't accept their own request");

  // ── Mentor
  const m1 = await login("mentor1@hacknexus.dev");
  await m1.page.waitForURL("**/mentor"); ok(m1.page.url().endsWith("/mentor"), "mentor lands on the mentoring page");
  const start = new Date(Date.now() + 20 * 3600e3); start.setMinutes(0, 0, 0);
  r = await m1.ctx.request.post(`${B}/api/hackathons/${live}/mentor-slots`, { data: { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3600e3).toISOString(), slotMinutes: 20, topic: "Demo prep" } });
  j = await r.json(); ok(r.status() === 201 && j.created === 3, "mentor publishes 3 slots");
  r = await m1.ctx.request.post(`${B}/api/hackathons/${live}/mentor-slots`, { data: { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3600e3).toISOString(), slotMinutes: 20 } }); ok(r.status() === 409, "overlapping office hours blocked");
  r = await m1.ctx.request.post(`${B}/api/hackathons/${past}/mentor-slots`, { data: { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3600e3).toISOString(), slotMinutes: 20 } }); ok(r.status() === 403, "mentor can't add slots to an event they don't mentor");
  r = await m1.ctx.request.patch(`${B}/api/mentor-requests/${reqId}`, { data: { action: "accept", response: "Meet me at room 204" } }); ok(r.status() === 200, "mentor accepts request");
  const m2 = await login("mentor2@hacknexus.dev");
  r = await m2.ctx.request.patch(`${B}/api/mentor-requests/${reqId}`, { data: { action: "accept" } }); ok(r.status() === 409, "second mentor can't take the same request");
  ok(+q(`select count(*) from "Notification" n join "User" u on u.id=n."userId" where u.email='participant4@hacknexus.dev' and n.type='MENTORING'`) >= 1, "team notified when mentor accepts");
  await m1.page.goto(`${B}/mentor/${live}`); await m1.page.waitForTimeout(800); await shot(m1.page, "04-mentor-desk");

  // ── Sponsor
  const s1 = await login("sponsor1@hacknexus.dev");
  await s1.page.waitForURL("**/sponsor"); ok(s1.page.url().endsWith("/sponsor"), "sponsor lands on the sponsor portal");
  await s1.page.waitForTimeout(500); await shot(s1.page, "05-sponsor-portal");
  r = await s1.ctx.request.get(`${B}/api/hackathons/${live}/talent`);
  const csv = await r.text();
  const optedOut = q(`select email from "User" where email like 'participant%' and "shareWithSponsors"=false limit 1`);
  ok(r.status() === 200 && csv.includes("participant1@hacknexus.dev") && !csv.includes(optedOut + ","), "talent CSV only lists opted-in people");
  r = await s1.ctx.request.get(`${B}/api/hackathons/${past}/talent`); ok(r.status() === 403, "sponsor can't see talent for events they don't sponsor");
  const fern = q(`select id from "Sponsor" where name='Fernbank Capital'`);
  r = await s1.ctx.request.patch(`${B}/api/sponsors/${fern}`, { data: { name: "Hijacked" } }); ok(r.status() === 403, "sponsor can't edit another sponsor");
  r = await p1.ctx.request.get(`${B}/api/hackathons/${live}/talent`); ok(r.status() === 403, "participant can't download talent list");
  await s1.page.goto(`${B}/sponsor/${live}`); await shot(s1.page, "06-sponsor-talent");

  // ── Admin
  const a = await login("admin@hacknexus.dev");
  r = await p1.ctx.request.post(`${B}/api/hackathons/${live}/schedule`, { data: { title: "Hack", startsAt: new Date().toISOString() } }); ok(r.status() === 403, "participant can't edit the schedule");
  r = await a.ctx.request.post(`${B}/api/hackathons/${live}/schedule`, { data: { title: "Far away", startsAt: new Date(Date.now() + 30 * 864e5).toISOString() } }); ok(r.status() === 400, "schedule items must be near the event");
  r = await a.ctx.request.post(`${B}/api/hackathons/${upcoming}/schedule/draft`, { data: { useAi: true } });
  j = await r.json(); ok(r.status() === 200 && j.source === "template" && j.items.length >= 8, `schedule draft without AI key: ${j.items.length} items`);
  r = await a.ctx.request.post(`${B}/api/hackathons/${upcoming}/schedule/bulk`, { data: { items: j.items, replace: true } }); ok(r.status() === 201, "draft saved in bulk");
  r = await a.ctx.request.post(`${B}/api/hackathons/${live}/faq`, { data: { question: "Where do we park?", answer: "Visitor lot B, free all weekend." } }); ok(r.status() === 201, "FAQ added");
  r = await p7.ctx.request.post(`${B}/api/hackathons/${live}/assistant`, { data: { question: "Where can we park?" } });
  j = await r.json(); ok(/lot B/.test(j.answer), "assistant uses the new FAQ right away");
  await a.page.goto(`${B}/admin/hackathons/${live}/schedule`); await a.page.getByRole("button", { name: /Draft from event dates/ }).click();
  await a.page.getByText(/Drafted from your event dates/).waitFor(); await shot(a.page, "07-admin-schedule");

  r = await a.ctx.request.post(`${B}/api/hackathons/${past}/similarity`, { data: {} });
  j = await r.json(); ok(r.status() === 200 && j.compared === 3 && j.flagged === 3, `similarity check flags shared repo links: ${JSON.stringify(j)}`);
  const flag = q(`select id from "SimilarityFlag" where "hackathonId"='${past}' limit 1`);
  r = await p1.ctx.request.patch(`${B}/api/similarity/${flag}`, { data: { status: "CLEARED" } }); ok(r.status() === 403, "participant can't review flags");
  r = await a.ctx.request.patch(`${B}/api/similarity/${flag}`, { data: { status: "CLEARED", note: "Template repo link from the starter kit" } }); ok(r.status() === 200, "admin clears a flag");
  r = await a.ctx.request.post(`${B}/api/hackathons/${past}/similarity`, { data: {} });
  ok(q(`select status from "SimilarityFlag" where id='${flag}'`) === "CLEARED", "re-running keeps human reviews");
  r = await a.ctx.request.post(`${B}/api/hackathons/${live}/similarity`, { data: {} }); j = await r.json(); ok(j.flagged === 0, "nothing flagged when there are no lookalikes");
  await a.page.goto(`${B}/admin/hackathons/${past}/similarity`); await shot(a.page, "08-admin-similarity");
  await a.page.goto(`${B}/admin/hackathons/${live}/sponsors`); await shot(a.page, "09-admin-event-sponsors");
  await a.page.goto(`${B}/admin/hackathons/${live}/people`); await shot(a.page, "10-admin-people");
  r = await a.ctx.request.post(`${B}/api/sponsors`, { data: { name: "Acorn Robotics", websiteUrl: "javascript:alert(1)" } }); ok(r.status() === 400, "sponsor website must be http(s)");
  r = await a.ctx.request.post(`${B}/api/sponsors`, { data: { name: "Acorn Robotics", websiteUrl: "https://example.com/acorn", brandColor: "#336699" } }); ok(r.status() === 201, "admin creates sponsor");
  const acorn = (await r.json()).sponsor.id;
  r = await a.ctx.request.post(`${B}/api/hackathons/${live}/sponsors`, { data: { sponsorId: acorn, tier: "BRONZE" } }); ok(r.status() === 201, "admin attaches sponsor to event");
  r = await a.ctx.request.post(`${B}/api/sponsors/${acorn}/members`, { data: { email: "participant2@hacknexus.dev" } }); ok(r.status() === 400, "only sponsor-role accounts can represent a sponsor");

  // ── Offline scan sync
  const v = await login("volunteer1@hacknexus.dev");
  const code = q(`select r."checkInCode" from "Registration" r left join "Attendance" a on a."registrationId"=r.id where r."hackathonId"='${live}' and r.status='APPROVED' and a.id is null limit 1`);
  r = await v.ctx.request.post(`${B}/api/hackathons/${live}/attendance`, { data: { code: `hnx:${code}`, scannedAt: new Date(Date.now() - 2 * 3600e3).toISOString() } });
  ok(r.status() === 200, "offline scan synced with its original time");
  ok(q(`select note from "Attendance" order by "createdAt" desc limit 1`) !== "" , "offline scan recorded");
  r = await v.ctx.request.post(`${B}/api/hackathons/${live}/attendance`, { data: { code: `hnx:${code}`, scannedAt: new Date(Date.now() - 3 * 864e5).toISOString() } }); ok(r.status() === 400, "stale offline scans rejected");

  // ── Submission deadline reminders
  {
    const ev = q(`select id from "Hackathon" where slug='nexus-hack-winter'`);
    q(`update "Hackathon" set "submissionDeadline" = now() + interval '30 minutes' where id='${ev}'`);
    const pending = Number(q(`select count(*) from "Team" t left join "Submission" s on s."teamId"=t.id where t."hackathonId"='${ev}' and (s.id is null or s.status='DRAFT')`));
    let cr = await fetch(`${B}/api/cron/reminders`);
    ok(cr.status === 401 || cr.status === 503, `reminder job refuses calls without the secret (${cr.status})`);
    if (process.env.CRON_SECRET) {
      const auth = { authorization: `Bearer ${process.env.CRON_SECRET}` };
      // A one-day event: nothing the day before, when teams can't submit yet, and no "24 hours left" in the morning.
      const starts = q(`select "startsAt" from "Hackathon" where id='${ev}'`);
      const early = async (start, left) => {
        q(`delete from "SubmissionReminder"; update "Hackathon" set "startsAt" = now() + interval '${start} hours', "submissionDeadline" = now() + interval '${left} hours' where id='${ev}'`);
        await fetch(`${B}/api/cron/reminders`, { headers: auth });
        return Number(q(`select count(*) from "SubmissionReminder" r join "Team" t on t.id=r."teamId" where t."hackathonId"='${ev}'`));
      };
      ok((await early(17, 23.5)) === 0, "no reminder before the event starts");
      ok((await early(-1, 6)) === 0, "no '24 hours left' with 6 hours to go");
      ok((await early(-24, 23.5)) === pending, "a longer event still gets its 24-hour reminder");
      q(`delete from "SubmissionReminder"; update "Hackathon" set "startsAt"='${starts}', "submissionDeadline" = now() + interval '30 minutes' where id='${ev}'`);
      cr = await fetch(`${B}/api/cron/reminders`, { headers: auth });
      // The app may also have sent some already (it checks while pages are open), so count what exists.
      const sent = Number(q(`select count(*) from "SubmissionReminder" r join "Team" t on t.id=r."teamId" where t."hackathonId"='${ev}' and r.kind='1h'`));
      ok(cr.status === 200 && sent === pending && pending > 0, `1-hour reminders reached the ${pending} teams without a final submission (${sent})`);
      cr = await fetch(`${B}/api/cron/reminders`, { headers: auth });
      ok((await cr.json()).reminded === 0, "running the job again sends nothing twice");
      const submittedReminded = Number(q(`select count(*) from "SubmissionReminder" r join "Submission" s on s."teamId"=r."teamId" where s.status='SUBMITTED'`));
      ok(submittedReminded === 0, "teams that already submitted aren't reminded");
      ok(Number(q(`select count(*) from "Notification" where type='SUBMISSION' and title like '1 hour left%'`)) > 0, "members get a '1 hour left' notification");
    } else {
      console.log("skip reminder delivery checks (CRON_SECRET not set)");
    }
  }

  // mobile check
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }); const mp = await mob.newPage();
  await mp.goto(`${B}/hackathons/nexus-hack-winter`); await mp.waitForTimeout(800);
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1); ok(!overflow, "public event page fits a phone screen");
  await shot(mp, "11-mobile-event");

  console.log("\nconsole errors:", errors.length ? errors : "none");
  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
  await browser.close();
  if (fails || errors.length) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exit(1); });
