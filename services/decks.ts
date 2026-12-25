import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { badRequest, conflict, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import type { DeckStartInput } from "@/lib/validations/deck";
import { partCount, partSize } from "@/lib/deck";
import { bucketOn, deleteObjects, getObject, listObjects, putObject } from "@/lib/bucket";
import { assertRoomFor } from "@/lib/storage";
import { locked } from "@/lib/tx";
import { canActAs } from "./hackathons";
import { submissionEligibility } from "./submissions";

/** An upload that started before the deadline may finish this long after it. */
const GRACE_MS = 10 * 60_000;

const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const PPT = "application/vnd.ms-powerpoint";
const PDF = "application/pdf";
const EXTENSION: Record<string, string> = { [PPTX]: "pptx", [PPT]: "ppt", [PDF]: "pdf" };

const PREFIX = "decks/";
const objectKey = (deckId: string, part: number) => `${PREFIX}${deckId}/${part}`;

const lockKey = (teamId: string) => `deck:${teamId}`;
const REPLACED = "This upload was stopped, because someone on your team started another one or removed it. Choose the file again.";

/** Other teams get the same answer as for a team that doesn't exist. */
async function assertMember(user: CurrentUser, teamId: string) {
  const member = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId, userId: user.id } }, select: { id: true } });
  if (!member) throw notFound("Team not found.");
}

async function assertOpen(teamId: string, graceMs = 0) {
  const { ok, reasons } = await submissionEligibility(teamId, graceMs);
  if (!ok) throw badRequest(reasons[0]!, reasons);
}

/** The team's finished PPT, without its contents. */
export function getDeck(teamId: string) {
  return prisma.slideDeck.findFirst({ where: { teamId, finishedAt: { not: null } }, select: { filename: true, size: true, finishedAt: true, uploadedBy: { select: { name: true } } } });
}

/** Every team of an event with its PPT, or null where there's none yet. For organisers only. */
export async function listDecks(hackathonId: string) {
  const teams = await prisma.team.findMany({
    where: { hackathonId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, slideDecks: { where: { finishedAt: { not: null } }, select: { filename: true, size: true, finishedAt: true } } },
  });
  return teams.map(({ slideDecks, ...t }) => ({ ...t, deck: slideDecks[0] ?? null }));
}

/** Deletes decks and returns their bucket keys, for the caller to delete once the transaction is through. */
async function dropDecks(tx: Prisma.TransactionClient, where: Prisma.SlideDeckWhereInput) {
  const parts = await tx.storedFile.findMany({ where: { inBucket: true, deck: where }, select: { deckId: true, part: true } });
  await tx.slideDeck.deleteMany({ where });
  return parts.map((p) => objectKey(p.deckId!, p.part!));
}

/** Starts an upload, or picks up the same file where it stopped. The team's current PPT stays until the new one is complete. */
export async function startDeck(user: CurrentUser, teamId: string, input: DeckStartInput) {
  await assertMember(user, teamId);
  await assertOpen(teamId);
  const { leftovers, ...upload } = await locked(lockKey(teamId), async (tx) => {
    const same = await tx.slideDeck.findFirst({
      where: { teamId, uploadKey: input.uploadKey, size: input.size },
      select: { id: true, finishedAt: true, parts: { select: { part: true } } },
    });
    const leftovers = await dropDecks(tx, { teamId, finishedAt: null, id: { not: same?.id } });
    if (same) return { leftovers, id: same.id, done: !!same.finishedAt, have: same.parts.map((p) => p.part!) };
    // One team at a time from here, or several could each be given the same last free megabytes.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('deck-space', 0))`;
    await assertRoomFor(input.size, bucketOn() ? "bucket" : "database", tx);
    // Control characters have no place in a name that ends up in a download header.
    const filename = input.filename.replace(/[\u0000-\u001f\u007f]/g, "").slice(-150);
    const deck = await tx.slideDeck.create({ data: { teamId, uploadedById: user.id, filename, size: input.size, uploadKey: input.uploadKey }, select: { id: true } });
    return { leftovers, id: deck.id, done: false, have: [] as number[] };
  });
  await deleteObjects(leftovers);
  return upload;
}

