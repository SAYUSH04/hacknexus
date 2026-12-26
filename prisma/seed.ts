/**
 * Demo data so every screen has something real to show.
 * Run: npm run db:seed   (safe to re-run: it wipes and recreates demo data)
 *
 * On a local database every demo account uses the password "Password123".
 * That password is public, so for any other database the seed stops unless you
 * set your own SEED_PASSWORD (12+ characters).
 */
import { PrismaClient, type Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

const prisma = new PrismaClient();
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const now = Date.now();
const at = (offsetMs: number) => new Date(now + offsetMs);
const code = () => randomBytes(18).toString("base64url");
const certCode = () => `HNX-${randomBytes(2).toString("hex").toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

const CRITERIA = [
  { name: "Innovation", description: "How original and creative is the idea?", weight: 25, maxScore: 10 },
  { name: "Technical implementation", description: "Quality, complexity and completeness of the build.", weight: 25, maxScore: 10 },
  { name: "Problem relevance", description: "How well does it address a real problem?", weight: 20, maxScore: 10 },
  { name: "Design and usability", description: "Is it intuitive and pleasant to use?", weight: 15, maxScore: 10 },
  { name: "Presentation", description: "Clarity of the demo and pitch.", weight: 15, maxScore: 10 },
];

/** The demo password is public, so it must never end up on a site people can reach. */
function seedPassword() {
  const own = process.env.SEED_PASSWORD;
  let host = "";
  try {
    host = new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    /* treated as not local */
  }
  if (!own && ["localhost", "127.0.0.1", "[::1]"].includes(host)) return "Password123";
  if (!own || own.length < 12 || /password123/i.test(own)) {
    throw new Error("This isn't a local database. The seed wipes it and creates demo accounts, including an admin.\nIf that's what you want, set SEED_PASSWORD to a private password of 12+ characters first.");
  }
  return own;
}

async function main() {
  const plain = seedPassword();
  console.log("Clearing existing data…");
  await prisma.$transaction([
    prisma.auditLog.deleteMany(), prisma.rateLimit.deleteMany(), prisma.notification.deleteMany(), prisma.certificate.deleteMany(),
    prisma.hackathon.deleteMany(), prisma.passwordResetToken.deleteMany(), prisma.user.deleteMany(), prisma.sponsor.deleteMany(),
  ]);

  const password = await bcrypt.hash(plain, 12);
  const mk = (name: string, email: string, role: Prisma.UserCreateInput["role"], extra: Partial<Prisma.UserCreateInput> = {}) =>
    prisma.user.create({ data: { name, email, password, role, ...extra } });

  const admin = await mk("Aarav Admin", "admin@hacknexus.dev", "ADMIN", { organization: "HackNexus" });
  const judges = await Promise.all([
    mk("Priya Raman", "judge1@hacknexus.dev", "JUDGE", { organization: "Acme Labs" }),
    mk("Daniel Okafor", "judge2@hacknexus.dev", "JUDGE", { organization: "Northwind" }),
    mk("Mei Chen", "judge3@hacknexus.dev", "JUDGE", { organization: "Globex" }),
  ]);
  const volunteers = await Promise.all([
    mk("Sam Volunteer", "volunteer1@hacknexus.dev", "VOLUNTEER"),
    mk("Ria Kapoor", "volunteer2@hacknexus.dev", "VOLUNTEER"),
  ]);
  const people = [
    ["Ananya Iyer", ["React", "UI design"]], ["Kabir Shah", ["Node.js", "PostgreSQL"]], ["Zara Khan", ["Python", "ML"]],
    ["Rohan Das", ["Flutter", "Firebase"]], ["Ishita Nair", ["Figma", "Research"]], ["Vikram Rao", ["Go", "DevOps"]],
    ["Neha Joshi", ["Next.js", "TypeScript"]], ["Arjun Mehta", ["Rust", "WebAssembly"]], ["Sara Ali", ["Data viz", "D3"]],
    ["Dev Patel", ["Solidity", "Web3"]], ["Tara Singh", ["Swift", "iOS"]], ["Omar Farooq", ["Kotlin", "Android"]],
  ] as const;
  const profiles: [string[], "BEGINNER" | "INTERMEDIATE" | "ADVANCED", string][] = [
    [["Health", "Accessibility"], "ADVANCED", "Frontend"], [["Fintech", "Open data"], "INTERMEDIATE", "Backend"], [["Health", "Climate"], "ADVANCED", "ML"],
    [["Fintech", "Education"], "BEGINNER", "Mobile"], [["Education", "Health"], "INTERMEDIATE", "Design"], [["Climate", "Infrastructure"], "ADVANCED", "DevOps"],
    [["Fintech", "Developer tools"], "INTERMEDIATE", "Full stack"], [["Developer tools", "Climate"], "ADVANCED", "Systems"], [["Climate", "Civic tech"], "BEGINNER", "Data"],
    [["Fintech", "Web3"], "INTERMEDIATE", "Smart contracts"], [["Health", "Education"], "BEGINNER", "Mobile"], [["Education", "Civic tech"], "INTERMEDIATE", "Mobile"],
  ];
  const participants = await Promise.all(
    people.map(([name, skills], i) =>
      mk(name, `participant${i + 1}@hacknexus.dev`, "PARTICIPANT", {
        skills: [...skills], organization: i % 2 ? "IIT Bombay" : "BITS Pilani",
        interests: profiles[i]![0], experienceLevel: profiles[i]![1], preferredRole: profiles[i]![2], shareWithSponsors: i % 3 !== 2,
      }),
    ),
  );
  const mentors = await Promise.all([
    mk("Leela Menon", "mentor1@hacknexus.dev", "MENTOR", { organization: "Former CTO, ClinicFlow", skills: ["Product", "Health tech", "Pitching"], bio: "Helps teams cut scope and tell a clear story." }),
    mk("Jonas Weber", "mentor2@hacknexus.dev", "MENTOR", { organization: "Staff engineer", skills: ["Backend", "PostgreSQL", "ML ops"], bio: "Debugging, data models and getting demos to run." }),
  ]);
  const sponsorRep = await mk("Maya Sponsor", "sponsor1@hacknexus.dev", "SPONSOR");

  // ── 1. Finished event with published results ──────────────────────────
  const past = await prisma.hackathon.create({
    data: {
      slug: "monsoon-build-2026", title: "Monsoon Build 2026", tagline: "36 hours of building for flood-ready cities.",
      description: "Monsoon Build brings students and early-career engineers together to prototype tools that help cities prepare for and respond to flooding.\n\nExpect mentors from civic tech, open datasets from municipal partners and a lot of chai.",
      mode: "IN_PERSON", location: "Bengaluru · Innovation Hub", status: "PUBLISHED",
      registrationOpensAt: at(-60 * DAY), registrationClosesAt: at(-35 * DAY), startsAt: at(-30 * DAY), endsAt: at(-28 * DAY), submissionDeadline: at(-28.2 * DAY),
      maxParticipants: 120, minTeamSize: 2, maxTeamSize: 4, requireApproval: true,
      rules: "1. All code must be written during the event.\n2. Teams of 2–4.\n3. Open-source libraries are allowed.\n4. Be kind.", prizes: "Winner: ₹1,00,000\n1st Runner-up: ₹50,000\n2nd Runner-up: ₹25,000",
      certificateSignatory: "Aarav Admin", certificateSignatoryTitle: "Lead Organiser", createdById: admin.id, resultsPublishedAt: at(-27 * DAY), fairScoring: false,
      criteria: { create: CRITERIA.map((c, order) => ({ ...c, order })) },
      tracks: { create: [{ name: "Early warning", order: 0 }, { name: "Relief logistics", order: 1 }] },
    },
    include: { criteria: true, tracks: true },
  });

  // ── 2. Live event: hacking in progress ────────────────────────────────
  const live = await prisma.hackathon.create({
    data: {
      slug: "nexus-hack-winter", title: "Nexus Hack: Winter Edition", tagline: "48 hours. Any stack. Build something people will use.",
      description: "Our flagship winter hackathon. Pick a track, form a team of up to four and ship a working prototype by Sunday afternoon.\n\nWe provide food, Wi-Fi, cloud credits and mentors on call through the night.",
      mode: "HYBRID", location: "Pune · Campus Auditorium + online", status: "PUBLISHED",
      registrationOpensAt: at(-20 * DAY), registrationClosesAt: at(-2 * DAY), startsAt: at(-6 * HOUR), endsAt: at(42 * HOUR), submissionDeadline: at(40 * HOUR),
      maxParticipants: 200, minTeamSize: 1, maxTeamSize: 4, requireApproval: true,
      rules: "Teams of 1–4. Submit a repo link and a 2-minute demo video. Projects started before the event are not eligible.",
      prizes: "Grand prize: ₹2,00,000 + incubation interview\nBest AI project: ₹50,000\nBest design: ₹25,000", contactEmail: "team@hacknexus.dev",
      certificateSignatory: "Aarav Admin", certificateSignatoryTitle: "Lead Organiser", createdById: admin.id,
      criteria: { create: CRITERIA.map((c, order) => ({ ...c, order })) },
      tracks: { create: [{ name: "AI for good", description: "Use AI to tackle a social problem.", order: 0 }, { name: "Fintech", description: "Payments, savings and financial inclusion.", order: 1 }, { name: "Open innovation", order: 2 }] },
    },
    include: { criteria: true, tracks: true },
  });
  await prisma.problemStatement.createMany({
    data: [
      { hackathonId: live.id, trackId: live.tracks[0]!.id, title: "Triage for rural clinics", description: "Help community health workers prioritise patients with limited connectivity.", order: 0 },
      { hackathonId: live.id, trackId: live.tracks[1]!.id, title: "Savings for gig workers", description: "Design a savings product that works with irregular income.", order: 1 },
    ],
  });

  // ── 3. Upcoming event: registration open ──────────────────────────────
  const upcoming = await prisma.hackathon.create({
    data: {
      slug: "greenstack-2027", title: "GreenStack 2027", tagline: "Climate tech, from carbon data to circular supply chains.",
      description: "A weekend for builders who care about the planet. Work with real emissions datasets from our partners and pitch to climate investors.",
      mode: "ONLINE", status: "PUBLISHED",
      registrationOpensAt: at(-3 * DAY), registrationClosesAt: at(25 * DAY), startsAt: at(30 * DAY), endsAt: at(32 * DAY), submissionDeadline: at(31.8 * DAY),
      maxParticipants: 8, minTeamSize: 2, maxTeamSize: 3, requireApproval: false,
      prizes: "Top 3 teams win cloud credits and mentorship.", createdById: admin.id,
      criteria: { create: CRITERIA.map((c, order) => ({ ...c, order })) },
      tracks: { create: [{ name: "Carbon accounting", order: 0 }, { name: "Circular economy", order: 1 }] },
    },
  });

  // A draft only admins see
  await prisma.hackathon.create({
    data: {
      slug: "spring-sprint-2027", title: "Spring Sprint 2027", description: "Draft event still being planned. Details coming soon.", status: "DRAFT",
      registrationOpensAt: at(60 * DAY), registrationClosesAt: at(80 * DAY), startsAt: at(85 * DAY), endsAt: at(86 * DAY), submissionDeadline: at(86 * DAY - HOUR),
      createdById: admin.id, criteria: { create: CRITERIA.map((c, order) => ({ ...c, order })) },
    },
  });

  // Staff
  for (const h of [past, live]) {
    for (const j of judges) await prisma.eventStaff.create({ data: { hackathonId: h.id, userId: j.id, role: "JUDGE" } });
    await prisma.eventStaff.create({ data: { hackathonId: h.id, userId: volunteers[0]!.id, role: "VOLUNTEER", responsibilities: "Registration desk" } });
    await prisma.eventStaff.create({ data: { hackathonId: h.id, userId: volunteers[1]!.id, role: "VOLUNTEER", responsibilities: "Floor support" } });
  }

  // Registrations + teams helper
  async function register(h: { id: string }, users: typeof participants, status: "APPROVED" | "PENDING" | "WAITLISTED" = "APPROVED", daysAgo = 10) {
    for (const [i, u] of users.entries()) {
      await prisma.registration.create({
        data: { hackathonId: h.id, userId: u.id, status, checkInCode: code(), experience: ["BEGINNER", "INTERMEDIATE", "ADVANCED"][i % 3], motivation: "Excited to build with a great team!", createdAt: at(-(daysAgo - i * 0.7) * DAY), decidedAt: status === "APPROVED" ? at(-(daysAgo - 1) * DAY) : null, decidedById: status === "APPROVED" ? admin.id : null },
      });
    }
  }
  async function team(h: { id: string; tracks?: { id: string }[] }, name: string, members: typeof participants, trackIdx = 0) {
    return prisma.team.create({
      data: {
        hackathonId: h.id, name, leaderId: members[0]!.id, trackId: h.tracks?.[trackIdx]?.id,
        members: { create: members.map((m, i) => ({ userId: m.id, hackathonId: h.id, role: i === 0 ? "LEADER" : "MEMBER" })) },
      },
    });
  }

  // Past event: 9 participants, 3 teams, all submitted and judged
  await register(past, participants.slice(0, 9), "APPROVED", 50);
  const pastTeams = [
    await team(past, "Rainmakers", participants.slice(0, 3), 0),
    await team(past, "Drain Brain", participants.slice(3, 6), 0),
    await team(past, "ReliefRoute", participants.slice(6, 9), 1),
  ];
  const pastProjects = ["FloodSense", "StormDrain AI", "ReliefRoute"];
  const pastScores = [[9, 8, 9, 8, 9], [8, 9, 7, 7, 8], [7, 7, 9, 8, 7]];
  for (const [i, t] of pastTeams.entries()) {
    const s = await prisma.submission.create({
      data: { hackathonId: past.id, teamId: t.id, trackId: t.trackId, title: pastProjects[i]!, tagline: "Prototype built at Monsoon Build", description: "A working prototype with a live demo.", technologies: ["Next.js", "Python", "PostGIS"], githubUrl: "https://github.com/example/project", status: "SUBMITTED", submittedAt: at(-28.5 * DAY) },
    });
    for (const [ji, j] of judges.entries()) {
      const a = await prisma.judgeAssignment.create({ data: { hackathonId: past.id, submissionId: s.id, judgeId: j.id } });
      await prisma.evaluation.create({
        data: { assignmentId: a.id, submissionId: s.id, judgeId: j.id, status: "SUBMITTED", submittedAt: at(-27.5 * DAY), comments: "Solid work, clear demo.", scores: { create: past.criteria.map((c, ci) => ({ criterionId: c.id, value: Math.max(0, Math.min(10, pastScores[i]![ci]! + (ji - 1))) })) } },
      });
    }
    const award = ["Winner", "1st Runner-up", "2nd Runner-up"][i]!;
    await prisma.resultEntry.create({ data: { hackathonId: past.id, submissionId: s.id, rank: i + 1, score: [86.4, 79.2, 76.0][i]!, award, isFinalist: true } });
    for (const m of await prisma.teamMember.findMany({ where: { teamId: t.id } })) {
      await prisma.certificate.create({ data: { hackathonId: past.id, userId: m.userId, type: "WINNER", title: award, code: certCode(), issuedAt: at(-26 * DAY) } });
      await prisma.certificate.create({ data: { hackathonId: past.id, userId: m.userId, type: "PARTICIPATION", title: "Certificate of Participation", code: certCode(), issuedAt: at(-26 * DAY) } });
    }
  }

  // Live event: 10 registrations (8 approved, 2 pending), 3 teams, attendance, one submission, a draft
  await register(live, participants.slice(0, 8), "APPROVED", 15);
  await register(live, participants.slice(8, 10), "PENDING", 4);
  const liveTeams = [
    await team(live, "Byte Me", participants.slice(0, 3), 0),
    await team(live, "Null Pointers", participants.slice(3, 5), 1),
    await team(live, "Solo Sprinter", participants.slice(5, 6), 2),
  ];
  await prisma.team.update({ where: { id: liveTeams[1]!.id }, data: { lookingForMembers: true, description: "Building a savings nudge app. Need a designer!" } });
  const regs = await prisma.registration.findMany({ where: { hackathonId: live.id, status: "APPROVED" } });
  for (const r of regs.slice(0, 6)) {
    await prisma.attendance.create({ data: { hackathonId: live.id, registrationId: r.id, userId: r.userId, type: "CHECK_IN", recordedById: volunteers[0]!.id, createdAt: at(-5 * HOUR) } });
  }
  await prisma.submission.create({
    data: { hackathonId: live.id, teamId: liveTeams[0]!.id, trackId: live.tracks[0]!.id, title: "ClinicQ", tagline: "Offline-first triage for rural clinics", description: "ClinicQ helps health workers queue and prioritise patients, syncing when a connection returns.", problem: "Rural clinics lose hours to unstructured queues.", solution: "A PWA with symptom-based priority scoring and SMS fallback.", technologies: ["Next.js", "IndexedDB", "Twilio"], githubUrl: "https://github.com/example/clinicq", status: "DRAFT", version: 2 },
  });
  await prisma.volunteerTask.createMany({
    data: [
      { hackathonId: live.id, title: "Restock snacks in hall B", assigneeId: volunteers[1]!.id, createdById: admin.id, dueAt: at(2 * HOUR) },
      { hackathonId: live.id, title: "Run the midnight energy check", createdById: admin.id, dueAt: at(18 * HOUR) },
      { hackathonId: live.id, title: "Set up registration desk", assigneeId: volunteers[0]!.id, status: "DONE", createdById: admin.id },
    ],
  });
  await prisma.helpRequest.create({ data: { hackathonId: live.id, requesterId: participants[3]!.id, teamId: liveTeams[1]!.id, title: "HDMI adapter needed", description: "Our projector cable doesn't fit the Mac.", location: "Table 14" } });
  await prisma.announcement.createMany({
    data: [
      { hackathonId: live.id, authorId: admin.id, title: "Hacking has started!", body: "Good luck, everyone. Mentors are in room 204 until midnight.", audience: "EVERYONE", pinned: true },
      { hackathonId: live.id, authorId: admin.id, title: "Judges' briefing at 3 PM tomorrow", body: "Meet in the green room for the scoring walkthrough.", audience: "JUDGES" },
      { hackathonId: null, authorId: admin.id, title: "Welcome to HackNexus", body: "Explore upcoming hackathons and complete your profile so teams can find you.", audience: "EVERYONE" },
    ],
  });

  // Mentors on the live event: office hours and a request
  await prisma.eventStaff.createMany({
    data: [
      { hackathonId: live.id, userId: mentors[0]!.id, role: "MENTOR", responsibilities: "Product and pitching" },
      { hackathonId: live.id, userId: mentors[1]!.id, role: "MENTOR", responsibilities: "Backend and data" },
    ],
  });
  const slotStart = Math.ceil(Date.now() / (30 * 60_000)) * 30 * 60_000;
  await prisma.mentorSession.createMany({
    data: [0, 1, 2, 3].flatMap((n) => [
      { hackathonId: live.id, mentorId: mentors[0]!.id, startsAt: new Date(slotStart + (2 + n * 0.5) * HOUR), endsAt: new Date(slotStart + (2.5 + n * 0.5) * HOUR), topic: "Pitch and scope", location: "Room 204" },
      { hackathonId: live.id, mentorId: mentors[1]!.id, startsAt: new Date(slotStart + (4 + n * 0.5) * HOUR), endsAt: new Date(slotStart + (4.5 + n * 0.5) * HOUR), topic: "Backend help", location: "Room 204 or online" },
    ]),
  });
  const firstSlot = await prisma.mentorSession.findFirst({ where: { hackathonId: live.id, mentorId: mentors[0]!.id }, orderBy: { startsAt: "asc" } });
  await prisma.mentorSession.update({ where: { id: firstSlot!.id }, data: { teamId: liveTeams[0]!.id, bookedAt: new Date() } });
  await prisma.mentorRequest.create({
    data: { hackathonId: live.id, teamId: liveTeams[1]!.id, requesterId: participants[3]!.id, topic: "Picking a database for offline sync", details: "We need the app to work without signal and sync later. SQLite on device and Postgres on the server, or something simpler?" },
  });

  // Schedule and FAQ for the live event
  const ls = live.startsAt.getTime();
  await prisma.scheduleItem.createMany({
    data: [
      { title: "Opening ceremony", kind: "CEREMONY", startsAt: new Date(ls), endsAt: new Date(ls + 0.5 * HOUR), location: "Campus Auditorium" },
      { title: "Team formation", kind: "OTHER", startsAt: new Date(ls + 0.5 * HOUR), endsAt: new Date(ls + 1.5 * HOUR), location: "Auditorium foyer" },
      { title: "Lunch", kind: "MEAL", startsAt: new Date(ls + 4 * HOUR), endsAt: new Date(ls + 5 * HOUR), location: "Cafeteria" },
      { title: "Workshop: shipping a demo that works", kind: "WORKSHOP", startsAt: new Date(ls + 5 * HOUR), endsAt: new Date(ls + 6 * HOUR), location: "Room 101" },
      { title: "Mentor office hours", kind: "MENTORING", startsAt: new Date(ls + 8 * HOUR), endsAt: new Date(ls + 12 * HOUR), location: "Room 204", description: "Book a slot from your event space." },
      { title: "Dinner", kind: "MEAL", startsAt: new Date(ls + 11 * HOUR), endsAt: new Date(ls + 12 * HOUR), location: "Cafeteria" },
      { title: "Midnight snacks and quiz", kind: "SOCIAL", startsAt: new Date(ls + 18 * HOUR), endsAt: new Date(ls + 19 * HOUR), location: "Auditorium foyer" },
      { title: "Submissions close", kind: "DEADLINE", startsAt: live.submissionDeadline },
      { title: "Judging", kind: "JUDGING", startsAt: new Date(live.submissionDeadline.getTime() + 0.25 * HOUR), endsAt: new Date(live.endsAt.getTime() - HOUR), location: "Expo hall" },
      { title: "Closing ceremony and results", kind: "CEREMONY", startsAt: new Date(live.endsAt.getTime() - HOUR), endsAt: live.endsAt, location: "Campus Auditorium" },
    ].map((x) => ({ ...x, hackathonId: live.id })) as Prisma.ScheduleItemCreateManyInput[],
  });
  await prisma.faqEntry.createMany({
    data: [
      { question: "Can we use code we wrote before the event?", answer: "Open-source libraries and boilerplate are fine. The project itself must be built during the 48 hours; say in your submission what you reused." },
      { question: "Is there Wi-Fi and power at the tables?", answer: "Yes. Network: NexusHack, password on your badge. Every table has a power strip; bring your own adapters." },
      { question: "Can online participants win prizes?", answer: "Yes. Online and in-person teams are judged together on the same criteria." },
    ].map((x, order) => ({ ...x, order, hackathonId: live.id })),
  });

  // Sponsors
  const [lumen, fernbank, quarry] = await Promise.all([
    prisma.sponsor.create({ data: { name: "Lumen Cloud", description: "Managed Postgres and edge functions for teams that ship fast.", websiteUrl: "https://example.com/lumen", brandColor: "#2B59C3" } }),
    prisma.sponsor.create({ data: { name: "Fernbank Capital", description: "Early-stage fund backing student founders.", websiteUrl: "https://example.com/fernbank", brandColor: "#7A3E9D" } }),
    prisma.sponsor.create({ data: { name: "Quarry Labs", description: "Developer tools for data teams.", websiteUrl: "https://example.com/quarry", brandColor: "#C2571A" } }),
  ]);
  await prisma.user.update({ where: { id: sponsorRep.id }, data: { sponsorId: lumen.id } });
  const lumenLive = await prisma.hackathonSponsor.create({ data: { hackathonId: live.id, sponsorId: lumen.id, tier: "TITLE", prize: "₹1,00,000 and a year of credits for the best use of Lumen", challenge: "Build something that keeps working offline and syncs cleanly when the network returns.", perks: "Credits for every team; interviews for standout builders" } });
  await prisma.hackathonSponsor.createMany({
    data: [
      { hackathonId: live.id, sponsorId: fernbank.id, tier: "GOLD", prize: "Pre-seed office hours for the top fintech team", order: 1 },
      { hackathonId: live.id, sponsorId: quarry.id, tier: "SILVER", order: 2 },
      { hackathonId: upcoming.id, sponsorId: lumen.id, tier: "PARTNER" },
    ],
  });
  await prisma.sponsorEvent.createMany({
    data: [...Array(42)].map((_, i) => ({ hackathonId: live.id, hackathonSponsorId: lumenLive.id, kind: i < 34 ? "view" : "click" })),
  });

  // Upcoming: 4 of 8 seats taken
  await register(upcoming, participants.slice(8, 12), "APPROVED", 2);

  // Notifications for the main demo participant
  await prisma.notification.createMany({
    data: [
      { userId: participants[0]!.id, type: "REGISTRATION", title: "You're approved for Nexus Hack: Winter Edition", link: "/my/events/nexus-hack-winter" },
      { userId: participants[0]!.id, type: "CERTIFICATE", title: "Your Monsoon Build 2026 certificate is ready", link: "/my/certificates" },
      { userId: participants[0]!.id, type: "ANNOUNCEMENT", title: "Hacking has started!", body: "Mentors are in room 204 until midnight.", link: "/hackathons/nexus-hack-winter" },
    ],
  });

  console.log(`✔ Seeded. Sign in with any of these (password: ${process.env.SEED_PASSWORD ? "your SEED_PASSWORD" : plain}):`);
  console.log("  admin@hacknexus.dev · judge1@hacknexus.dev · volunteer1@hacknexus.dev · participant1@hacknexus.dev");
  console.log("  mentor1@hacknexus.dev · sponsor1@hacknexus.dev");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
