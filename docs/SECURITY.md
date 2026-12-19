# Security notes

| Concern | How it's handled |
|---|---|
| Passwords | bcrypt (12 rounds); 8–72 chars with a letter and a number; never returned by any API (`publicUserSelect`) |
| Sessions | Auth.js JWT in an HttpOnly cookie, 7-day expiry. User, role and active status re-read from the DB on every request. Changing or resetting a password signs out every existing session. |
| Authorization | Enforced on the server in every page (`requireRole`) and route (`apiRole`), plus object-level checks in services (team membership, judge assignment, event staff). Frontend checks are cosmetic only. |
| Privilege escalation | Sign-up always creates `PARTICIPANT`. Only admins change roles; admins can't demote or deactivate themselves, and the last active admin can't be removed. |
| Input validation | Zod schemas for every request body; URL fields must be http(s); lengths capped |
| CSRF | Same-origin check on all state-changing API requests, SameSite cookies, Auth.js CSRF tokens on its own endpoints |
| XSS | React escaping; user text rendered as plain text; user links only rendered if http(s) and opened with `rel="noopener noreferrer nofollow"`; strict Content-Security-Policy |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`; HSTS in production |
| Rate limiting | Login (per address+account and per account), sign-up, password reset/change, registration, invites, help requests, uploads and AI calls. Counters live in PostgreSQL (`RateLimit`), so they hold across every serverless instance. |
| Account enumeration | Login and forgot-password give the same response whether or not an account exists; login timing equalised |
| Reset tokens | 32 random bytes, only a SHA-256 hash stored, single use, 30-minute expiry |
| Uploads | Size limits; file type detected from the file's bytes (not the browser's claim); only PNG/JPEG/WebP/PDF; served with `nosniff` and a sandboxing CSP |
| Exports | CSV cells beginning with `= + - @` are escaped to prevent formula injection |
| Certificates | Verification page shows no email or private data; PDFs downloadable only by the recipient or an admin |
| Audit | Admin actions (event changes, approvals, role changes, staff, judging, results, exports, check-ins) are recorded in `AuditLog` |
| AI prompts | User and event text is fenced as data in prompts and capped in length; replies must match a JSON schema and are validated again on the server; AI calls are rate limited per user and per event; no emails or passwords are ever sent to the model |
| Matching privacy | Only people who turned on "looking for a team" are suggested; suggestions show name, skills and interests, never emails |
| Sponsor privacy | Sponsors see only participants who opted in and were approved, only for events they sponsor; every talent export is audited; view and click counts are anonymous |
| Mentor bookings | Slot booking and request acceptance use conditional updates, so races can't double-book; per-team limits on bookings and open requests |
| Secrets | `.env*` git-ignored; only `.env.example` committed |
