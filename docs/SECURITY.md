# Security notes

| Concern | How it's handled |
|---|---|
| Passwords | bcrypt (12 rounds); 8–72 chars with a letter and a number, common passwords refused, and passwords from known data leaks too (see below); the owner is notified of every change; never returned by any API (`publicUserSelect`) |
| Sessions | Auth.js JWT in an HttpOnly cookie, 7-day expiry. User, role and active status re-read from the DB on every request. Changing or resetting a password signs out every existing session. Admin sign-ins are in the audit log. |
| Two-step sign-in | Optional for admins, under Profile. Authenticator-app codes (TOTP); each code works once and wrong ones are rate limited and logged. The key is encrypted with `AUTH_SECRET`; the 10 recovery codes are stored hashed. |
| Leaked passwords | `lib/leaked-passwords.ts` asks Have I Been Pwned when a password is chosen. Only the first 5 characters of its SHA-1 hash are sent. If the service is slow (1.5 s) or down, the password is accepted, so sign-up never depends on it. |
| Simultaneous requests | Registering, team changes, check-ins, bookings, submissions and scorecards take turns per event, pass, team or scorecard (`lib/tx.ts`), so two requests at once can't overbook, overwrite submitted scores or undo a submission. |
| Authorization | Enforced on the server in every page (`requireRole`) and route (`apiRole`). Pages never rely on a layout for this, because a crafted navigation request can skip layouts. There are object-level checks in services too (team membership, judge assignment, event staff). Staff access needs both the current role and the event assignment, so removing a role ends it at once. Frontend checks are cosmetic only. |
| Privilege escalation | Sign-up always creates `PARTICIPANT`. Only admins change roles; admins can't demote or deactivate themselves, and the last active admin can't be removed. |
| Input validation | Zod schemas for every request body; URL fields must be http(s); lengths capped |
| CSRF | Same-origin check on all state-changing API requests, SameSite cookies, Auth.js CSRF tokens on its own endpoints |
| XSS | React escaping; user text rendered as plain text; user links only rendered if http(s) and opened with `rel="noopener noreferrer nofollow"`; strict Content-Security-Policy |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`; HSTS in production |
| Rate limiting | Login (per address+account and per account), sign-up, password reset/change, registration, invites, help requests, uploads and AI calls. Counters live in PostgreSQL (`RateLimit`), so they hold across every serverless instance. |
| Account enumeration | Login, forgot-password and team invites give the same response whether or not an account exists; login timing equalised |
| Reset tokens | 32 random bytes, only a SHA-256 hash stored, single use, 30-minute expiry |
| Uploads | Size limits; file type detected from the file's bytes (not the browser's claim); only PNG/JPEG/WebP/PDF; served with `nosniff` and a sandboxing CSP. Screenshots and documents open only for the uploader, their team, the event's judges once submitted, and admins (`services/files.ts`), so they are kept in PostgreSQL even when Cloudinary is set up; only public banners go to Cloudinary. 60 MB per person, and only for approved members of a team. Opening team files is limited per person, and banners are served from memory, so nobody can use up the database's monthly transfer in a loop. |
| Team privacy | Other teams' pages, submissions, files, mentor bookings and requests are refused on the server and never sent to the browser. Judges see a project once it's submitted. Invites give one answer whether or not the person exists, is registered or is on a team. |
| Sign-up answers | Phone numbers and answers to an event's questions are for admins only: the registrations page, its CSV and the backup. Every other query leaves them out. |
| Join links | 16 random characters (about 79 bits), made only by the team leader, limited to 20 tries an hour per person. A new link, turning it off or removing a member stops the old one. |
| One-login teams | Only admins make them. The lead can add teammates by name only on such a team, within the team size and seat limit, at most 30 an hour. Those teammates' accounts can't be signed in to. The lead sees their QR passes, but not the pass of anyone who signs in for themselves, and can't leave or hand over the team without an organiser. |
| Emailed logins and passes | Admins only, and only to a lead's real mailbox. A lead who has chosen a password never gets a new one, only the passes. The new password is saved after the mail service accepts the email, so a failed email leaves the old login working. Anyone who can read the email can sign in until the lead chooses their own password. The audit log keeps a shortened hash of the address, never the address or password. |
| Volunteers | Every duty can use every desk tool of its own event, so anyone can step in; the duty only sets what comes first. Search results show volunteers a shortened email. Phone numbers, form answers, scores and submissions are never shown at the desk. |
| Unfinished projects | A team judged on paper without having submitted is listed in public results by team name only. Its draft and links stay private. |
| Judges' comments | Shown to the team only after results are out and only if the event allows it, without names. The scoring page tells judges who will read them. |
| Teams' PPTs | Up to 25 MB, sent in 2 MB pieces (`services/decks.ts`). Only the team, admins and, once the project is submitted, that event's judges can open one; everyone else gets "not found". The real type is checked from the contents, and files are always downloaded, never shown as a page. Uploads close at the deadline, and one that began in time gets 10 minutes to finish. Kept in PostgreSQL, or in a private bucket when `BUCKET_*` is set (`lib/bucket.ts`). Only this server reads the bucket, so the same checks apply. |
| Google Form imports | Admins only. The uploaded sheet isn't stored. Phone numbers and extra answers are kept on the registration and shown only to admins. A linked sheet is fetched only from Google's own addresses, with size and time limits. Login slips never reset anyone who has chosen a password, and an account's email can't be changed after its owner signs in. |
| Secrets in queries | Password hashes, projector keys, join codes, phone numbers and form answers are left out of every query unless selected by name (`omit` in `lib/prisma.ts`) |
| Tests | `tests/e2e/security.cjs` calls every API method signed out and every admin one as each other role, opens every admin page with the layout skipped, and tries another team's data with real ids. A new public route fails CI until it is added to the list there. |
| Full backups | Admins only, and the password is asked for again. The file holds password hashes and phone numbers, so the browser encrypts it with that password before saving (AES-256-GCM, PBKDF2 with 600,000 rounds). The Excel files saved beside it are not encrypted. |
| Restoring | `/restore` replaces the whole database. It needs `RESTORE_KEY` from the server's settings, limits wrong tries, and doesn't exist where that isn't set, which is how the main site should stay. |
| Exports | CSV cells beginning with `= + - @` are escaped to prevent formula injection |
| Certificates | Verification page shows no email or private data; PDFs downloadable only by the recipient or an admin |
| Audit | Admin actions (event changes, approvals, role changes, staff, judging, results, exports, check-ins) are recorded in `AuditLog` |
| AI prompts | User and event text is fenced as data in prompts and capped in length; replies must match a JSON schema and are validated again on the server; AI calls are rate limited per user and per event; no emails or passwords are ever sent to the model |
| Matching privacy | Only people who turned on "looking for a team" are suggested; suggestions show name, skills and interests, never emails |
| Sponsor privacy | Sponsors see only participants who opted in and were approved, only for events they sponsor; every talent export is audited; view and click counts are anonymous |
| Mentor bookings | Slot booking and request acceptance use conditional updates, so races can't double-book; per-team limits on bookings and open requests |
| Secrets | `.env*` git-ignored; only `.env.example` committed |

## Known limits

- Sign-up says when an email already has an account, so people aren't left stuck. It is rate limited.
- Linking a Google Sheet for team import needs it shared as "Anyone with the link", so whoever has the link can read those details. Uploading the file avoids that; otherwise stop sharing the sheet after the event.
- Links people paste (GitHub, Drive, YouTube) are only as private as they set them.
- Two-step sign-in is up to each admin; nobody is forced to use it. The dashboard reminds admins who haven't.
- `npm audit` lists 4 advisories in packages used by the Prisma command-line tool. It runs at build time on our own files and doesn't handle visitors' requests. The fix is a major Prisma upgrade, best done after the event.

## An admin can't sign in

Try these in order:

1. Use a recovery code in place of the app's code.
2. Ask another admin: **Users & roles > ⋯ > Turn off two-step sign-in**. For an event, keep two admin accounts held by different people.
3. Run `DATABASE_URL="<neon direct url>" npm run reset-two-step -- you@example.com`.

Changing `AUTH_SECRET` signs everyone out and makes app codes unreadable. Recovery codes and steps 2 and 3 still work.

## Firewall (Vercel dashboard)

Vercel blocks large network attacks on its own. These two are switched on by the project owner, under **Firewall** in the Vercel project:

1. **Bot Protection.** Start with **Log**, use the site normally for a day, then change it to **Challenge**. Scripts that aren't browsers get challenged, so check that the daily reminder job still runs.
2. **Rate limit on sign-in.** Configure > Add New > Rule: path equals `/api/auth/callback/credentials`, action **Rate Limit**, 100 requests per 60 seconds per IP. Don't put a per-IP limit on all of `/api`: everyone at a venue shares one address, and live updates alone would trip it.

**If the site is under attack during the event**, turn on **Attack Challenge Mode** on the same page. Visitors see a short browser check first. Turn it off afterwards.
