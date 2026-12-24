import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { newToken, randomCode } from "@/lib/codes";
import { validateUpload } from "@/lib/storage";
import { locked } from "@/lib/tx";
import { fitsOnSheet, type SheetCriterion } from "@/lib/score-sheets/layout";
import type { CurrentUser } from "@/lib/auth/session";
import type { createSheetsSchema, saveMarksSchema } from "@/lib/validations/score-sheets";
import { GENERATED_LOGIN_DOMAIN } from "./staff-accounts";

/** More than this and the PDF is too big to send in one go. Print the rest as a second set. */
export const MAX_SHEETS = 400;

/**
 * Judges who only use paper still need a name on the leaderboard, the score
 * spread and the backup. They get a judge record that can't sign in: it is
 * inactive and nobody knows its password. An admin can turn it into a real
 * login later from Judges & volunteers and Users & roles.
 */
const PAPER_JUDGE = "paper-judge-";
export const isPaperJudge = (email: string) => email.startsWith(PAPER_JUDGE) && email.endsWith(`@${GENERATED_LOGIN_DOMAIN}`);

export function sheetCriteria(json: Prisma.JsonValue): SheetCriterion[] {
  return (json as SheetCriterion[]).map((c) => ({ name: c.name, description: c.description ?? null, weight: c.weight, maxScore: c.maxScore }));
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ── What the assistant needs to know ──────────────────────────────────

export async function findEventForSheets(rawCode: string) {
  const code = rawCode.trim();
  const h = await prisma.hackathon.findFirst({
    where: { OR: [{ slug: code.toLowerCase() }, { id: code }] },
    select: {
      id: true, slug: true, title: true, startsAt: true, resultsPublishedAt: true,
      criteria: { orderBy: { order: "asc" }, select: { name: true, description: true, weight: true, maxScore: true } },
      teams: { orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { scoreSheets: true } } } },
      staff: { where: { role: "JUDGE" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
  if (!h) throw notFound("I can't find a hackathon with that ID. It's the last part of the event's web address, like nexus-hack-winter.");
  const locked = await prisma.evaluation.count({ where: { status: "SUBMITTED", submission: { hackathonId: h.id } } });
  return {
    id: h.id,
    slug: h.slug,
    title: h.title,
    date: h.startsAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }),
    published: !!h.resultsPublishedAt,
    criteria: h.criteria,
    /** Scores are already in, so the categories can't change any more. */
    criteriaLocked: locked > 0,
    teams: h.teams.map((t) => ({ id: t.id, name: t.name, hasSheets: t._count.scoreSheets > 0 })),
    judges: h.staff.map((s) => ({ id: s.user.id, name: s.user.name, paper: isPaperJudge(s.user.email) })),
  };
}
export type SheetEvent = Awaited<ReturnType<typeof findEventForSheets>>;

// ── Making sheets ─────────────────────────────────────────────────────

/** Makes the event's rubric match the categories typed for the sheets, keeping what didn't change. */
async function applyCategories(tx: Prisma.TransactionClient, hackathonId: string, wanted: SheetCriterion[]) {
  const current = await tx.judgingCriterion.findMany({ where: { hackathonId } });
  const pairs = wanted.map((w) => ({ w, c: current.find((c) => same(c.name, w.name)) }));
  const changed = current.length !== wanted.length || pairs.some(({ w, c }) => !c || c.maxScore !== w.maxScore || c.weight !== w.weight);
  if (changed && (await tx.evaluation.count({ where: { status: "SUBMITTED", submission: { hackathonId } } })) > 0) {
    throw conflict("Judges have already submitted scores, so the categories are locked. Make the sheets with the current ones.");
  }
  const keep = pairs.flatMap((p) => (p.c ? [p.c.id] : []));
  await tx.judgingCriterion.deleteMany({ where: { hackathonId, id: { notIn: keep } } });
  for (const [order, { w, c }] of pairs.entries()) {
    if (c) {
      // A draft mark given out of the old maximum would mean something else now.
      if (c.maxScore !== w.maxScore) await tx.score.deleteMany({ where: { criterionId: c.id } });
      await tx.judgingCriterion.update({ where: { id: c.id }, data: { order, maxScore: w.maxScore, weight: w.weight, ...(w.description ? { description: w.description } : {}) } });
    } else {
      await tx.judgingCriterion.create({ data: { hackathonId, order, name: w.name, description: w.description ?? null, maxScore: w.maxScore, weight: w.weight } });
    }
  }
}

export async function createSheets(actor: CurrentUser, hackathonId: string, input: z.infer<typeof createSheetsSchema>) {
  const unusable = await bcrypt.hash(newToken(), 10);
  const result = await locked(`sheets:${hackathonId}`, async (tx) => {
    const h = await tx.hackathon.findUnique({ where: { id: hackathonId }, select: { resultsPublishedAt: true } });
    if (!h) throw notFound("Hackathon not found.");
    if (h.resultsPublishedAt) throw badRequest("Results are already published. Unpublish them before making new score sheets.");

    if (input.criteria) await applyCategories(tx, hackathonId, input.criteria);
    const criteria = await tx.judgingCriterion.findMany({ where: { hackathonId }, orderBy: { order: "asc" }, select: { name: true, description: true, weight: true, maxScore: true } });
    if (!criteria.length) throw badRequest("Add at least one category first.");
    if (!fitsOnSheet(criteria)) throw badRequest("That's too many categories for one page. Use up to 14 marked out of 10, or 7 with bigger marks.");

    const staff = await tx.eventStaff.findMany({ where: { hackathonId, role: "JUDGE" }, select: { userId: true, user: { select: { name: true } } } });
    if (input.judgeIds.some((id) => !staff.some((s) => s.userId === id))) throw badRequest("One of those judges isn't on this event any more.");
    const judges = new Set(input.judgeIds);
    for (const name of input.newJudges) {
      const known = staff.find((s) => same(s.user.name, name));
      if (known) { judges.add(known.userId); continue; }
      const u = await tx.user.create({
        data: { name, email: `${PAPER_JUDGE}${randomCode(10).toLowerCase()}@${GENERATED_LOGIN_DOMAIN}`, password: unusable, role: "JUDGE", isActive: false, mustChangePassword: true },
      });
      await tx.eventStaff.create({ data: { hackathonId, userId: u.id, role: "JUDGE", responsibilities: "Judges on paper" } });
      staff.push({ userId: u.id, user: { name } });
      judges.add(u.id);
    }
    if (!judges.size) throw badRequest("Choose at least one judge.");

    const teams = await tx.team.findMany({ where: { hackathonId, ...(input.teamIds ? { id: { in: input.teamIds } } : {}) }, select: { id: true } });
    if (!teams.length) throw badRequest("There are no teams to make sheets for yet.");
    const conflicts = new Set(
      (await tx.judgeConflict.findMany({ where: { hackathonId, judgeId: { in: [...judges] } }, select: { judgeId: true, submission: { select: { teamId: true } } } })).map((c) => `${c.judgeId}:${c.submission.teamId}`),
    );
    const pairs = [...judges].flatMap((judgeId) => teams.filter((t) => !conflicts.has(`${judgeId}:${t.id}`)).map((t) => ({ judgeId, teamId: t.id })));
    if (!pairs.length) throw badRequest("Those judges have a conflict of interest with every team chosen.");
    if (pairs.length > MAX_SHEETS) throw badRequest(`That's ${pairs.length} sheets. Make up to ${MAX_SHEETS} at a time, for example a few judges per set.`);

    const batch = await tx.scoreSheetBatch.create({ data: { hackathonId, dateText: input.dateText, criteria, createdById: actor.id } });
    await tx.scoreSheet.createMany({ data: pairs.map((p) => ({ ...p, batchId: batch.id, code: randomCode(8) })) });
    return { batchId: batch.id, sheets: pairs.length, judges: judges.size, teams: teams.length, skipped: conflicts.size };
  });
  await audit(actor.id, "score_sheets.create", "Hackathon", hackathonId, result);
  return result;
}

export async function deleteBatch(actor: CurrentUser, hackathonId: string, batchId: string) {
  await locked(`sheets:${hackathonId}`, async (tx) => {
    const b = await tx.scoreSheetBatch.findFirst({ where: { id: batchId, hackathonId }, select: { _count: { select: { sheets: { where: { status: "CONFIRMED" } } } } } });
    if (!b) throw notFound("Those sheets don't exist any more.");
    if (b._count.sheets) throw badRequest("Marks from these sheets are already saved, so the set can't be deleted.");
    await tx.scoreSheetBatch.delete({ where: { id: batchId } });
  });
  await audit(actor.id, "score_sheets.delete", "Hackathon", hackathonId, { batchId });
}

/** Everything the PDF prints. Team names are read fresh, so a rename shows on the next download. */
export async function getBatchForPrint(hackathonId: string, batchId: string, judgeId?: string) {
  const b = await prisma.scoreSheetBatch.findFirst({
    where: { id: batchId, hackathonId },
    include: {
      hackathon: { select: { title: true, slug: true } },
      sheets: {
        where: judgeId ? { judgeId } : undefined,
        select: { code: true, judge: { select: { id: true, name: true } }, team: { select: { name: true, leader: { select: { name: true } } } } },
      },
    },
  });
  if (!b || !b.sheets.length) throw notFound("Those sheets don't exist any more.");
  const byName = new Intl.Collator("en", { numeric: true }).compare;
  b.sheets.sort((x, y) => byName(x.judge.name, y.judge.name) || x.judge.id.localeCompare(y.judge.id) || byName(x.team.name, y.team.name));
  return { ...b, criteria: sheetCriteria(b.criteria) };
}

// ── Reading sheets back ───────────────────────────────────────────────

export async function listSheets(hackathonId: string) {
  const [batches, evaluations, criteria, staff] = await Promise.all([
    prisma.scoreSheetBatch.findMany({
      where: { hackathonId },
      orderBy: { createdAt: "desc" },
      include: { sheets: { select: { id: true, code: true, status: true, teamId: true, judgeId: true, imageFileId: true, team: { select: { name: true, submission: { select: { status: true } } } }, judge: { select: { name: true } } } } },
    }),
    prisma.evaluation.findMany({
      where: { status: "SUBMITTED", submission: { hackathonId } },
      select: { judgeId: true, comments: true, submission: { select: { teamId: true } }, scores: { select: { criterionId: true, value: true } } },
    }),
    prisma.judgingCriterion.findMany({ where: { hackathonId } }),
    prisma.eventStaff.findMany({ where: { hackathonId, role: "JUDGE" }, select: { userId: true } }),
  ]);
  const judging = new Set(staff.map((s) => s.userId));
  const evalOf = new Map(evaluations.map((e) => [`${e.submission.teamId}:${e.judgeId}`, e]));
  const byName = new Intl.Collator("en", { numeric: true }).compare;
  const confirmed = new Set(batches.flatMap((b) => b.sheets.filter((s) => s.status === "CONFIRMED").map((s) => `${s.teamId}:${s.judgeId}`)));
  return batches.map((b) => {
    const printed = sheetCriteria(b.criteria);
    const ids = matchCriteria(printed, criteria);
    return {
      id: b.id,
      dateText: b.dateText,
      createdAt: b.createdAt,
      criteria: printed,
      /** Printed before the categories changed, so marks from it can't be used. */
      outdated: !ids,
      sheets: b.sheets
        .map((s) => {
          const e = s.status === "CONFIRMED" ? evalOf.get(`${s.teamId}:${s.judgeId}`) : undefined;
          return {
            id: s.id,
            code: s.code,
            teamId: s.teamId,
            team: s.team.name,
            judgeId: s.judgeId,
            judge: s.judge.name,
            confirmed: s.status === "CONFIRMED",
            /** This judge's marks for the team came in another way, so this copy isn't needed. */
            covered: s.status === "CONFIRMED" ? null : confirmed.has(`${s.teamId}:${s.judgeId}`) ? ("sheet" as const) : evalOf.has(`${s.teamId}:${s.judgeId}`) ? ("online" as const) : null,
            /** Taken off the event without judging this team, so nobody waits for this sheet. */
            judgeLeft: s.status !== "CONFIRMED" && !judging.has(s.judgeId),
            submittedOnline: s.team.submission?.status === "SUBMITTED",
            imageUrl: s.imageFileId ? `/api/files/${s.imageFileId}` : null,
            marks: e && ids ? ids.map((id) => e.scores.find((x) => x.criterionId === id)?.value ?? 0) : null,
            comments: e?.comments ?? null,
          };
        })
        .sort((x, y) => byName(x.judge, y.judge) || byName(x.team, y.team)),
    };
  });
}
/** How many paper sheets still have to come back: [saved, expected]. */
export async function sheetProgress(hackathonId: string) {
  const sheets = (await listSheets(hackathonId)).filter((b) => !b.outdated).flatMap((b) => b.sheets).filter((s) => !s.covered && !s.judgeLeft);
  return { saved: sheets.filter((s) => s.confirmed).length, expected: new Set(sheets.map((s) => `${s.judgeId}:${s.teamId}`)).size };
}

export type SheetBatchView = Awaited<ReturnType<typeof listSheets>>[number];
export type SheetView = SheetBatchView["sheets"][number];

/**
 * The event's criteria ids in printed order, or null when the rubric is no
 * longer the printed one. Matched by name because applying a preset gives
 * the same categories new ids.
 */
function matchCriteria(printed: SheetCriterion[], current: { id: string; name: string; maxScore: number }[]) {
  if (printed.length !== current.length) return null;
  const ids = printed.map((p) => current.find((c) => same(c.name, p.name) && c.maxScore === p.maxScore)?.id);
  return ids.every((id): id is string => !!id) ? ids : null;
}

async function findSheet(tx: Prisma.TransactionClient, hackathonId: string, sheetId: string) {
  const sheet = await tx.scoreSheet.findFirst({
    where: { id: sheetId, batch: { hackathonId } },
    include: { batch: { select: { criteria: true, hackathon: { select: { resultsPublishedAt: true } } } }, team: { select: { name: true } }, judge: { select: { name: true } } },
  });
  if (!sheet) throw notFound("That score sheet doesn't belong to this event.");
  if (sheet.batch.hackathon.resultsPublishedAt) throw badRequest("Results are published; scores are locked.");
  return sheet;
}

const teamOf = async (sheetId: string) => (await prisma.scoreSheet.findUnique({ where: { id: sheetId }, select: { teamId: true } }))?.teamId ?? "none";

/**
 * Saves the marks an admin confirmed from one paper sheet as that judge's
 * submitted evaluation, exactly like a digital scorecard. Saving the same
 * sheet again corrects it, until results are published.
 */
export async function saveSheetMarks(actor: CurrentUser, hackathonId: string, sheetId: string, input: z.infer<typeof saveMarksSchema>) {
  const image = input.image ? Buffer.from(input.image.slice(input.image.indexOf(",") + 1), "base64") : null;
  if (image) validateUpload("screenshot", image);

  // Same lock as a team saving its submission, since this may create or submit it.
  const saved = await locked(`submission:${await teamOf(sheetId)}`, async (tx) => {
    const sheet = await findSheet(tx, hackathonId, sheetId);
    const { teamId, judgeId } = sheet;
    const printed = sheetCriteria(sheet.batch.criteria);
    const ids = matchCriteria(printed, await tx.judgingCriterion.findMany({ where: { hackathonId } }));
    if (!ids) throw conflict("This sheet was printed with different categories than the event has now, so its marks can't be used.");
    if (input.marks.length !== printed.length) throw badRequest("Give a mark for every category.");
    printed.forEach((c, i) => {
      if (input.marks[i]! > c.maxScore) throw badRequest(`${c.name} must be between 0 and ${c.maxScore}.`);
    });

    let submission = await tx.submission.findUnique({ where: { teamId }, select: { id: true, status: true } });
    if (!submission) {
      // The team presented in person and never submitted online. No submittedAt marks it as ours to undo.
      submission = await tx.submission.create({
        data: { hackathonId, teamId, title: sheet.team.name, description: "Presented in person and judged on paper.", status: "SUBMITTED" },
        select: { id: true, status: true },
      });
    } else if (submission.status === "DRAFT") {
      await tx.submission.update({ where: { id: submission.id }, data: { status: "SUBMITTED", submittedAt: null } });
    }
    const pair = { submissionId_judgeId: { submissionId: submission.id, judgeId } };
    if (await tx.judgeConflict.findUnique({ where: pair })) throw badRequest(`${sheet.judge.name} declared a conflict of interest with ${sheet.team.name}.`);

    const assignment = await tx.judgeAssignment.upsert({ where: pair, create: { hackathonId, submissionId: submission.id, judgeId }, update: {} });
    // The same judge could be saving this scorecard online right now.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`scorecard:${assignment.id}`}, 0))`;
    const existing = await tx.evaluation.findUnique({ where: { assignmentId: assignment.id }, select: { status: true } });
    if (existing?.status === "SUBMITTED" && sheet.status !== "CONFIRMED") {
      const other = await tx.scoreSheet.findFirst({ where: { teamId, judgeId, status: "CONFIRMED" }, select: { code: true } });
      throw conflict(
        other
          ? `${sheet.judge.name}'s marks for ${sheet.team.name} are already saved from sheet ${other.code}. Correct that one instead.`
          : `${sheet.judge.name} already submitted marks for ${sheet.team.name} online.`,
      );
    }
    const data = { status: "SUBMITTED" as const, submittedAt: new Date(), comments: input.comments ?? null };
    const evaluation = await tx.evaluation.upsert({
      where: { assignmentId: assignment.id },
      create: { ...data, assignmentId: assignment.id, submissionId: submission.id, judgeId },
      update: data,
    });
    await tx.score.deleteMany({ where: { evaluationId: evaluation.id } });
    await tx.score.createMany({ data: ids.map((criterionId, i) => ({ evaluationId: evaluation.id, criterionId, value: input.marks[i]! })) });

    let imageFileId = sheet.imageFileId;
    if (image) {
      if (imageFileId) await tx.storedFile.deleteMany({ where: { id: imageFileId } });
      // Purpose isn't one the public upload route accepts; services/files.ts opens it for admins only.
      const file = await tx.storedFile.create({
        data: { ownerId: actor.id, purpose: "score-sheet", filename: `sheet-${sheet.code}.jpg`, mimeType: "image/jpeg", size: image.length, data: new Uint8Array(image) },
        select: { id: true },
      });
      imageFileId = file.id;
    }
    await tx.scoreSheet.update({ where: { id: sheet.id }, data: { status: "CONFIRMED", confirmedById: actor.id, confirmedAt: new Date(), imageFileId } });
    return { code: sheet.code, team: sheet.team.name, judge: sheet.judge.name, corrected: sheet.status === "CONFIRMED" };
  });
  await audit(actor.id, saved.corrected ? "score_sheets.correct" : "score_sheets.confirm", "ScoreSheet", sheetId, { hackathonId, ...saved, marks: input.marks });
  return saved;
}

/** Takes a saved sheet's marks out of the ranking again. */
export async function removeSheetMarks(actor: CurrentUser, hackathonId: string, sheetId: string) {
  const removed = await locked(`submission:${await teamOf(sheetId)}`, async (tx) => {
    const sheet = await findSheet(tx, hackathonId, sheetId);
    if (sheet.status !== "CONFIRMED") throw badRequest("This sheet has no saved marks.");
    const submission = await tx.submission.findUnique({ where: { teamId: sheet.teamId }, select: { id: true, submittedAt: true, _count: { select: { versions: true } } } });
    if (submission) {
      await tx.evaluation.deleteMany({ where: { submissionId: submission.id, judgeId: sheet.judgeId } });
      // Only in the ranking because of paper marks: take it out again once the last ones go.
      if (!submission.submittedAt) {
        await tx.judgeAssignment.deleteMany({ where: { submissionId: submission.id, judgeId: sheet.judgeId } });
        if (!(await tx.evaluation.count({ where: { submissionId: submission.id } }))) {
          if (submission._count.versions) await tx.submission.update({ where: { id: submission.id }, data: { status: "DRAFT" } });
          else await tx.submission.delete({ where: { id: submission.id } });
        }
      }
    }
    if (sheet.imageFileId) await tx.storedFile.deleteMany({ where: { id: sheet.imageFileId } });
    await tx.scoreSheet.update({ where: { id: sheet.id }, data: { status: "PRINTED", confirmedAt: null, confirmedById: null, imageFileId: null } });
    return { code: sheet.code, team: sheet.team.name, judge: sheet.judge.name };
  });
  await audit(actor.id, "score_sheets.remove_marks", "ScoreSheet", sheetId, { hackathonId, ...removed });
}
