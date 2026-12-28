# HackNexus — The Hackathon Operating System

HackNexus runs a hackathon end to end: registration with approvals and waitlists, teams and invitations, project submissions with version history, weighted judging, live leaderboards, QR check-in, announcements and notifications, results, and verifiable PDF certificates. Every role (participant, volunteer, judge, admin) has its own dashboard.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn-style components (Radix) · PostgreSQL · Prisma 6.16.2 · Auth.js v5 · Zod · bcryptjs

```
Browser → Next.js pages (server components) ─┐
Browser → fetch → Route Handlers (app/api) ──┼→ services/ (business rules) → Prisma → PostgreSQL
                                              │
proxy.ts: quick signed-in check before pages render; real authorization is in services + route handlers
```

---

## 1. Run it locally

You need **Node.js 20+** and **PostgreSQL 14+**.

```bash
git clone https://github.com/SAYUSH04/hacknexus.git
cd hacknexus
npm install                       # also runs `prisma generate`
cp .env.example .env              # Windows PowerShell: copy .env.example .env
```

Edit `.env`:

- `DATABASE_URL` and `DIRECT_URL`: your Postgres connection (both the same locally). The database name can stay `hackflow`.
- `AUTH_SECRET`: run `npx auth secret` and paste the value.

Then create the tables, load demo data and start:

```bash
npx prisma migrate dev            # creates all tables
npm run db:seed                   # optional demo data (wipes the database first!)
npm run dev                       # http://localhost:3000
```

### Demo accounts (local only, after seeding, password `Password123`)

This password is public. Never use it on a site people can reach: the seed refuses to run on a non-local database unless you set your own `SEED_PASSWORD`.

| Role | Email |
|---|---|
| Admin | admin@hacknexus.dev |
| Judge | judge1@hacknexus.dev (also judge2, judge3) |
| Volunteer | volunteer1@hacknexus.dev (also volunteer2) |
| Participant | participant1@hacknexus.dev … participant12 |
| Mentor | mentor1@hacknexus.dev (also mentor2) |
| Sponsor | sponsor1@hacknexus.dev (Lumen Cloud) |

The seed creates a finished event with results and certificates, a **live** event (hacking in progress), an event with registration open, and a draft.

### Making yourself an admin (without seed data)

Register normally at `/register`, then:

```bash
npm run make-admin -- you@example.com
```

Sign-up never grants a role. Only an admin can change roles, on the server.

---

## 2. Deploy (Vercel + Neon, free tiers)

