/* Fairer scoring and the winners on the big screen: 10 teams and 4 judges, where
 * a strict judge had to skip two teams. First the sums on their own, then the
 * organiser's pages and the projector. Needs a seeded database and the app running. */
require("tsx/cjs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");
const { fairScores } = require("../../lib/fair-scoring.ts");
const { BASE, ART, launch, isExpectedConsoleError } = require("./_helpers.cjs");

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const marksOf = (table) => Object.entries(table).flatMap(([judgeId, row]) => Object.entries(row).map(([teamId, score]) => ({ judgeId, teamId, score })));
const averageOf = (marks, teamId) => { const v = marks.filter((m) => m.teamId === teamId).map((m) => m.score); return v.reduce((a, b) => a + b, 0) / v.length; };

// ── 1. The sums ───────────────────────────────────────────────────────
{
  const everyone = marksOf({ strict: { A: 40, B: 55, C: 30 }, kind: { A: 85, B: 90, C: 95 }, flat: { A: 70, B: 70, C: 70 } });
  ok([...fairScores(everyone).change.values()].every((c) => c === 0), "same judges for every team: nothing changes, even with a judge who gives everyone the same");
  ok(fairScores(everyone).lean.get("strict") < -10 && fairScores(everyone).lean.get("kind") > 10, "the strict and the generous judge are recognised");

  // B is the better team for both judges who saw it, but only A escaped the strict judge.
  const skipped = marksOf({ strict: { B: 50, C: 40, D: 45, E: 42 }, x: { A: 75, B: 80, C: 70, D: 75, E: 72 }, y: { A: 75, B: 80, C: 70, D: 75, E: 72 } });
  const s = fairScores(skipped);
  const fair = (t) => averageOf(skipped, t) + s.change.get(t);
  ok(averageOf(skipped, "A") > averageOf(skipped, "B") && fair("B") > fair("A"), "a team no longer wins by missing the strict judge");

  const apart = fairScores(marksOf({ x: { A: 90, B: 80 }, y: { C: 50, D: 40 } }));
  ok(!apart.linked && [...apart.change.values()].every((c) => c === 0), "judges with no team in common: nothing is guessed, and it says so");
  const none = fairScores([]);
  ok(none.linked && none.change.size === 0, "no marks yet: nothing breaks");
  const one = fairScores(marksOf({ x: { A: 0, B: 100 } }));
  ok(one.linked && one.change.get("A") === 0, "one judge: nothing changes");

  // Many made-up events where the right answer is known: 10 teams, 4 judges, some teams skipped.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bell = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  let plainOff = 0, fairOff = 0, plainWins = 0, fairWins = 0;
  const N = 2000;
  for (let n = 0; n < N; n++) {
    const teams = Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, good: 65 + 10 * bell() }));
    const marks = [];
    for (let j = 0; j < 4; j++) {
      const lean = 8 * bell();
      for (const t of teams) if (rnd() > 0.2) marks.push({ teamId: t.id, judgeId: `j${j}`, score: t.good + lean + 4 * bell() });
    }
    const seen = teams.filter((t) => marks.some((m) => m.teamId === t.id));
    const { change } = fairScores(marks);
    const best = (f) => seen.reduce((a, b) => (f(b) > f(a) ? b : a)).id;
    const plain = (t) => averageOf(marks, t.id), adjusted = (t) => plain(t) + change.get(t.id);
    const right = best((t) => t.good);
    if (best(plain) === right) plainWins++;
    if (best(adjusted) === right) fairWins++;
    const spread = (f) => { const d = seen.map((t) => f(t) - t.good), m = d.reduce((a, b) => a + b, 0) / d.length; return d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length; };
    plainOff += spread(plain); fairOff += spread(adjusted);
  }
  ok(fairOff < plainOff * 0.8 && fairWins > plainWins, `closer to the truth over ${N} made-up events (error ${Math.sqrt(plainOff / N).toFixed(1)} → ${Math.sqrt(fairOff / N).toFixed(1)} points, right winner ${(100 * plainWins / N).toFixed(0)}% → ${(100 * fairWins / N).toFixed(0)}%)`);
}

