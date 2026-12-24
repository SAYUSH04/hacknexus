/**
 * The .hnx backup file: everything encrypted with a password, so a lost laptop
 * or a synced folder doesn't leak anyone's details. Uses Web Crypto only, so
 * the same code runs in the browser (which makes and opens the files) and Node.
 *
 *   "HNXB1\n" | salt (16) | iv (12) | AES-256-GCM( header length (4) | header JSON | parts… )
 */
const MAGIC = new TextEncoder().encode("HNXB1\n");
const ITERATIONS = 600_000;
/** The part holding the database tables (gzipped JSON). Every other part is an uploaded file, named by its id. */
export const DATA_PART = "data";

export type Part = { name: string; bytes: Uint8Array<ArrayBuffer> };
export type BackupKey = { salt: Uint8Array<ArrayBuffer>; key: CryptoKey };

export async function makeKey(password: string, salt = crypto.getRandomValues(new Uint8Array(16))): Promise<BackupKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { salt, key };
}

function concat(chunks: Uint8Array[]) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export async function sealBackup({ salt, key }: BackupKey, parts: Part[]) {
  const header = new TextEncoder().encode(JSON.stringify(parts.map((p) => ({ name: p.name, size: p.bytes.length }))));
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, header.length);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, concat([length, header, ...parts.map((p) => p.bytes)]));
  return concat([MAGIC, salt, iv, new Uint8Array(sealed)]);
}

/** `keys` remembers derived keys between files of one backup run, which share a salt. */
export async function openBackup(file: Uint8Array<ArrayBuffer>, password: string, keys = new Map<string, BackupKey>()): Promise<Part[]> {
  if (file.length < 50 || !MAGIC.every((b, i) => file[i] === b)) throw new Error("That isn't a HackNexus backup file.");
  const salt = file.slice(6, 22);
  const id = salt.join();
  const k = keys.get(id) ?? (await makeKey(password, salt));
  keys.set(id, k);
  let plain: Uint8Array<ArrayBuffer>;
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: file.slice(22, 34) }, k.key, file.slice(34)));
  } catch {
    throw new Error("Wrong password, or the file is damaged. Use the admin password you had when the backup was made.");
  }
  let at = 4 + new DataView(plain.buffer).getUint32(0);
  const header = JSON.parse(new TextDecoder().decode(plain.slice(4, at))) as { name: string; size: number }[];
  return header.map((h) => ({ name: h.name, bytes: plain.slice(at, (at += h.size)) }));
}

export async function gunzipText(bytes: Uint8Array<ArrayBuffer>) {
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

/** What's inside the "data" part. */
export type BackupData = {
  format: 1;
  takenAt: string;
  /** The newest database migration, so a copy never goes into an older version of the site. */
  migration: string;
  files: { id: string; size: number }[];
  tables: Record<string, Record<string, unknown>[]>;
};
