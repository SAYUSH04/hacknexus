# Backups: what to do when something breaks

| What breaks | What you switch to | What you lose |
|---|---|---|
| Vercel (site down or paused) | **hacknexus-backup** on Render, same Neon database | Nothing |
| Neon (database down or over its limit) | **hacknexus-spare** on Render, its own database, loaded from your backup folder | Changes since the last copy, up to about 10 minutes |
| Venue internet | Phone hotspot. Without one: the Excel files in the backup folder, offline pass scanning, paper score sheets | Nothing, if you type or upload the paper results later |
| Your laptop | Any other computer: sign in, open **Backups**, start again | Nothing, unless Neon is down too. Keep a second copy of the folder on a USB stick |
| The admin account | A second admin, held by someone else (**Users & roles**) | Nothing |

## Set up once (about 15 minutes, free)

Do this a few days before the event, not months: Render's free database stops working 30 days after it's created.

1. Create a free account at [render.com](https://render.com) with GitHub.
2. Open <https://render.com/deploy?repo=https://github.com/SAYUSH04/hacknexus>. Render reads `render.yaml` and lists two sites and a database.
3. It asks for `DATABASE_URL` and `DIRECT_URL` for **hacknexus-backup**. In [Neon](https://console.neon.tech), open the project, press **Connect**, and copy the string with connection pooling on (`DATABASE_URL`) and then off (`DIRECT_URL`). Never put these in GitHub or a chat.
4. Wait until both sites say **Live**, then write down their links. On the spare site, open **Environment** and save `RESTORE_KEY` somewhere you can reach during the event.
5. **Try it.** On HackNexus, open **Backups** and press **Download one copy**. Open `<spare site link>/restore`, load that file, then sign in there.

## On the day

1. In Chrome or Edge on a laptop that stays plugged in, open **Backups**, enter your password, and pick a new folder. Keep the tab open. It saves a full copy every 10 minutes and turns red if it can't.
2. Open both Render links in the morning. They sleep after 15 quiet minutes and take about a minute to wake.
3. Print the paper score sheets and one Excel copy of the registrations.

## Switching

- **To hacknexus-backup:** send everyone the link. People sign in again with the same password. Nothing needs copying back afterwards.
- **To hacknexus-spare:** open `/restore` there, enter the restore key, pick the backup folder and enter the admin password. Then send the link. Tell everyone to stay on the spare site until the event ends, even if the main one comes back: the two don't share changes.
- Both backup sites show a yellow label, so you can tell where you are.
- If two-step sign-in is on, use a recovery code on the backup sites. App codes only work on the main site.

## Bringing the spare site's data back

1. On the spare site, open **Backups** and press **Download one copy**.
2. Download a copy of the main site too, in case you want to look something up.
3. In Vercel, add `RESTORE_KEY` (a random string of 16 characters or more) to the main site's environment variables and redeploy.
4. Open `/restore` on the main site and load the file. It replaces everything there.
5. Remove `RESTORE_KEY` in Vercel and redeploy. Without it, `/restore` doesn't exist.

## How it works

- `POST /api/admin/backup` reads every table at one instant (`services/full-backup.ts`). The browser encrypts it with the admin's password (`lib/backup-file.ts`: PBKDF2, AES-256-GCM) before saving. Rate-limit counters and password reset links are left out.
- `/restore` decrypts in the browser and sends the data in. The database is replaced in one transaction, so a failed restore changes nothing. Uploaded files follow one by one.
- A backup made by a newer version of the site is refused by an older one. An older backup loads into a newer site.
- Neon's free plan can also rewind the database to any moment in the last 6 hours. Scheduled snapshots need a paid plan.
- `npm run test:backup` (server running with `RESTORE_KEY` set) saves a backup, loads it into an empty second site and compares every table.