// ── 2. In the app ─────────────────────────────────────────────────────
const db = new PrismaClient();
const H = "fairhack0001", SLUG = "fair-hack";
const TEAMS = ["Lucky Seven", "True Best", "Third Wave", "Fourth Bit", "Fifth Loop", "Sixth Sense", "Night Owls", "Pixel Pals", "Byte Club", "Null Set"];
// Out of 10. The strict judge had to skip Lucky Seven.
const MARKS = { "Dr. Strict": [null, 6, 5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5], "Ms. Even": [8, 8.5, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4], "Mr. Fair": [8, 8.5, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4] };

(async () => {
  await db.$executeRaw`delete from "RateLimit"`;
  await db.hackathon.deleteMany({ where: { id: H } });
  await db.user.deleteMany({ where: { email: { endsWith: "@fair.test" } } });
  const admin = await db.user.findFirstOrThrow({ where: { email: "admin@hacknexus.dev" } });
  const ago = (h) => new Date(Date.now() - h * 3600_000);
  await db.hackathon.create({ data: { id: H, slug: SLUG, title: "Fair Hack", description: "Test event", status: "PUBLISHED", createdById: admin.id, registrationOpensAt: ago(72), registrationClosesAt: ago(48), startsAt: ago(10), endsAt: ago(-2), submissionDeadline: ago(1), criteria: { create: { name: "Overall", weight: 100, maxScore: 10, order: 0 } } } });
  const criterion = await db.judgingCriterion.findFirstOrThrow({ where: { hackathonId: H } });
  const person = (name, role) => db.user.create({ data: { name, email: `${name.toLowerCase().replace(/\W+/g, "-")}@fair.test`, password: "x", role } });
  const judges = {};
  for (const name of Object.keys(MARKS)) {
    judges[name] = await person(name, "JUDGE");
    await db.eventStaff.create({ data: { hackathonId: H, userId: judges[name].id, role: "JUDGE" } });
  }
  for (const [i, name] of TEAMS.entries()) {
    const lead = await person(`Lead ${name}`, "PARTICIPANT");
    const team = await db.team.create({ data: { hackathonId: H, name, leaderId: lead.id, members: { create: { hackathonId: H, userId: lead.id, role: "LEADER" } } } });
    const sub = await db.submission.create({ data: { hackathonId: H, teamId: team.id, title: `Project ${name}`, description: "x", status: "SUBMITTED", submittedAt: ago(2) } });
    for (const [judge, row] of Object.entries(MARKS)) {
      if (row[i] == null) continue;
      await db.judgeAssignment.create({ data: { hackathonId: H, judgeId: judges[judge].id, submissionId: sub.id, evaluation: { create: { submissionId: sub.id, judgeId: judges[judge].id, status: "SUBMITTED", submittedAt: ago(1), scores: { create: { criterionId: criterion.id, value: row[i] } } } } } });
    }
  }

  const browser = await launch();
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2 });
    const a = await ctx.newPage();
    const watch = (page) => {
      page.on("console", (m) => { if (m.type() === "error" && !isExpectedConsoleError(m.text())) errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("dialog", (d) => d.accept());
    };
    watch(a);
    const look = (page, name) => page.screenshot({ path: path.join(ART, "shots", `results-${name}.png`) });
    await a.goto(`${BASE}/login`);
    await a.fill("#email", "admin@hacknexus.dev"); await a.fill("#password", "Password123");
    await a.click("button[type=submit]"); await a.waitForURL("**/dashboard");
    const api = `${BASE}/api/hackathons/${H}`;
    const board = async () => (await (await ctx.request.get(`${api}/results`)).json()).leaderboard;
    const put = (url, data) => ctx.request.put(`${api}/${url}`, { data });

    let rows = await board();
    ok(rows[0].teamName === "True Best" && rows[1].teamName === "Lucky Seven" && rows[1].averageRank === 1 && rows[1].fairRank === 2, `new events use fairer scoring: ${rows[0].teamName} ${rows[0].score}, ${rows[1].teamName} ${rows[1].score} (was ${rows[1].average})`);

    await a.goto(`${BASE}/admin/hackathons/${H}/judging`);
    const card = a.getByTestId("fair-scoring");
    ok(/Plain average: 1\. Lucky Seven, 2\. True Best.*Adjusted: 1\. True Best, 2\. Lucky Seven/.test(await a.getByTestId("fair-top3").innerText()), "the organiser is told that the top 3 changes");
    ok(/Dr\. Strict\s*about \d+\.\d lower/.test(await card.innerText()), "the strict judge is named");
    ok((await a.getByLabel("Award for Project True Best").inputValue()) === "Winner", "awards follow the adjusted ranking");
    await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: path.join(ART, "shots", "results-fair-card.png") });

    await card.getByRole("checkbox").click();
    await a.getByText("Ranking by the plain average").first().waitFor();
    rows = await board();
    ok(rows[0].teamName === "Lucky Seven" && rows[0].score === rows[0].average, "switched off, the plain average decides");
    ok((await put("fair-scoring", { on: true })).ok() && (await board())[0].teamName === "True Best", "and switched back on");

    // Reveal: third, second, first, with only what's been revealed sent out.
    await a.goto(`${BASE}/admin/hackathons/${H}/judging`);
    await a.getByRole("link", { name: "Reveal winners on the screen" }).click();
    await a.waitForURL("**/screen");
    ok(/Lucky Seven \(2 of 3\)/.test(await a.getByTestId("reveal-missing").innerText()), "a team with a mark missing is pointed out before the reveal");
    const { displayKey } = await db.hackathon.findUniqueOrThrow({ where: { id: H }, select: { displayKey: true } });
    const guest = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const screen = await guest.newPage(); watch(screen);
    const sent = async () => (await (await guest.request.get(`${BASE}/api/screen/${SLUG}?k=${displayKey}`)).json()).reveal;
    await a.getByRole("button", { name: /Results reveal/ }).click();
    await screen.goto(`${BASE}/screen/${SLUG}?k=${displayKey}`);
    await screen.getByText("And the results are…").waitFor();
    for (const [place, name] of [[3, "Third Wave"], [2, "Lucky Seven"], [1, "True Best"]]) {
      await a.getByRole("button", { name: `Reveal #${place}` }).click();
      await screen.getByText(`Project ${name}`).first().waitFor({ timeout: 8000 });
      ok((await sent()).revealed.length === 4 - place, `number ${place} is ${name}, and only the places so far were sent`);
      await look(screen, `reveal-${place}`);
    }
    await a.getByRole("button", { name: "All revealed" }).waitFor();
    await look(a, "projector-tab");

    // A tie for third: both teams are shown.
    const fourth = await db.score.findMany({ where: { evaluation: { submission: { team: { name: { in: ["Third Wave", "Fourth Bit"] }, hackathonId: H } } } }, include: { evaluation: true } });
    for (const s of fourth) await db.score.update({ where: { id: s.id }, data: { value: 7 } });
    await put("tie-break", { autoTieBreak: false });
    await put("screen", { action: "reveal", step: "reset", revealLimit: 3 });
    for (let i = 0; i < 6; i++) await put("screen", { action: "reveal", step: "next" });
    const tied = await sent();
    ok(tied.total === 4 && tied.done && tied.revealed.map((r) => r.place).join() === "3,3,2,1", `a tie for third shows both teams (${tied.revealed.map((r) => `${r.place} ${r.team}`).join(", ")})`);
    // Scores taken back in the middle of a reveal: fewer teams than were shown.
    await db.evaluation.updateMany({ where: { submission: { hackathonId: H, team: { name: { notIn: ["True Best", "Lucky Seven"] } } } }, data: { status: "DRAFT" } });
    ok((await sent()).revealed.length === 2, "fewer teams than were revealed: all that are left still show");

    ok((await ctx.request.post(`${api}/results`, { data: { publish: true, finalistCount: 1, awards: [] } })).ok(), "results published");
    const saved = await db.resultEntry.findFirst({ where: { hackathonId: H, rank: 1 }, include: { submission: true } });
    ok(saved.submission.title === "Project True Best", "the published ranking is the adjusted one");
    ok((await put("fair-scoring", { on: false })).status() === 400, "after publishing, the switch is locked");
    await screen.goto(`${BASE}/hackathons/${SLUG}/results`);
    ok(await screen.getByText(/adjusted for how strict or generous/).isVisible(), "the public page says scores were adjusted");
    ok((await guest.request.put(`${api}/fair-scoring`, { data: { on: false } })).status() === 401, "only organisers can change it");
    ok(errors.length === 0, `no page errors ${[...new Set(errors)].join(" | ")}`);
  } finally {
    await browser.close();
    await db.$disconnect();
  }
  console.log(fails ? `\n${fails} failed` : "\nAll passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
