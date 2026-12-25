import { prisma } from "@/lib/prisma";
import type { CurrentUser } from "@/lib/auth/session";
import { fileBytes } from "./decks";
import { canActAs } from "./hackathons";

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
  const meta = await prisma.storedFile.findUnique({ where: { id }, select: { ownerId: true, purpose: true } });
  if (!meta) return null;
  const isPublic = meta.purpose === "banner";
  if (!isPublic) {
    const viewer = await getViewer();
    if (!viewer || !(await canOpen(id, meta.ownerId, viewer))) return null;
  }
  const file = await prisma.storedFile.findUnique({ where: { id }, select: { data: true, mimeType: true, filename: true, inBucket: true, deckId: true, part: true } });
  return file && { mimeType: file.mimeType, filename: file.filename, data: await fileBytes(file), isPublic };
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
