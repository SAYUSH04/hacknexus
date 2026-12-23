# Security notes

| Concern | How it's handled |
|---|---|
| Passwords | bcrypt (12 rounds); 8–72 chars with a letter and a number, common passwords refused; the owner is notified of every change; never returned by any API (`publicUserSelect`) |
| Sessions | Auth.js JWT in an HttpOnly cookie, 7-day expiry. User, role and active status re-read from the DB on every request. Changing or resetting a password signs out every existing session. Admin sign-ins are in the audit log. |
| Authorization | Enforced on the server in every page (`requireRole`) and route (`apiRole`). Pages never rely on a layout for this, because a crafted navigation request can skip layouts. There are object-level checks in services too (team membership, judge assignment, event staff). Staff access needs both the current role and the event assignment, so removing a role ends it at once. Frontend checks are cosmetic only. |
| Privilege escalation | Sign-up always creates `PARTICIPANT`. Only admins change roles; admins can't demote or deactivate themselves, and the last active admin can't be removed. |
| Input validation | Zod schemas for every request body; URL fields must be http(s); lengths capped |
| CSRF | Same-origin check on all state-changing API requests, SameSite cookies, Auth.js CSRF tokens on its own endpoints |
| XSS | React escaping; user text rendered as plain text; user links only rendered if http(s) and opened with `rel="noopener noreferrer nofollow"`; strict Content-Security-Policy |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`; HSTS in production |
| Rate limiting | Login (per address+account and per account), sign-up, password reset/change, registration, invites, help requests, uploads and AI calls. Counters live in PostgreSQL (`RateLimit`), so they hold across every serverless instance. |
| Account enumeration | Login, forgot-password and team invites give the same response whether or not an account exists; login timing equalised |
| Reset tokens | 32 random bytes, only a SHA-256 hash stored, single use, 30-minute expiry |
| Uploads | Size limits; file type detected from the file's bytes (not the browser's claim); only PNG/JPEG/WebP/PDF; served with `nosniff` and a sandboxing CSP. Screenshots and documents open only for the uploader, their team, the event's judges once submitted, and admins (`services/files.ts`), so they are kept in PostgreSQL even when Cloudinary is set up; only public banners go to Cloudinary. 60 MB per person. |
| Team privacy | Other teams' pages, submissions, files, mentor bookings and requests are refused on the server and never sent to the browser. Judges see a project once it's submitted. Invites give one answer whether or not the person exists, is registered or is on a team. |
| Secrets in queries | Password hashes and projector keys are left out of every query unless selected by name (`omit` in `lib/prisma.ts`) |
| Tests | `tests/e2e/security.cjs` calls every API method signed out and every admin one as each other role, opens every admin page with the layout skipped, and tries another team's data with real ids. A new public route fails CI until it is added to the list there. |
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
- Links people paste (GitHub, Drive, YouTube) are only as private as they set them.
- There is no two-step sign-in yet, so admin passwords must be long and unique.

## Firewall (Vercel dashboard)

Vercel blocks large network attacks on its own. These two are switched on by the project owner, under **Firewall** in the Vercel project:

1. **Bot Protection.** Start with **Log**, use the site normally for a day, then change it to **Challenge**. Scripts that aren't browsers get challenged, so check that the daily reminder job still runs. Before choosing Challenge, add a rule that **bypasses** the path `/.well-known/assetlinks.json`: the Android app fetches it to prove it belongs to this site, and shows a browser address bar if the fetch is blocked. Attack Challenge Mode can have the same effect while it's on.
2. **Rate limit on sign-in.** Configure > Add New > Rule: path equals `/api/auth/callback/credentials`, action **Rate Limit**, 100 requests per 60 seconds per IP. Don't put a per-IP limit on all of `/api`: everyone at a venue shares one address, and live updates alone would trip it.

**If the site is under attack during the event**, turn on **Attack Challenge Mode** on the same page. Visitors see a short browser check first. Turn it off afterwards.
