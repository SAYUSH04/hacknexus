import { route, ok } from "@/lib/api";
import { assertRestoreKey } from "@/lib/restore-key";
import { restoreFile } from "@/services/full-backup";

/** Puts back the bytes of one uploaded file after the data is restored. */
export const PUT = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  await assertRestoreKey(req);
  await restoreFile((await params).id, Buffer.from(await req.arrayBuffer()));
  return ok();
});
