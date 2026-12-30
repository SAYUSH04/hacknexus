# Architecture

## Request flow

1. **proxy.ts** (Next.js 16's renamed middleware) does an *optimistic* check: signed-out visitors to private pages are redirected to `/login`. It reads only the JWT, never the database.
2. **Server pages** call `requireUser()` / `requireRole()` from `lib/auth/session.ts`. These load the user from the database on every request, so a role change, deactivation or password change applies immediately.
3. **Route handlers** (`app/api/**`) are wrapped in `route()` from `lib/api.ts`, which:
   - blocks cross-site state-changing requests (Origin check),
   - converts `AppError`, Zod and Prisma errors into consistent JSON `{ error, details }`,
   - never leaks stack traces.
   Each handler: authenticate (`apiUser`/`apiRole`) → validate (`parseBody` + Zod) → call a service.
4. **Services** (`services/*.ts`) hold every business rule (capacity, waitlist promotion, team size, eligibility, judging locks…). They re-check object-level permissions (e.g. "is this judge assigned to this project?").

## Data model (main relationships)

- `User` 1–n `Registration` n–1 `Hackathon` (unique per user + event; has a secret `checkInCode` for QR)
- `Hackathon` 1–n `Track`, `ProblemStatement`, `JudgingCriterion`, `EventStaff` (judges/volunteers)
- Problem statement drafts are kept in `AppSetting` (`problem-draft:<event>:<id>`) and become a `ProblemStatement` only on Publish, so nothing that reads an event can show one early (`services/problems.ts`)
- `Team` n–n `User` through `TeamMember`; `TeamInvitation` for invites
- `Team` 1–1 `Submission` 1–n `SubmissionVersion` (snapshot on every save)
- `JudgeAssignment` (submission × judge) 1–1 `Evaluation` 1–n `Score` (per criterion)
- `ResultEntry` freezes rank/score/award when results are published
- `Attendance` is an append-only log of check-ins/outs (current state = last record)
- `Notification`, `Announcement`, `VolunteerTask`, `HelpRequest`, `Certificate`, `AuditLog`, `StoredFile`

## Key rules

- **Registration:** a seat is held while `PENDING` or `APPROVED`. When full, new sign-ups are `WAITLISTED`; cancellations and rejections promote the earliest waitlisted person automatically. Runs in a serializable transaction so two people can't take the last seat.
- **Teams:** members need a pending/approved registration; one team per event unless `allowMultipleTeams`; size ≤ `maxTeamSize` counting pending invites; leadership passes to the longest-standing member if the leader leaves; teams lock at the submission deadline.
- **Google Form import** (`services/team-import.ts`): one answer is one team. `lib/spreadsheet.ts` reads .csv, .xlsx or a linked Google Sheet, `lib/team-form.ts` guesses what each column holds, and the preview and the import share one planning function. `Team.importKey` makes importing the same sheet again add only new teams; `Team.needsName` marks teams still using a stand-in name. New accounts have an unusable password until an admin makes login slips. For a one-login event the order is: import, then Login slips > One login per team. "Create team logins" is only for teams that never filled in the form; an answer with the name of a team made that way is held back, and one with the same leader's name starts unticked.
- **Submissions:** allowed between start and deadline, only if team size ≥ minimum and every member is approved. Each save writes a version snapshot. Moving the event's deadline while teams are building tells every team and restarts the reminders.
- **Scoring:** per evaluation `Σ(score/max × weight) / Σweight × 100`; project score = mean over submitted evaluations, corrected for strict and generous judges when `Hackathon.fairScoring` is on (`lib/fair-scoring.ts`; no effect when the same judges marked every team); ties share a rank (1, 2, 2, 4). Criteria lock once any score is submitted; scores lock once results are published.
- **Certificates:** participation for checked-in approved participants (or submitting teams' members if attendance wasn't tracked); finalist/winner from published results. Organisers can upload their own design, one for participation and one for finalists and winners (`CertificateTemplate`); the browser turns it into a JPEG and `lib/certificate-pdf.ts` prints the name, award and QR code on it at download time. A kind without a design, or with a damaged one, uses the built-in design. Public verification shows only name, event, recognition and date.

## Real-time

- Notifications stream over **Server-Sent Events** (`/api/notifications/stream`): a new notification appears as a toast within ~3 seconds. All streams on a server share one small database check every 3 seconds (`services/live.ts`), so the cost doesn't grow with every open tab. Streams close after ~2 minutes and the browser reconnects, which works on serverless hosts. A tab nobody has looked at for 2 minutes disconnects until it's opened again.
- Live desks (volunteer check-in, admin overview, judging) refresh their data every 20 s while visible.

## AI helpers and fallbacks

`lib/ai.ts` is the only place that calls Claude (`claude-opus-5-5`, structured JSON output validated with Zod). Every feature has a rule-based path used when `ANTHROPIC_API_KEY` is unset or a call fails:

| Feature | With a key | Without |
|---|---|---|
| Event assistant | Answers from the event page, schedule and FAQ only | Weighted FAQ match, then keyword answers (deadline, team size, venue, prizes, schedule) |
| Schedule drafter | Draft from the event dates and organizer notes, checked to fall inside the event window | Template schedule |
| Team matching | Re-ranks the top candidates with a short reason | `fitScore`: missing skills, shared interests, experience mix, preferred role |
| Similarity | Neutral summary of a flag for reviewers | TF-IDF cosine, shared 6-word passages and same repo/demo URL; the problem statement's own words are discounted |

Flags are never automatic penalties: an organizer marks each one cleared or needs follow-up.

## Mentors and sponsors

- **Mentors** are event staff with the `MENTOR` role. They publish office-hour slots; a team books a slot with a conditional update so two teams can't take the same one, and may hold two upcoming bookings. Help requests go to every mentor of the event.
- **Sponsors** are organizations with members who have the `SPONSOR` role. The public showcase counts anonymous views and link clicks. The talent export lists only approved participants who opted in with "share with sponsors".
- **Offline check-in:** the desk keeps a list on the device (name, team, registration status, in or out, and a fingerprint of each pass; no emails or pass codes), refreshed every 2 minutes. Offline, passes and searches are matched against it, and check-ins are queued with an explicit in or out and sent with their original time when back online (accepted up to 24 hours late). A check-in that turns out to be done already is dropped quietly. Signing out removes the list.
- **Unsaved work:** a judge's marks save themselves to the server as a draft; a team's project text is kept in the browser until it is saved. Saving a project sends the version it was opened with, so a newer save by a teammate is never overwritten silently.
- **Background refresh:** `LiveRefresh` checks the connection first, because a failed `router.refresh()` makes Next.js reload the page.

## Not built yet

Email for every notification type (today: password reset, registration decisions, team invites, deadline reminders, results and certificates). Advanced cross-event analytics and multi-organization (SaaS) support.