/** Checks everything about a piece except its contents, before the contents are read. */
export async function expectPart(user: CurrentUser, teamId: string, deckId: string, part: number) {
  await assertMember(user, teamId);
  const deck = await prisma.slideDeck.findFirst({ where: { id: deckId, teamId }, select: { size: true, finishedAt: true } });
  if (!deck) throw conflict(REPLACED);
  if (deck.finishedAt) throw conflict("This PPT is already complete.");
  if (!Number.isInteger(part) || part < 0 || part >= partCount(deck.size)) throw badRequest("That piece isn't part of this file.");
  await assertOpen(teamId, GRACE_MS);
  return partSize(deck.size, part);
}

/**
 * What a piece says about the file's real type. A .pptx is a zip and a .ppt is
 * an old Office container, like Word and Excel files, so one piece must also
 * hold what only PowerPoint puts in it.
 */
function inspect(part: number, data: Buffer) {
  const starts = (hex: string) => data.subarray(0, hex.length / 2).toString("hex") === hex;
  return {
    ...(part === 0 && { container: starts("504b0304") ? "zip" : starts("d0cf11e0a1b11ae1") ? "office" : starts("255044462d") ? "pdf" : null }),
    ...((data.includes("ppt/presentation.xml") || data.includes(Buffer.from("PowerPoint Document", "utf16le"))) && { hasSlides: true }),
  };
}

/** Stores one piece. Sending the same piece again changes nothing, so a lost answer is safe to retry. */
export async function savePart(user: CurrentUser, deckId: string, part: number, data: Buffer) {
  let inBucket = bucketOn();
  if (inBucket) {
    try {
      await putObject(objectKey(deckId, part), new Uint8Array(data));
    } catch (e) {
      // The database takes over, so a bucket that's down or full doesn't stop a team.
      console.error("[decks]", e);
      await assertRoomFor(data.length, "database");
      inBucket = false;
    }
  }
  try {
    await prisma.$transaction([
      prisma.slideDeck.update({ where: { id: deckId }, data: inspect(part, data), select: { id: true } }),
      prisma.storedFile.createMany({
        data: [{ ownerId: user.id, purpose: "deck", filename: `part-${part}`, mimeType: "application/octet-stream", size: data.length, data: inBucket ? new Uint8Array() : new Uint8Array(data), inBucket, deckId, part }],
        skipDuplicates: true,
      }),
    ]);
  } catch (e) {
    // The upload was replaced while this piece was on its way.
    if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2003", "P2025"].includes(e.code)) {
      if (inBucket) await deleteObjects([objectKey(deckId, part)]);
      throw conflict(REPLACED);
    }
    throw e;
  }
}

/** The bytes of a stored file, wherever they are kept. */
export async function fileBytes(f: { data: Uint8Array; inBucket: boolean; deckId: string | null; part: number | null }) {
  return f.inBucket ? getObject(objectKey(f.deckId!, f.part!)) : f.data;
}

