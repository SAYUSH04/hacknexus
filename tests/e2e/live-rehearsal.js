/*
 * Mock hackathon rehearsal: runs a whole event from setup to certificates,
 * signing in as each role in turn. Everything it creates is labelled TEST and
 * uses @hnx.local addresses, which never receive email.
 *
 * Runs inside a browser tab that is open on the site (it signs in with fetch,
 * so the tab's own session is replaced). Locally: node tests/e2e/rehearsal.cjs.
 * By hand: open the site, paste this file into the console, then run
 *   await hnxRehearsal({ adminEmail: "you@example.com" })
 * It asks for the admin password in the page (only this tab sees it) and makes
 * its own staff and participant accounts, so no demo accounts are needed.
 * It returns { ok, log, created } — `created` lists what to clean up.
 */
function askPassword(label, type = "password") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    const f = document.createElement("form");
    const i = document.createElement("input");
    const b = document.createElement("button");
    f.method = "dialog";
    d.style.cssText = "margin:auto;padding:20px";
    i.type = type;
    i.required = true;
    i.setAttribute("aria-label", label);
    i.style.cssText = "border:1px solid;margin:0 8px;padding:4px";
    b.textContent = type === "password" ? "Start rehearsal" : "Continue";
    f.append(label, i, b);
    d.append(f);
    f.addEventListener("submit", () => { resolve(i.value); d.remove(); });
    document.body.append(d);
    d.showModal();
  });
}
async function hnxRehearsal(opts) {
  const o = Object.assign(
    {
      adminEmail: "admin@hacknexus.dev",
      adminPassword: null,
      // Optional existing accounts that also get a role in the test event, all with demoPassword.
      demoPassword: null,
      judgeEmail: null,
      volunteerEmail: null,
      mentorEmail: null,
      sponsorEmail: null,
      sponsorId: null,
    },
    opts || {},
  );
  if (!o.adminPassword) o.adminPassword = await askPassword(`Password for ${o.adminEmail}`);
  // Test participants get a random password, so nobody else can use them on a live site.
  const testPassword = `Rh9-${crypto.randomUUID()}`;
  const log = [];
  const failures = [];
  const created = { hackathon: null, users: [] };
  const stamp = new Date().toISOString().slice(5, 19).replace(/[-T:]/g, "");
  const check = (cond, msg, extra) => {
    log.push(`${cond ? "ok  " : "FAIL"} ${msg}${!cond && extra ? ` — ${extra}` : ""}`);
    if (!cond) failures.push(msg);
    return cond;
  };

  async function call(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
    });
    let json = null;
    const text = await res.text();
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  }
  const err = (r) => `${r.status} ${(r.json && (r.json.error || r.json.message)) || r.text.slice(0, 160)}`;

  async function signOut() {
    const { csrfToken } = await (await fetch("/api/auth/csrf")).json();
    await fetch("/api/auth/signout", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrfToken, callbackUrl: "/", json: "true" }),
    });
  }
  async function signIn(email, password) {
    await signOut();
    const { csrfToken } = await (await fetch("/api/auth/csrf")).json();
    const send = (extra) =>
      fetch("/api/auth/callback/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" },
        body: new URLSearchParams({ email, password, csrfToken, callbackUrl: "/dashboard", ...extra }),
      }).then((r) => r.json()).catch(() => ({}));
    const first = await send({});
    // Two-step sign-in is on for this account. Each code works once, so wait for a new one every time.
    if (String(first.url).includes("code=code_needed")) await send({ code: await askPassword(`New code from the authenticator app for ${email}`, "text") });
    const s = await (await fetch("/api/auth/session")).json();
    return check(s && s.user && s.user.email === email.toLowerCase(), `sign in as ${email}`, JSON.stringify(s).slice(0, 120));
  }
  /** Signs in with a generated staff login; if the site asks for a new password first, sets one. */
  async function staffSignIn(cred) {
    if (!(await signIn(cred.email, cred.password))) return false;
    const res = await fetch("/dashboard");
    if (!res.url.includes("/set-password")) return true;
    const next = `${cred.password}-Rehearsal9`;
    const r = await call("POST", "/api/me/password", { currentPassword: cred.password, newPassword: next });
    if (!check(r.status === 200, `${cred.name} chooses a new password at first sign-in`, err(r))) return false;
    cred.password = next;
    return signIn(cred.email, cred.password);
  }
  /** Loads pages as the signed-in user and checks they render. */
  async function pages(who, paths) {
    for (const p of paths) {
      const res = await fetch(p);
      const html = await res.text();
      const broken = /Application error|Something went wrong|Internal Server Error/i.test(html);
      check(res.ok && !res.redirected && !broken, `${who} page ${p}`, `${res.status}${res.redirected ? " redirected to " + res.url : ""}${broken ? " shows an error" : ""}`);
    }
  }

  let r;
  const now = Date.now();
  const iso = (mins) => new Date(now + mins * 60_000).toISOString();

  try {
    // ---------- Public ----------
    await signOut();
    await pages("public", ["/", "/hackathons", "/login", "/register", "/verify"]);

    // ---------- Admin sets up the event ----------
    if (!(await signIn(o.adminEmail, o.adminPassword))) throw new Error("Admin sign-in failed; stopping.");
    await pages("admin", ["/dashboard", "/admin/hackathons", "/admin/users", "/admin/staff", "/admin/sponsors", "/admin/announcements", "/admin/audit"]);

    r = await call("POST", "/api/hackathons", {
      title: `[TEST] Mock Hackathon ${stamp}`,
      tagline: "Rehearsal event. Safe to delete.",
      description: "Automated rehearsal of a full event. Everything in it is test data and can be deleted.",
      mode: "IN_PERSON",
      location: "Test Hall",
      registrationOpensAt: iso(-60),
      registrationClosesAt: iso(180),
      startsAt: iso(-30),
      endsAt: iso(300),
      submissionDeadline: iso(240),
      minTeamSize: 1,
      maxTeamSize: 4,
      requireApproval: true,
      rules: "Be kind. Test data only.",
      prizes: "Bragging rights",
    });
    if (!check(r.status === 201, "admin creates event", err(r))) throw new Error("Can't continue without the event.");
    const H = r.json.hackathon;
    const hid = H.id;
    const slug = H.slug;
    created.hackathon = { id: hid, slug, title: H.title };

    r = await call("POST", `/api/hackathons/${hid}/tracks`, { name: "Open Track", description: "Anything goes" });
    check(r.status === 201, "add track", err(r));
    const trackId = r.json && r.json.track && r.json.track.id;
    const critIds = [];
    for (const c of [{ name: "Impact", weight: 2, maxScore: 10 }, { name: "Execution", weight: 1, maxScore: 10 }]) {
      r = await call("POST", `/api/hackathons/${hid}/criteria`, c);
      check(r.status === 201, `add criterion ${c.name}`, err(r));
      if (r.json && r.json.criterion) critIds.push(r.json.criterion.id);
    }
    // New events start with default criteria; read every id from the setup page's data.
    {
      const html = (await (await fetch(`/admin/hackathons/${hid}/setup`)).text()).replace(/\\"/g, '"');
      // Rubric presets on the same page also have "criteria" lists, but without ids.
      for (let at = html.indexOf('"criteria":['); at >= 0; at = html.indexOf('"criteria":[', at + 1)) {
        let depth = 0, i = at + 11;
        for (; i < html.length; i++) { if (html[i] === "[") depth++; else if (html[i] === "]" && --depth === 0) break; }
        try { for (const c of JSON.parse(html.slice(at + 11, i + 1))) if (c.id && !critIds.includes(c.id)) critIds.push(c.id); } catch { /* fall through */ }
      }
      check(critIds.length >= 3, `setup page lists judging criteria (${critIds.length})`);
    }
    r = await call("POST", `/api/hackathons/${hid}/status`, { status: "PUBLISHED" });
    check(r.status === 200, "publish event", err(r));

    // Staff accounts the way organisers will make them on the day.
    r = await call("POST", "/api/admin/staff-accounts", { role: "JUDGE", hackathonId: hid, people: [{ name: "TEST Judge A", email: "" }, { name: "TEST Judge B", email: "" }] });
    check(r.status === 201 && r.json.credentials.length === 2, "create 2 judge accounts", err(r));
    const judges = (r.json && r.json.credentials) || [];
    r = await call("POST", "/api/admin/staff-accounts", { role: "VOLUNTEER", hackathonId: hid, people: [{ name: "TEST Volunteer", email: "" }] });
    check(r.status === 201, "create volunteer account", err(r));
    const vol = r.json && r.json.credentials && r.json.credentials[0];
    r = await call("POST", "/api/admin/staff-accounts", { role: "MENTOR", hackathonId: hid, people: [{ name: "TEST Mentor", email: "" }] });
    check(r.status === 201, "create mentor account", err(r));
    const mentor = r.json && r.json.credentials && r.json.credentials[0];
    for (const c of [...judges, vol, mentor].filter(Boolean)) created.users.push(c.email);

    // Existing demo staff join the event the classic way.
    for (const [email, role] of [[o.judgeEmail, "JUDGE"], [o.volunteerEmail, "VOLUNTEER"], [o.mentorEmail, "MENTOR"]]) {
      if (!email) continue;
      r = await call("POST", `/api/hackathons/${hid}/staff`, { email, role });
      check(r.status === 201, `add ${email} as ${role.toLowerCase()}`, err(r));
    }
    if (o.sponsorId) {
      r = await call("POST", `/api/hackathons/${hid}/sponsors`, { sponsorId: o.sponsorId, tier: "PARTNER", challenge: "Test challenge" });
      check(r.status === 201, "attach sponsor", err(r));
    }
    r = await call("POST", "/api/announcements", { hackathonId: hid, title: "TEST: Welcome", body: "Rehearsal announcement.", audience: "EVERYONE", notify: true });
    check(r.status === 201, "post announcement", err(r));
    await pages("admin", ["setup", "people", "registrations", "teams", "submissions", "judging", "operations", "schedule", "sponsors", "certificates", "edit", ""].map((p) => `/admin/hackathons/${hid}${p ? "/" + p : ""}`));
    await pages("public", [`/hackathons/${slug}`]);

    // ---------- Participants register ----------
    const parts = [];
    for (let i = 1; i <= 3; i++) {
      const email = `test-mock-p${i}-${stamp}@hnx.local`;
      await signOut();
      r = await call("POST", "/api/auth/register", { name: `TEST Participant ${i}`, email, password: testPassword });
      check(r.status === 201, `participant ${i} signs up`, err(r));
      created.users.push(email);
      parts.push({ email });
    }
    // P1 registers with a team; P2 solo then is invited; P3 registers and gets waitlisted.
    await signIn(parts[0].email, testPassword);
    r = await call("POST", `/api/hackathons/${hid}/register`, { motivation: "Test run", experience: "INTERMEDIATE", teamName: `TEST Team ${stamp}` });
    check(r.status === 201 && r.json.registration.status === "PENDING", "P1 registers with a team (pending approval)", err(r));
    r = await call("POST", `/api/hackathons/${hid}/register`, {});
    check(r.status === 409, "duplicate registration refused", err(r));
    for (const i of [1, 2]) {
      await signIn(parts[i].email, testPassword);
      r = await call("POST", `/api/hackathons/${hid}/register`, { experience: "BEGINNER" });
      check(r.status === 201, `P${i + 1} registers`, err(r));
      parts[i].regId = r.json && r.json.registration && r.json.registration.id;
    }

    await signIn(o.adminEmail, o.adminPassword);
    r = await call("GET", `/api/hackathons/${hid}/export?type=registrations`);
    check(r.status === 200 && r.text.startsWith("name,email") && r.text.includes("TEST Participant 3"), "registrations CSV lists everyone", err(r));
    // Find registration ids from the CSV-independent desk search.
    r = await call("GET", `/api/hackathons/${hid}/desk/search?q=TEST Participant`);
    const regs = (r.json && r.json.results) || [];
    check(regs.length === 3, "desk search finds the 3 participants", err(r));
    const regOf = (n) => regs.find((x) => x.name === `TEST Participant ${n}`);
    const ids = [1, 2].map((n) => regOf(n)).filter(Boolean).map((x) => x.registrationId);
    r = await call("POST", `/api/hackathons/${hid}/registrations`, { ids, status: "APPROVED" });
    check(r.status === 200, "admin approves P1 and P2", err(r));
    const p3 = regOf(3);
    if (p3) {
      r = await call("POST", `/api/hackathons/${hid}/registrations`, { ids: [p3.registrationId], status: "WAITLISTED", note: "Test waitlist" });
      check(r.status === 200, "admin waitlists P3", err(r));
    }

    // ---------- Team forms ----------
    await signIn(parts[0].email, testPassword);
    r = await call("GET", "/api/teams");
    const team = r.json && r.json.teams && r.json.teams.find((t) => t.hackathonId === hid || (t.hackathon && t.hackathon.id === hid));
    if (!check(!!team, "P1's team exists", err(r))) throw new Error("No team.");
    r = await call("POST", `/api/teams/${team.id}/invites`, { email: parts[1].email });
    check(r.status === 201, "P1 invites P2", err(r));
    const inviteId = r.json && r.json.invitation && r.json.invitation.id;
    await pages("participant", ["/dashboard", "/teams", `/teams/${team.id}`, `/my/events/${slug}`, "/my/events", "/notifications", "/profile"]);

    await signIn(parts[1].email, testPassword);
    r = await call("POST", `/api/invitations/${inviteId}`, { accept: true });
    check(r.status === 200, "P2 accepts the invite", err(r));
    r = await call("POST", `/api/hackathons/${hid}/help`, { title: "TEST: Wi-Fi down", description: "Rehearsal help request.", location: "Table 4" });
    check(r.status === 201, "P2 asks for help", err(r));
    const helpId = r.json && r.json.request && r.json.request.id;
    r = await call("POST", `/api/hackathons/${hid}/mentor-requests`, { teamId: team.id, topic: "TEST: API design", details: "Rehearsal mentoring request." });
    check(r.status === 201, "team asks for a mentor", err(r));
    const mreqId = r.json && r.json.request && r.json.request.id;
    r = await call("POST", `/api/hackathons/${hid}/assistant`, { question: "When are submissions due?" });
    check(r.status === 200, "event assistant answers", err(r));

    // ---------- Volunteer desk ----------
    if (vol && (await staffSignIn(vol))) {
      await pages("volunteer", ["/dashboard", "/volunteer", `/volunteer/${hid}`]);
      r = await call("GET", `/api/hackathons/${hid}/desk/search?q=TEST Participant 1`);
      const hit = r.json && r.json.results && r.json.results[0];
      check(!!hit, "volunteer finds P1 at the desk", err(r));
      if (hit) {
        r = await call("POST", `/api/hackathons/${hid}/desk/check-in`, { registrationId: hit.registrationId });
        check(r.status === 200, "volunteer checks P1 in", err(r));
      }
      r = await call("POST", `/api/hackathons/${hid}/desk/walk-in`, { name: "TEST Walk In", email: `test-walkin-${stamp}@hnx.local`, checkIn: true });
      check(r.status === 201, "volunteer registers a walk-in", err(r));
      created.users.push(`test-walkin-${stamp}@hnx.local`);
      if (helpId) {
        r = await call("PATCH", `/api/help/${helpId}`, { claim: true });
        check(r.status === 200, "volunteer claims the help request", err(r));
        r = await call("PATCH", `/api/help/${helpId}`, { status: "RESOLVED" });
        check(r.status === 200, "volunteer resolves it", err(r));
      }
    }
    if (o.volunteerEmail && (await signIn(o.volunteerEmail, o.demoPassword))) {
      await pages("demo volunteer", [`/volunteer/${hid}`]);
    }

    // ---------- Mentor ----------
    if (mentor && (await staffSignIn(mentor))) {
      await pages("mentor", ["/dashboard", "/mentor", `/mentor/${hid}`]);
      if (mreqId) {
        r = await call("PATCH", `/api/mentor-requests/${mreqId}`, { action: "accept", response: "TEST: see you at table 4" });
        check(r.status === 200, "mentor accepts the request", err(r));
        r = await call("PATCH", `/api/mentor-requests/${mreqId}`, { action: "resolve" });
        check(r.status === 200, "mentor resolves it", err(r));
      }
      r = await call("POST", `/api/hackathons/${hid}/mentor-slots`, { startsAt: iso(60), endsAt: iso(120), slotMinutes: 20, topic: "TEST office hours" });
      check(r.status === 201, "mentor opens office hours", err(r));
    }
    if (o.mentorEmail && (await signIn(o.mentorEmail, o.demoPassword))) await pages("demo mentor", [`/mentor/${hid}`]);

    // ---------- Submission ----------
    await signIn(parts[0].email, testPassword);
    await pages("participant", [`/teams/${team.id}/submission`]);
    r = await call("PUT", `/api/teams/${team.id}/submission`, { title: "x", description: "", submit: true });
    check(r.status === 400, "invalid submission refused", err(r));
    r = await call("PUT", `/api/teams/${team.id}/submission`, {
      title: "TEST FloodBoard", tagline: "Rehearsal project", description: "A rehearsal submission used to test judging.",
      technologies: ["Next.js", "Postgres"], githubUrl: "https://github.com/example/test", liveUrl: "https://example.com",
      trackId, submit: true,
    });
    check(r.status === 200 && r.json.submission.status === "SUBMITTED", "P1 submits the project", err(r));
    const submissionId = r.json && r.json.submission && r.json.submission.id;

    // ---------- Judging ----------
    await signIn(o.adminEmail, o.adminPassword);
    r = await call("POST", `/api/hackathons/${hid}/judging/assign`, { mode: "auto", judgesPerProject: 2 });
    check(r.status === 200, "admin auto-assigns judges", err(r));
    for (const j of judges) {
      if (!(await staffSignIn(j))) continue;
      await pages(`judge ${j.name}`, ["/dashboard", "/judge", `/judge/h/${slug}`]);
      // Assigned already, or claim it from the judge portal.
      r = await call("POST", `/api/hackathons/${hid}/judging/claim`, { submissionId });
      check(r.status === 200, `${j.name} opens the project`, err(r));
      const aid = r.json && r.json.assignmentId;
      if (!aid) continue;
      await pages(`judge ${j.name}`, [`/judge/${aid}`, `/judge/h/${slug}/${team.id}`]);
      r = await call("PUT", `/api/evaluations/${aid}`, { scores: {}, comments: "", submit: true });
      check(r.status === 400, "incomplete scorecard refused", err(r));
      const scores = {};
      critIds.forEach((c, i) => (scores[c] = 6 + (i % 4)));
      r = await call("PUT", `/api/evaluations/${aid}`, { scores, comments: "TEST score", submit: true });
      check(r.status === 200, `${j.name} submits scores`, err(r));
    }
    if (o.judgeEmail && (await signIn(o.judgeEmail, o.demoPassword))) await pages("demo judge", ["/judge", `/judge/h/${slug}`]);

    // ---------- Sponsor ----------
    if (o.sponsorEmail && (await signIn(o.sponsorEmail, o.demoPassword))) {
      await pages("sponsor", ["/dashboard", "/sponsor"].concat(o.sponsorId ? [`/sponsor/${hid}`] : []));
      if (o.sponsorId) {
        r = await call("GET", `/api/hackathons/${hid}/talent`);
        check(r.status === 200, "sponsor downloads talent list", err(r));
      }
    }

    // ---------- Results & certificates ----------
    await signIn(o.adminEmail, o.adminPassword);
    r = await call("GET", `/api/hackathons/${hid}/results`);
    check(r.status === 200 && r.json.leaderboard.length >= 1, "live leaderboard", err(r));
    r = await call("POST", `/api/hackathons/${hid}/results`, { publish: true, finalistCount: 1, awards: submissionId ? [{ submissionId, award: "TEST Winner" }] : [] });
    check(r.status === 200, "admin publishes results", err(r));
    r = await call("POST", `/api/hackathons/${hid}/certificates`);
    check(r.status === 200, "admin issues certificates", err(r));
    await pages("public", [`/hackathons/${slug}/results`]);

    await signIn(parts[0].email, testPassword);
    const certsHtml = await (await fetch("/my/certificates")).text();
    const code = (certsHtml.match(/\/verify\/([A-Za-z0-9-]+)/) || [])[1];
    check(!!code, "P1 sees a certificate");
    if (code) {
      const pdf = await fetch(`/api/certificates/${code}/pdf`);
      const head = new Uint8Array(await pdf.arrayBuffer()).slice(0, 5);
      check(pdf.ok && String.fromCharCode(...head) === "%PDF-", "certificate PDF downloads");
      await signOut();
      await pages("public", [`/verify/${code}`]);
    }

    // ---------- Security spot checks ----------
    await signIn(parts[2].email, testPassword);
    r = await call("POST", `/api/hackathons/${hid}/results`, { publish: false });
    check(r.status === 403, "participant can't change results", err(r));
    r = await call("PATCH", "/api/admin/users/x", { role: "ADMIN" });
    check(r.status === 403, "participant can't make themselves admin", err(r));
    r = await call("GET", `/api/hackathons/${hid}/desk/search?q=TEST`);
    check(r.status === 403, "participant can't use the volunteer desk", err(r));
    await signOut();
  } catch (e) {
    check(false, "run stopped early", String(e && e.message ? e.message : e));
  }
  return { ok: failures.length === 0, failures, log, created };
}
if (typeof module !== "undefined") module.exports = { hnxRehearsal };
