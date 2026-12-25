import "server-only";
import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

/**
 * Optional storage for PPTs outside the database: a private bucket that speaks
 * the S3 protocol, such as Neon Object Storage (5 GB on the free plan). Only
 * this server ever talks to it, so who may open a file is still decided in
 * services/decks.ts. Without these settings PPTs are kept in PostgreSQL.
 */
const { BUCKET_ENDPOINT, BUCKET_REGION, BUCKET_NAME, BUCKET_KEY_ID, BUCKET_SECRET } = process.env;

const client =
  BUCKET_ENDPOINT && BUCKET_NAME && BUCKET_KEY_ID && BUCKET_SECRET
    ? new AwsClient({ accessKeyId: BUCKET_KEY_ID, secretAccessKey: BUCKET_SECRET, region: BUCKET_REGION || "us-east-1", service: "s3", retries: 2 })
    : null;

export const bucketOn = () => !!client;

async function call(method: string, path: string, { body, timeoutMs = 20_000 }: { body?: Uint8Array<ArrayBuffer>; timeoutMs?: number } = {}) {
  if (!client) throw new Error("The storage bucket isn't set up on this site.");
  return client.fetch(`${BUCKET_ENDPOINT!.replace(/\/+$/, "")}/${BUCKET_NAME}${path}`, {
    method,
    body,
    // A signed fingerprint of the contents, so a piece damaged on the way is refused.
    headers: { "X-Amz-Content-Sha256": createHash("sha256").update(body ?? "").digest("hex") },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

const failed = async (what: string, res: Response) => new Error(`Bucket ${what} failed: ${res.status} ${(await res.text().catch(() => "")).slice(0, 300)}`);

export async function putObject(key: string, data: Uint8Array<ArrayBuffer>) {
  const res = await call("PUT", `/${key}`, { body: data });
  if (!res.ok) throw await failed("upload", res);
}

export async function getObject(key: string) {
  const res = await call("GET", `/${key}`);
  if (!res.ok) throw await failed("download", res);
  return new Uint8Array(await res.arrayBuffer());
}

/** Never throws: a file that stays behind only takes up space until the daily tidy-up. */
export async function deleteObjects(keys: string[]) {
  for (const key of keys) {
    await call("DELETE", `/${key}`).then(async (r) => { if (!r.ok && r.status !== 404) throw await failed("delete", r); }).catch((e) => console.error("[bucket]", e));
  }
}

/** Every key that starts with `prefix`. */
export async function listObjects(prefix: string, timeoutMs?: number) {
  const keys: string[] = [];
  for (;;) {
    const after = keys.length ? `&start-after=${encodeURIComponent(keys.at(-1)!)}` : "";
    const res = await call("GET", `/?list-type=2&prefix=${encodeURIComponent(prefix)}${after}`, { timeoutMs });
    if (!res.ok) throw await failed("listing", res);
    const xml = await res.text();
    // Our own keys hold nothing that XML would escape.
    const page = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]!);
    keys.push(...page);
    if (!page.length || !xml.includes("<IsTruncated>true</IsTruncated>")) return keys;
  }
}

/** Whether the bucket answers right now, for the organiser's page. */
export const bucketAnswers = () => listObjects("check/", 4000).then(() => true, () => false);
