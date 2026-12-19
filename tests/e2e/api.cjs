const fs = require("fs");
const path = require("path");
const { BASE: B, ART, sql, launch } = require("./_helpers.cjs");
let fails = 0;
(async () => {
  const browser = await launch();
  const login = async (email, pw = "Password123") => {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto(`${B}/login`); await page.fill("#email", email); await page.fill("#password", pw);
    await page.click("button[type=submit]"); await page.waitForURL("**/dashboard"); return { ctx, page };
  };
  const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
  const liveId = fs.readFileSync(path.join(ART, "liveid"), "utf8");
  // volunteer check-in via code
  const codes = sql(`select r."checkInCode" from "Registration" r left join "Attendance" a on a."registrationId"=r.id where r."hackathonId"='${liveId}' and r.status='APPROVED' and a.id is null limit 1`);
  const v = await login("volunteer1@hacknexus.dev");
  let r = await v.ctx.request.get(`${B}/api/hackathons/${liveId}/attendance?code=hnx:${codes}`); ok(r.status() === 200, "volunteer lookup by QR code");
  r = await v.ctx.request.post(`${B}/api/hackathons/${liveId}/attendance`, { data: { code: `hnx:${codes}`, type: "CHECK_IN" } }); ok(r.status() === 200, "check in");
  r = await v.ctx.request.post(`${B}/api/hackathons/${liveId}/attendance`, { data: { code: `hnx:${codes}`, type: "CHECK_IN" } }); ok(r.status() === 400, "duplicate check-in blocked: " + (await r.json()).error);
  r = await v.ctx.request.post(`${B}/api/hackathons/${liveId}/attendance`, { data: { code: `hnx:${codes}` } }); ok(r.status() === 200, "toggle → check out");
  r = await v.ctx.request.post(`${B}/api/hackathons/${liveId}/attendance`, { data: { code: `hnx:${codes}` } }); ok(r.status() === 200 && (await r.json()).reentry, "re-entry tracked");
  r = await v.ctx.request.post(`${B}/api/hackathons/${liveId}/attendance`, { data: { code: "nonsense-code" } }); ok(r.status() === 404, "unknown code rejected");
  // CSRF
  r = await v.ctx.request.post(`${B}/api/hackathons/${liveId}/attendance`, { data: { code: `hnx:${codes}` }, headers: { Origin: "https://evil.example" } }); ok(r.status() === 403, "cross-site POST blocked");
  // participant cannot check in
  const p = await login("participant2@hacknexus.dev");
  r = await p.ctx.request.post(`${B}/api/hackathons/${liveId}/attendance`, { data: { code: `hnx:${codes}` } }); ok(r.status() === 403, "participant cannot use check-in API");
  // participant can't score
  r = await p.ctx.request.put(`${B}/api/evaluations/whatever`, { data: { scores: {}, submit: false } }); ok(r.status() === 403, "participant cannot score");
  // participant can't read someone else's team
  const otherTeam = sql(`select id from "Team" where name='Greenies'`);
  r = await p.page.goto(`${B}/teams/${otherTeam}`); ok(r.status() >= 400 || (await p.page.content()).includes("have access to it"), `other team page blocked (status ${r.status()})`);
  // upload
  const png = fs.readFileSync(path.join(ART, "shots", "01-home.png"));
  r = await p.ctx.request.post(`${B}/api/uploads`, { multipart: { purpose: "screenshot", file: { name: "shot.png", mimeType: "image/png", buffer: png } } });
  const up = await r.json(); ok(r.status() === 201, "image upload stored: " + up.url);
  r = await p.ctx.request.get(up.url); ok(r.status() === 200 && r.headers()["content-type"] === "image/png", "uploaded file served");
  r = await p.ctx.request.post(`${B}/api/uploads`, { multipart: { purpose: "screenshot", file: { name: "evil.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") } } });
  ok(r.status() === 400, "fake image rejected by content sniffing");
  r = await p.ctx.request.post(`${B}/api/uploads`, { multipart: { purpose: "banner", file: { name: "b.png", mimeType: "image/png", buffer: png } } }); ok(r.status() === 403, "participant cannot upload banners");
  // SSE stream
  const sse = await p.page.evaluate(async () => new Promise((res) => { const es = new EventSource("/api/notifications/stream"); es.addEventListener("update", (e) => { es.close(); res(JSON.parse(e.data)); }); setTimeout(() => res(null), 8000); }));
  ok(sse && typeof sse.unread === "number", "real-time notification stream: unread=" + (sse && sse.unread));
  // password change invalidates session
  r = await p.ctx.request.post(`${B}/api/me/password`, { data: { currentPassword: "Password123", newPassword: "NewPassw0rd" } }); ok(r.status() === 200, "password changed");
  r = await p.ctx.request.get(`${B}/api/notifications`); ok(r.status() === 401, "old session revoked after password change");
  await login("participant2@hacknexus.dev", "NewPassw0rd"); ok(true, "login with new password");
  // rate limit login
  const ctx = await browser.newContext(); let last;
  for (let i = 0; i < 10; i++) { const pg = await ctx.newPage(); await pg.goto(`${B}/login`); await pg.fill("#email", "admin@hacknexus.dev"); await pg.fill("#password", "wrong"); await pg.click("button[type=submit]"); await pg.waitForTimeout(700); last = await pg.locator("p[role=alert]").textContent(); await pg.close(); }
  ok(/Too many/.test(last), "login rate-limited: " + last);
  await browser.close();
  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
  if (fails) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exit(1); });
