import { prisma } from "@/lib/prisma";
import { forbidden } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { fileBytes } from "./decks";
import { canActAs } from "./hackathons";

type OpenFile = { mimeType: string; filename: string; data: Uint8Array; isPublic: boolean };

/**
 * Banners kept in memory once read. Anyone can ask for a banner any number of times, and
 * Neon's free plan stops the site after 5 GB of outgoing data a month. An id never gets new contents.
 */
const banners = new Map<string, OpenFile>();
const MAX_BANNERS = 10;

/**
 * Who may open an uploaded file:
 *  - banners: everyone, they're on public event pages
 *  - screenshots and documents: the person who uploaded it, the team whose
 *    submission lists it, that event's judges once it's submitted, and admins
 *  - pieces of a PPT: the person who uploaded it and admins, whose backups save
 *    them. Teams and judges open the whole PPT instead (openDeck in decks.ts)
 * Everyone else gets the same "not found" as for a file that doesn't exist.
 */
export async function getFileFor(id: string, getViewer: () => Promise<CurrentUser | null>) {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null;
  const banner = banners.get(id);
  if (banner) return banner;
  const meta = await prisma.storedFile.findUnique({ where: { id }, select: { ownerId: true, purpose: true } });
  if (!meta) return null;
  const isPublic = meta.purpose === "banner";
  if (!isPublic) {
    const viewer = await getViewer();
    if (!viewer || !(await canOpen(id, meta.ownerId, viewer))) return null;
    // Opening the same 4 MB file in a loop would use up that same allowance. Admins' backups read every file.
    if (viewer.role !== "ADMIN") await rateLimit(`file-open:${viewer.id}`, viewer.role === "PARTICIPANT" ? 100 : 600, 60 * 60 * 1000);
  }
  const file = await prisma.storedFile.findUnique({ where: { id }, select: { data: true, mimeType: true, filename: true, inBucket: true, deckId: true, part: true } });
  if (!file) return null;
  const opened: OpenFile = { mimeType: file.mimeType, filename: file.filename, data: await fileBytes(file), isPublic };
  if (isPublic && banners.size < MAX_BANNERS) banners.set(id, opened);
  return opened;
}

/**
 * Only people who can put a file in a submission may upload one: approved, and on a team in an
 * event that's on. Otherwise strangers could sign up again and again and fill the space teams need.
 */
export async function assertMayUpload(user: CurrentUser) {
  if (user.role === "ADMIN") return;
  const [row] = await prisma.$queryRaw<{ ok: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM "TeamMember" m
      JOIN "Registration" r ON r."userId" = m."userId" AND r."hackathonId" = m."hackathonId" AND r."status" = 'APPROVED'
      JOIN "Hackathon" h ON h."id" = m."hackathonId" AND h."status" = 'PUBLISHED'
      WHERE m."userId" = ${user.id}) AS "ok"`;
  if (!row?.ok) throw forbidden("Only approved members of a team can upload files.");
}

async function canOpen(fileId: string, ownerId: string, viewer: CurrentUser) {
  if (viewer.mustChangePassword) return false;
  if (viewer.id === ownerId || viewer.role === "ADMIN") return true;
  // saveSubmission only accepts files the team uploaded, so being listed is proof the file is the team's.
  const link = `%/api/files/${fileId}`;
  const listedIn = await prisma.$queryRaw<{ hackathonId: string; status: string; isMember: boolean }[]>`
    SELECT s."hackathonId", s."status"::text AS "status",
           EXISTS (SELECT 1 FROM "TeamMember" m WHERE m."teamId" = s."teamId" AND m."userId" = ${viewer.id}) AS "isMember"
    FROM "Submission" s
    WHERE EXISTS (SELECT 1 FROM unnest(s."screenshots" || s."documents") AS u(url) WHERE u.url LIKE ${link})`;
  for (const s of listedIn) {
    if (s.isMember) return true;
    if (s.status === "SUBMITTED" && (await canActAs(viewer, s.hackathonId, "JUDGE"))) return true;
  }
  return false;
}
