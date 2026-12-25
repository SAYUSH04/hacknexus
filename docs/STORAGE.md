# More room for teams' PPTs

Without any setup, PPTs are kept in the database. Neon's free plan stops all saving at 1 GB, so HackNexus stops uploads at 700 MB. Ten teams at the 25 MB limit use 250 MB.

Neon also gives every free project 5 GB of file storage, separate from the database. To use it:

1. In the [Neon Console](https://console.neon.tech), open the HackNexus project → Object Storage, and create a bucket. Keep it **private**.
2. Settings → Credentials → **Create credential**, with `storage:read` and `storage:write`. Copy the secret straight away.
3. In Vercel, open the project → Settings → Environment Variables, and add these for Production:

| Name | Value |
| --- | --- |
| `BUCKET_ENDPOINT` | The storage address Neon shows, starting with `https://br-` |
| `BUCKET_REGION` | `ap-southeast-1` |
| `BUCKET_NAME` | The bucket's name |
| `BUCKET_KEY_ID` | The credential's token ID, starting with `nak_` |
| `BUCKET_SECRET` | The credential's S3 secret, starting with `nsk_` |

4. Redeploy. The event's Submissions page then shows space used "of 4608.0 MB, in the storage bucket". A red line there means the bucket isn't answering.

If the Render backup site shares the main database, give it the same five values, or it can't open PPTs from the bucket.

- **Turning it on later is safe.** PPTs already in the database stay there and still open. Turning it off isn't: PPTs in the bucket can't be opened until it's back on.
- **If the bucket fails,** new PPTs go into the database.
- **Downloads are the other limit.** Neon's free plan allows 5 GB of outgoing data a month, for the database and files together, and stops the site past that. Opening all ten PPTs at full size uses about 250 MB. So does each new run of the Backups page, which copies every PPT once.
