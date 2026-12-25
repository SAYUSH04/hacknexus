import "server-only";
import { createHash } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { badRequest } from "@/lib/errors";
import { bucketOn } from "@/lib/bucket";

export const UPLOAD_PURPOSES = ["banner", "screenshot", "document"] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

// Vercel refuses any request over 4.5 MB before it reaches us, so nothing may be allowed to be bigger.
const LIMITS: Record<UploadPurpose, { types: string[]; maxBytes: number }> = {
  banner: { types: ["image/png", "image/jpeg", "image/webp"], maxBytes: 4 * 1024 * 1024 },
  screenshot: { types: ["image/png", "image/jpeg", "image/webp"], maxBytes: 4 * 1024 * 1024 },
  document: { types: ["application/pdf", "image/png", "image/jpeg", "image/webp"], maxBytes: 4 * 1024 * 1024 },
};

/** Detect the real type from the file's first bytes. Never trust the browser's claimed type. */
function sniff(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  return null;
}

export function validateUpload(purpose: UploadPurpose, buf: Buffer) {
  const rule = LIMITS[purpose];
  if (buf.length === 0) throw badRequest("The file is empty.");
  if (buf.length > rule.maxBytes) throw badRequest(`Files must be under ${rule.maxBytes / 1024 / 1024} MB.`);
  const type = sniff(buf);
  if (!type || !rule.types.includes(type)) {
    throw badRequest(purpose === "document" ? "Upload a PDF, PNG, JPEG or WebP file." : "Upload a PNG, JPEG or WebP image.");
  }
  return type;
}

const cloudinaryConfigured = () =>
  !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

/** Space one person's team files may take up, so nobody can fill the database. */
const MAX_BYTES_PER_PERSON = 60 * 1024 * 1024;

/**
 * Space uploads may take up in the database together. Neon's free plan stops every save on
 * the site at 1 GB, check-ins and scores included, so uploads stop well before.
 */
const MAX_BYTES_IN_DATABASE = 700 * 1024 * 1024;

/** Space PPTs may take up in the storage bucket, under the 5 GB of Neon's free plan. */
const MAX_BYTES_IN_BUCKET = 4.5 * 1024 * 1024 * 1024;

/** Space used by uploads. PPTs still arriving count in full, so teams uploading at once can't overshoot together. */
export async function storageUse(db: Prisma.TransactionClient = prisma) {
  const [database, bucket, arriving] = await Promise.all([
    db.storedFile.aggregate({ where: { inBucket: false }, _sum: { size: true } }),
    db.storedFile.aggregate({ where: { inBucket: true }, _sum: { size: true } }),
    db.slideDeck.aggregate({ where: { finishedAt: null }, _sum: { size: true } }),
  ]);
  const pending = arriving._sum.size ?? 0;
  return {
    database: { used: (database._sum.size ?? 0) + (bucketOn() ? 0 : pending), max: MAX_BYTES_IN_DATABASE },
    bucket: { used: (bucket._sum.size ?? 0) + (bucketOn() ? pending : 0), max: MAX_BYTES_IN_BUCKET },
  };
}

/** Refuses an upload that would leave too little room for the rest of the event. */
export async function assertRoomFor(bytes: number, where: "database" | "bucket", db?: Prisma.TransactionClient) {
  const { used, max } = (await storageUse(db))[where];
  if (used + bytes > max) throw badRequest("HackNexus has no room for more uploads. Tell the organisers, and paste a link to your file instead.");
}

/**
 * Stores a validated file and returns its URL. Banners are public, so they go
 * to Cloudinary when it's configured. Team files (screenshots, documents)
 * always stay in our database, because /api/files checks who is asking and a
 * Cloudinary link would open for anyone.
 */
export async function storeFile(opts: { baseUrl: string; ownerId: string; purpose: UploadPurpose; filename: string; mimeType: string; data: Buffer }) {
  const safeName = opts.filename.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "file";
  if (opts.purpose === "banner" && cloudinaryConfigured()) {
    const cloud = process.env.CLOUDINARY_CLOUD_NAME!;
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const folder = `hacknexus/${opts.purpose}`;
    const signature = createHash("sha1").update(`folder=${folder}&timestamp=${timestamp}${process.env.CLOUDINARY_API_SECRET}`).digest("hex");
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(opts.data)], { type: opts.mimeType }), safeName);
    form.append("api_key", process.env.CLOUDINARY_API_KEY!);
    form.append("timestamp", timestamp);
    form.append("folder", folder);
    form.append("signature", signature);
    const kind = opts.mimeType === "application/pdf" ? "raw" : "image";
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/${kind}/upload`, { method: "POST", body: form });
    if (!res.ok) {
      console.error("[storage] cloudinary upload failed", res.status, await res.text().catch(() => ""));
      throw badRequest("Upload failed. Please try again.");
    }
    const json = (await res.json()) as { secure_url: string };
    return { url: json.secure_url };
  }
  if (opts.purpose !== "banner") {
    const used = await prisma.storedFile.aggregate({ where: { ownerId: opts.ownerId, deckId: null }, _sum: { size: true } });
    if ((used._sum.size ?? 0) + opts.data.length > MAX_BYTES_PER_PERSON) {
      throw badRequest("You've used your 60 MB of uploads. Link to larger files on Drive or GitHub instead.");
    }
    await assertRoomFor(opts.data.length, "database");
  }
  const file = await prisma.storedFile.create({
    data: { ownerId: opts.ownerId, purpose: opts.purpose, filename: safeName, mimeType: opts.mimeType, size: opts.data.length, data: new Uint8Array(opts.data) },
    select: { id: true },
  });
  return { url: `${opts.baseUrl}/api/files/${file.id}` };
}