1. **Database:** create a project at [neon.tech](https://neon.tech). Copy the **pooled** connection string (host contains `-pooler`) and the **direct** one.
2. **Vercel:** import the GitHub repo at [vercel.com/new](https://vercel.com/new). Framework: Next.js (auto-detected).
3. **Environment variables** in Vercel → Settings → Environment Variables:
   - `DATABASE_URL` = Neon pooled string (add `?sslmode=require` if missing)
   - `DIRECT_URL` = Neon direct string
   - `AUTH_SECRET` = output of `npx auth secret`
   - `APP_URL` = `https://your-project.vercel.app` (or your domain)
   - `CRON_SECRET` = any long random string (protects the daily reminder job in `vercel.json`)
   - Recommended: `GMAIL_USER` + `GMAIL_APP_PASSWORD`, so password resets and key notifications are emailed. It's free and needs no domain: turn on 2-Step Verification for the Gmail account, create an app password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords), and paste it in. Gmail allows up to 500 emails a day. With your own domain you can use Resend instead (`RESEND_API_KEY` + `EMAIL_FROM`); without a verified domain Resend only reaches your own address. After redeploying, use **Send a test email** on the admin dashboard. Addresses ending in `.local` or `@hacknexus.dev` are never emailed. Render's free plan blocks Gmail's ports, so leave these two unset on the backup sites.
   - Optional: `CLOUDINARY_*`, `ANTHROPIC_API_KEY` (AI helpers; everything works without it)
   - **Region:** `vercel.json` runs the server functions in Singapore (`sin1`), next to a Neon database in `ap-southeast-1`. If your database lives elsewhere, change `regions` to the Vercel region closest to it: every page makes several database round trips, so a far-away region makes each one seconds slower.
4. **Deploy.** The `vercel-build` script (`scripts/vercel-build.mjs`) runs `prisma migrate deploy`, so tables are created automatically. Production builds stop with a clear message if `DATABASE_URL` is missing; preview builds skip migrations instead.
5. **Create your admin:** register on the live site, then from your machine run
   `DATABASE_URL="<neon direct url>" npm run make-admin -- you@example.com`
   (PowerShell: `$env:DATABASE_URL="..."; npm run make-admin -- you@example.com`).
   To load demo data there instead, set `SEED_PASSWORD` to a private password (12+ characters) and run `npm run db:seed` the same way. **It wipes the database.**

### Pre-hackathon checklist

**Automated rehearsal.** `tests/e2e/live-rehearsal.js` runs a whole mock event (setup, staff accounts, registration and approval, teams, desk check-in and walk-ins, help and mentor requests, submission, judging, results, certificates, plus a few permission checks) and loads every role's pages on the way. Everything it creates is named `[TEST]`/`TEST …` and uses `@hnx.local` addresses, which are never emailed. Locally: `npm run test:rehearsal` (server running, `DATABASE_URL` set). On the live site: open the site, paste the file into the browser console and run `await hnxRehearsal({ adminEmail: "<your admin email>" })`. It asks for the admin password in the page, makes its own judges, volunteer, mentor and participants (no demo accounts needed), and returns a log. Sponsor pages are only covered locally. Archive the test event afterwards.

- [ ] Register, sign in, sign out, change password, reset password
- [ ] As admin: create a hackathon, add tracks/criteria, add judges and volunteers, publish
- [ ] As participant: register, create a team, invite a teammate, submit a project
- [ ] As volunteer: open the volunteer desk on a phone and scan a participant's QR pass
- [ ] As judge: score a project; as admin: publish results and issue certificates
- [ ] Download a certificate and open its `/verify/...` link on another device
- [ ] As admin: add the schedule and FAQ (or draft one), add sponsors, assign mentors
- [ ] As mentor: publish office-hour slots; as a team, book one and send a help request
- [ ] As a team leader: create a join link, open it in another browser and join with a new account
- [ ] Read `/privacy`, `/terms` and `/code-of-conduct` and change anything that isn't true for your event
- [ ] On the volunteer desk, turn on airplane mode, scan a pass (the name still shows), press Check in, then go back online and check it syncs
- [ ] Set up the backup sites and load a backup into the spare one (`docs/BACKUPS.md`)
- [ ] Try it on a phone (layout is responsive)

---

## 3. What's inside

| Module | Where |
|---|---|
| Auth (Auth.js credentials, JWT sessions, roles) | `lib/auth/*`, `proxy.ts`, `app/(auth)/*`, `app/api/auth/*` |
| Data access & authorization helpers | `lib/auth/session.ts` (`requireRole`, `apiRole`) |
| Business rules | `services/*.ts` (one file per module) |
| Validation | `lib/validations/*.ts` (Zod) |
| API | `app/api/**/route.ts` (thin: auth → validate → service) |
| Dashboards | `components/dashboard/*` |
| Admin event console | `app/(dashboard)/admin/hackathons/[id]/*` |
| Volunteer desk + QR scanner | `components/ops/*`, `app/(dashboard)/volunteer/*` |
| Judging | `services/judging.ts`, `app/(dashboard)/judge/*` |
| Teams' PPTs (upload, organiser list, storage bucket) | `services/decks.ts`, `lib/bucket.ts`, `components/submissions/DeckUpload.tsx`, `components/admin/DeckList.tsx`, event → Submissions |
| Paper score sheets (assistant, PDF, reading filled sheets) | `services/score-sheets.ts`, `lib/score-sheets/*`, `components/score-sheets/*`, `/admin/score-sheets`, Judging & results → Upload filled sheets |
| Certificates (PDF + verify) | `services/certificates.ts`, `app/(public)/verify/*` |
| Schedule, FAQ & event assistant | `services/schedule.ts`, `services/assistant.ts`, `components/schedule/*`, `components/assistant/*` |
| Team matching | `services/matching.ts`, `components/matching/*` |
| Teams from a Google Form | `services/team-import.ts`, `lib/team-form.ts`, `lib/spreadsheet.ts`, admin tab "Teams" |
| Similarity checks | `services/similarity.ts`, `components/similarity/*` |
| Mentors (office hours, help requests) | `services/mentors.ts`, `app/(dashboard)/mentor/*` |
| Sponsors (showcase, portal, talent export) | `services/sponsors.ts`, `app/(dashboard)/sponsor/*`, `app/(dashboard)/admin/sponsors` |
| Projector screen + results reveal | `services/screen.ts`, `app/screen/[slug]`, `components/screen/*`, admin tab "Projector" |
| Urgent announcements + Web Push | `services/operations.ts`, `lib/push.ts`, `app/api/push`, `components/pwa/UrgentAlert.tsx` |
| Rubric presets + automatic tie-breaks | `lib/rubrics.ts`, `services/rubrics.ts`, `computeLeaderboard` in `services/judging.ts` |
| Fairer scoring (strict and generous judges) | `lib/fair-scoring.ts`, `scoreboard` in `services/judging.ts`, Judging & results → Fairer scoring |
| One-click Excel backup | `services/backup.ts`, `lib/xlsx.ts`, `app/api/hackathons/[id]/backup` |
| Full backups, restore and backup sites | `docs/BACKUPS.md`, `services/full-backup.ts`, `lib/backup-file.ts`, `components/backup/*`, `app/restore`, `render.yaml` |
| Install on phone (PWA, offline pages) | `app/manifest.ts`, `public/sw.js`, `components/pwa/*`, `app/offline` |
| Sign-up questions, join links, extra time | `lib/registration-questions.ts`, `services/teams.ts`, `app/(public)/join/[code]`, `components/admin/ExtraTime.tsx` |
| Privacy, terms, code of conduct | `app/(public)/privacy`, `/terms`, `/code-of-conduct` |
| Organiser's "What needs you now" list, participant's next step | `services/event-day.ts`, `lib/next-step.ts` |
| Unsaved work and the desk's saved list on the device | `lib/device-store.ts`, `components/ops/DeskOffline.tsx` |
| Hidden extras | `lib/features.ts` (similarity checks, sponsor logins, event assistant, team suggestions, judging queue) |
| Live notifications | `services/live.ts`, `app/api/notifications/stream` |
| Light / dark mode | `.dark` tokens in `app/globals.css`, `components/common/theme.tsx` |
| Claude calls (optional) | `lib/ai.ts` |
| Database schema | `prisma/schema.prisma` |

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/SECURITY.md](docs/SECURITY.md).

### Hidden extras

Five extras are built but hidden to keep the site simple. To show some again, set `NEXT_PUBLIC_SHOW_EXTRAS` in Vercel to any of `similarity`, `sponsor-logins`, `assistant`, `matching`, `judge-queue` (comma separated) and redeploy. No data was removed.

## 4. Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / server |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript |
| `npm run db:migrate` | Create/apply a migration after editing the schema |
| `npm run db:deploy` | Apply migrations in production |
| `npm run db:seed` | Reset and load demo data |
| `npm run db:studio` | Browse the database |
| `npm run make-admin -- email` | Promote an account to admin |
| `npm run reset-two-step -- email` | Turn off two-step sign-in for a locked-out admin |
| `npm run test:e2e` | End-to-end tests (needs a seeded DB and `npm start` running; see below) |
| `npm run test:resilience` | Dropped connections, closed tabs, two people acting at once, a wrong score |
| `npm run test:tour` | Nexi's first-time tour for team leads, members, volunteers and organisers |
| `npm run test:play` | Patting and throwing Nexi, without getting in the way of taps or scrolling |
| `npm run test:event` | One whole hackathon, from sign-ups to certificates and a restore, on phone screens (server started with `RESTORE_KEY`) |
| `npm run test:paper-day` | A one-day event judged on paper: late team, moved deadline, missing sheet, bad photo, absent judge, ties |

### Tests

`tests/e2e/` has three browser suites (core journeys, API/permission checks, and the mentor/sponsor/AI features), about 100 checks in all. They run on every pull request in GitHub Actions (`.github/workflows/ci.yml`). To run them locally:

```bash
npm run db:seed          # wipes the database
npm run build && GOOGLE_SHEETS_URL=http://127.0.0.1:3998 npm start   # the import test's stand-in for Google
npm run test:e2e         # in another terminal
```

Screenshots and other artifacts go to your temp folder (`hacknexus-e2e`).

### Reminders

**Email logins and passes** on an event's Teams page sends each team lead their login and a PDF with the team's QR passes. It needs email to be set up. Leads without an email can be given a login slip, and their passes can be downloaded from the same window.

Teams that haven't made a final submission get a reminder 24 hours and 1 hour before the deadline, in the app and by email when email is set up. Reminders are checked whenever someone has HackNexus open (at most every 5 minutes) and once a day by Vercel Cron, and each one is sent only once. Organisers can also remind them at any time with **Remind them** on the event's Overview or Submissions page (at most once every 5 minutes).

The original PHP prototype is kept in `legacy/` for reference and is not used by the app.