/** Turns a complete upload into the team's PPT and frees the space of the one before it. */
export async function finishDeck(user: CurrentUser, teamId: string, deckId: string) {
  await assertMember(user, teamId);
  await assertOpen(teamId, GRACE_MS);
  const { accepted, leftovers } = await locked(lockKey(teamId), async (tx) => {
    const deck = await tx.slideDeck.findFirst({ where: { id: deckId, teamId }, select: { size: true, finishedAt: true, filename: true, container: true, hasSlides: true } });
    if (!deck) throw conflict(REPLACED);
    if (deck.finishedAt) return { accepted: true, leftovers: [] };
    const got = await tx.storedFile.aggregate({ where: { deckId }, _count: true, _sum: { size: true } });
    if (got._count !== partCount(deck.size) || got._sum.size !== deck.size) throw conflict("Some of the file is still missing. Choose it again to send the rest.");
    const mimeType = deck.container === "pdf" ? PDF : !deck.hasSlides ? null : deck.container === "zip" ? PPTX : deck.container === "office" ? PPT : null;
    if (!mimeType) return { accepted: false, leftovers: await dropDecks(tx, { id: deckId }) };
    const leftovers = await dropDecks(tx, { teamId, id: { not: deckId } });
    // A PDF named .pptx wouldn't open, so the name follows what the file really is.
    const filename = `${deck.filename.replace(/\.\w+$/, "")}.${EXTENSION[mimeType]}`;
    await tx.slideDeck.update({ where: { id: deckId }, data: { mimeType, filename, finishedAt: new Date() } });
    return { accepted: true, leftovers };
  });
  await deleteObjects(leftovers);
  // Thrown out here, because an error inside would bring the refused file back.
  if (!accepted) throw badRequest("That isn't a PowerPoint or PDF file. If it needs a password to open, remove the password and try again.");
}

/** Removes the team's PPT, and an upload that's still arriving. */
export async function removeDeck(user: CurrentUser, teamId: string) {
  await assertMember(user, teamId);
  await assertOpen(teamId);
  await deleteObjects(await locked(lockKey(teamId), (tx) => dropDecks(tx, { teamId })));
}

/** Daily: frees the space of uploads nobody finished, and of bucket files whose team or event was deleted. */
export async function tidyDecks() {
  await deleteObjects(await prisma.$transaction((tx) => dropDecks(tx, { finishedAt: null, createdAt: { lt: new Date(Date.now() - 86_400_000) } })));
  if (!bucketOn()) return;
  // Listed before asking the database, so a deck started in between is never taken for a leftover.
  const keys = await listObjects(PREFIX);
  const ids = [...new Set(keys.map((k) => k.split("/")[1]!))];
  const known = new Set((await prisma.slideDeck.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((d) => d.id));
  await deleteObjects(keys.filter((k) => !known.has(k.split("/")[1]!)));
}

/**
 * Who may open a team's PPT: its members, admins, and the event's judges once
 * the project is submitted. Everyone else can't tell whether there is one.
 */
export async function openDeck(user: CurrentUser, teamId: string) {
  const deck = await prisma.slideDeck.findFirst({
    where: { teamId, finishedAt: { not: null } },
    select: {
      id: true, filename: true, size: true, mimeType: true,
      team: { select: { name: true, hackathonId: true, submission: { select: { status: true } }, members: { where: { userId: user.id }, select: { id: true } } } },
    },
  });
  const allowed =
    deck &&
    (user.role === "ADMIN" ||
      deck.team.members.length > 0 ||
      (deck.team.submission?.status === "SUBMITTED" && (await canActAs(user, deck.team.hackathonId, "JUDGE"))));
  if (!allowed) throw notFound("PPT not found.");

  let part = 0;
  // One piece at a time, as fast as the browser takes them. Streaming also avoids Vercel's 4.5 MB limit on answers.
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (part >= partCount(deck.size)) return controller.close();
      const row = await prisma.storedFile.findUnique({ where: { deckId_part: { deckId: deck.id, part } }, select: { data: true, inBucket: true, deckId: true, part: true } });
      const data = row && (await fileBytes(row));
      // Replaced meanwhile, or not put back yet after a restore: fail the download instead of handing over a broken file.
      if (data?.length !== partSize(deck.size, part)) throw new Error(`PPT ${deck.id} is missing piece ${part}`);
      part++;
      controller.enqueue(data);
    },
  });
  return { body, size: deck.size, mimeType: deck.mimeType!, filename: `${deck.team.name} - ${deck.filename}` };
}
