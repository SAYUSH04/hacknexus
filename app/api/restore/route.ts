import { gunzipSync } from "node:zlib";
import { route, ok } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { assertRestoreKey } from "@/lib/restore-key";
import { databaseSummary, restoreDatabase } from "@/services/full-backup";

const MAX_BYTES = 200 * 1024 * 1024;

/** What this site holds now. */
export const GET = route(async (req) => {
  await assertRestoreKey(req);
  return ok(await databaseSummary());
});

/** Replaces the whole database with the backup's data part (gzipped JSON). */
export const POST = route(async (req) => {
  await assertRestoreKey(req);
  let json: string;
  try {
    json = gunzipSync(Buffer.from(await req.arrayBuffer()), { maxOutputLength: MAX_BYTES }).toString("utf8");
  } catch {
    throw badRequest("The backup couldn't be read.");
  }
  await restoreDatabase(json);
  return ok(await databaseSummary());
});
