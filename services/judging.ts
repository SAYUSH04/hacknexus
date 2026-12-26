import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, forbidden, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { locked } from "@/lib/tx";
import { fairScores } from "@/lib/fair-scoring";
import { notify } from "./notifications";

// ── Assignment ────────────────────────────────────────────────────────

async function judgesOf(hackathonId: string) {
  const staff = await prisma.eventStaff.findMany({ where: { hackathonId, role: "JUDGE" }, select: { userId: true } });
  return staff.map((s) => s.userId);
}

export async function setAssignments(actor: CurrentUser, hackathonId: string, submissionId: string, judgeIds: string[]) {
  const submission = await prisma.submission.findFirst({ where: { id: submissionId, hackathonId, status: "SUBMITTED" } });
  if (!submission) throw notFound("Submitted project not found.");
  const valid = new Set(await judgesOf(hackathonId));
  const bad = judgeIds.filter((id) => !valid.has(id));
  if (bad.length) throw badRequest("Only judges assigned to this hackathon can review its projects.");
  const conflicts = await prisma.judgeConflict.findMany({ where: { submissionId, judgeId: { in: judgeIds } }, include: { judge: { select: { name: true } } } });
  if (conflicts.length) throw badRequest(`${conflicts.map((c) => c.judge.name).join(", ")} declared a conflict of interest with this project.`);

  const current = await prisma.judgeAssignment.findMany({ where: { submissionId }, include: { evaluation: true } });
  const toRemove = current.filter((a) => !judgeIds.includes(a.judgeId));
  if (toRemove.some((a) => a.evaluation?.status === "SUBMITTED")) {
    throw badRequest("You can't unassign a judge who has already submitted scores.");
  }
  const toAdd = judgeIds.filter((id) => !current.some((a) => a.judgeId === id));
  await prisma.$transaction([
    prisma.judgeAssignment.deleteMany({ where: { id: { in: toRemove.map((a) => a.id) } } }),
    prisma.judgeAssignment.createMany({ data: toAdd.map((judgeId) => ({ judgeId, submissionId, hackathonId })) }),
  ]);
  if (toAdd.length) {
    await notify(toAdd, { type: "JUDGING", title: `New project to review: ${submission.title}`, link: "/judge" });
  }
  await audit(actor.id, "judging.assign", "Submission", submissionId, { added: toAdd, removed: toRemove.map((a) => a.judgeId) });
}

/**
 * Balanced auto-assignment: gives every submitted project `perProject` judges,
 * always picking the judges with the lightest load first.
 */
export async function autoAssign(actor: CurrentUser, hackathonId: string, perProject: number) {
  const judges = await judgesOf(hackathonId);
  if (judges.length === 0) throw badRequest("Add judges to this hackathon first.");
  const k = Math.min(perProject, judges.length);
  const submissions = await prisma.submission.findMany({
    where: { hackathonId, status: "SUBMITTED" },
    include: { assignments: true, judgeConflicts: { select: { judgeId: true } } },
    orderBy: { submittedAt: "asc" },
  });
  if (submissions.length === 0) throw badRequest("There are no submitted projects yet.");

  const load = new Map(judges.map((j) => [j, 0]));
  for (const s of submissions) for (const a of s.assignments) if (load.has(a.judgeId)) load.set(a.judgeId, load.get(a.judgeId)! + 1);

  const created: { judgeId: string; submissionId: string; hackathonId: string }[] = [];
  for (const s of submissions) {
    const have = new Set(s.assignments.map((a) => a.judgeId));
    const conflicted = new Set(s.judgeConflicts.map((c) => c.judgeId));
    const need = k - [...have].filter((j) => load.has(j)).length;
    if (need <= 0) continue;
    const pick = judges
      .filter((j) => !have.has(j) && !conflicted.has(j))
      .sort((a, b) => load.get(a)! - load.get(b)! || a.localeCompare(b))
      .slice(0, need);
    for (const j of pick) {
      created.push({ judgeId: j, submissionId: s.id, hackathonId });
      load.set(j, load.get(j)! + 1);
    }
  }
  if (created.length) {
    await prisma.judgeAssignment.createMany({ data: created, skipDuplicates: true });
    const per = new Map<string, number>();
    for (const c of created) per.set(c.judgeId, (per.get(c.judgeId) ?? 0) + 1);
    for (const [judgeId, n] of per) {
      await notify(judgeId, { type: "JUDGING", title: `${n} new project${n > 1 ? "s" : ""} to review`, link: "/judge" });
    }
  }
  await audit(actor.id, "judging.auto_assign", "Hackathon", hackathonId, { created: created.length, perProject: k });
  return created.length;
}

// ── Evaluation ────────────────────────────────────────────────────────

export async function getAssignmentForJudge(assignmentId: string, judge: CurrentUser) {
  const a = await prisma.judgeAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      hackathon: { include: { criteria: { orderBy: { order: "asc" } } } },
      submission: {
        include: {
          team: {
            select: {
              id: true,
              name: true,
              members: {
                orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
                select: { role: true, user: { select: { id: true, name: true, organization: true, skills: true, experienceLevel: true, preferredRole: true, githubUrl: true, linkedinUrl: true } } },
              },
            },
          },
          track: true,
          problemStatement: true,
        },
      },
      evaluation: { include: { scores: true } },
    },
  });
  if (!a) throw notFound("Assignment not found.");
  if (a.judgeId !== judge.id) throw forbidden("This project isn't assigned to you.");
  return a;
}

export async function saveEvaluation(
  judge: CurrentUser,
  assignmentId: string,
  input: { scores: Record<string, number>; comments?: string | null; submit: boolean },
) {
  const a = await getAssignmentForJudge(assignmentId, judge);
  if (a.hackathon.resultsPublishedAt) throw badRequest("Results are published; scores are locked.");
  if (a.evaluation?.status === "SUBMITTED") throw badRequest("You've already submitted this evaluation.");

  const criteria = a.hackathon.criteria;
  for (const [cid, value] of Object.entries(input.scores)) {
    const c = criteria.find((x) => x.id === cid);
    if (!c) throw badRequest("Unknown judging criterion.");
    if (value < 0 || value > c.maxScore) throw badRequest(`${c.name} must be between 0 and ${c.maxScore}.`);
  }
  if (input.submit) {
    const missing = criteria.filter((c) => input.scores[c.id] == null);
    if (missing.length) throw badRequest(`Score every criterion before submitting (missing: ${missing.map((m) => m.name).join(", ")}).`);
  }

  await locked(`scorecard:${assignmentId}`, async (tx) => {
    // Checked again now it's our turn: submitted scores are final, even against a second tab saving at the same moment.
    const now = await tx.judgeAssignment.findUnique({
      where: { id: assignmentId },
      select: { evaluation: { select: { status: true } }, hackathon: { select: { resultsPublishedAt: true } } },
    });
    if (!now) throw notFound("Assignment not found.");
    if (now.evaluation?.status === "SUBMITTED") throw badRequest("You've already submitted this evaluation.");
    if (now.hackathon.resultsPublishedAt) throw badRequest("Results are published; scores are locked.");
    const evaluation = await tx.evaluation.upsert({
      where: { assignmentId },
      create: {
        assignmentId,
        submissionId: a.submissionId,
        judgeId: judge.id,
        comments: input.comments ?? null,
        status: input.submit ? "SUBMITTED" : "DRAFT",
        submittedAt: input.submit ? new Date() : null,
      },
      update: {
        comments: input.comments ?? null,
        status: input.submit ? "SUBMITTED" : "DRAFT",
        submittedAt: input.submit ? new Date() : null,
      },
    });
    for (const [criterionId, value] of Object.entries(input.scores)) {
      await tx.score.upsert({
        where: { evaluationId_criterionId: { evaluationId: evaluation.id, criterionId } },
        create: { evaluationId: evaluation.id, criterionId, value },
        update: { value },
      });
    }
  });
}

/**
 * A judge submitted the wrong score: gives the scorecard back to them as a
 * draft, with their marks still filled in. It leaves the ranking until they
 * submit it again. Only organisers can do this, and it is in the audit log.
 */
export async function reopenEvaluation(actor: CurrentUser, hackathonId: string, assignmentId: string) {
  const a = await prisma.judgeAssignment.findFirst({
    where: { id: assignmentId, hackathonId },
    select: { judgeId: true, submissionId: true, submission: { select: { teamId: true, team: { select: { name: true } } } }, hackathon: { select: { slug: true } } },
  });
  if (!a) throw notFound("Scorecard not found.");
  const { teamId, team } = a.submission;
  await locked(`scorecard:${assignmentId}`, async (tx) => {
    const h = await tx.hackathon.findUnique({ where: { id: hackathonId }, select: { resultsPublishedAt: true } });
    if (h?.resultsPublishedAt) throw badRequest("Results are published. Unpublish them first.");
    if (await tx.scoreSheet.count({ where: { teamId, judgeId: a.judgeId, status: "CONFIRMED" } })) throw badRequest("These marks came from a paper sheet. Correct them under Upload filled sheets.");
    const { count } = await tx.evaluation.updateMany({ where: { assignmentId, status: "SUBMITTED" }, data: { status: "DRAFT", submittedAt: null } });
    if (!count) throw badRequest("This scorecard is already open.");
  });
  await audit(actor.id, "judging.reopen", "Submission", a.submissionId, { judgeId: a.judgeId });
  await notify(a.judgeId, {
    type: "JUDGING",
    title: `You can change your scores for ${team.name}`,
    body: "Your marks are still filled in. Correct them, then press Submit evaluation again.",
    link: `/judge/h/${encodeURIComponent(a.hackathon.slug)}/${teamId}`,
    push: true,
  });
}

export async function listJudgeQueue(judgeId: string) {
  return prisma.judgeAssignment.findMany({
    where: { judgeId, hackathon: { status: { not: "DRAFT" } } },
    include: {
      hackathon: { select: { id: true, title: true, slug: true, resultsPublishedAt: true } },
      submission: { select: { id: true, teamId: true, title: true, tagline: true, technologies: true, team: { select: { name: true } }, track: { select: { name: true } } } },
      evaluation: { select: { status: true, submittedAt: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

// ── Scoring & leaderboard ─────────────────────────────────────────────

export type LeaderboardRow = {
  submissionId: string;
  title: string;
  teamId: string;
  teamName: string;
  track: string | null;
  /** 0–100, what the ranking uses: `fair` with fairer scoring on, else `average`. */
  score: number;
  average: number; // plain weighted average across judges
  averageRank: number;
  fair: number; // the average, corrected for strict and generous judges
  fairRank: number;
  evaluations: number;
  assigned: number;
  rank: number;
  tied: boolean;
  /** Why this project is ahead of one with the same score, when a tie was broken. */
  tieBreak: string | null;
  criteria: Record<string, number>; // average raw score per criterion
  /** Average share of each criterion's max (0–1), used for tie-breaks. */
  criteriaShare: Record<string, number>;
  submittedAt: Date | null;
};

/**
 * Weighted score for one evaluation, normalised to 0–100:
 *   Σ (score / maxScore × weight) / Σ weight × 100
 * A project's score is the mean across its submitted evaluations. With the
 * event's fairer scoring on (the default), that mean is then corrected for how
 * strict or generous its judges are (lib/fair-scoring.ts).
 *
 * Equal scores: with the event's automatic tie-break on (the default), the
 * project with the higher average on the heaviest criterion wins, then the
 * next heaviest, and so on; if every criterion is level, the earlier
 * submission wins. With it off, ties share a rank (1, 2, 2, 4).
 */
export async function computeLeaderboard(hackathonId: string): Promise<LeaderboardRow[]> {
  return (await scoreboard(hackathonId)).rows;
}

/** The leaderboard, plus what fairer scoring found out about the judges. */
export async function scoreboard(hackathonId: string) {
  const [criteria, submissions, event] = await Promise.all([
    prisma.judgingCriterion.findMany({ where: { hackathonId }, orderBy: { order: "asc" } }),
    prisma.submission.findMany({
      where: { hackathonId, status: "SUBMITTED" },
      include: {
        team: { select: { id: true, name: true } },
        track: { select: { name: true } },
        assignments: { select: { id: true } },
        evaluations: { where: { status: "SUBMITTED" }, include: { scores: true } },
      },
    }),
    prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { autoTieBreak: true, fairScoring: true } }),
  ]);
  const totalWeight = criteria.reduce((s, c) => s + c.weight, 0) || 1;

  const marks: { teamId: string; judgeId: string; score: number }[] = [];
  const projects = submissions.map((s) => {
    const perEval = s.evaluations.map((e) => {
      let sum = 0;
      for (const c of criteria) {
        const v = e.scores.find((x) => x.criterionId === c.id)?.value ?? 0;
        sum += (v / c.maxScore) * c.weight;
      }
      const mark = (sum / totalWeight) * 100;
      marks.push({ teamId: s.teamId, judgeId: e.judgeId, score: mark });
      return mark;
    });
    const average = perEval.length ? perEval.reduce((a, b) => a + b, 0) / perEval.length : 0;
    const criteriaAvg: Record<string, number> = {};
    const criteriaShare: Record<string, number> = {};
    for (const c of criteria) {
      const vals = s.evaluations.map((e) => e.scores.find((x) => x.criterionId === c.id)?.value ?? 0);
      criteriaAvg[c.name] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      criteriaShare[c.name] = criteriaAvg[c.name] / c.maxScore;
    }
    return {
      submissionId: s.id,
      title: s.title,
      teamId: s.team.id,
      teamName: s.team.name,
      track: s.track?.name ?? null,
      average,
      evaluations: s.evaluations.length,
      assigned: s.assignments.length,
      rank: 0,
      tied: false,
      tieBreak: null as string | null,
      criteria: criteriaAvg,
      criteriaShare,
      submittedAt: s.submittedAt,
    };
  });

  const adjusted = fairScores(marks);
  const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
  const unranked: LeaderboardRow[] = projects.map((p) => {
    const average = round(p.average);
    return { ...p, average, fair: round(p.average + (adjusted.change.get(p.teamId) ?? 0)), score: average, averageRank: 0, fairRank: 0 };
  });

  const autoTieBreak = event?.autoTieBreak ?? true;
  // Heaviest criterion first; equal weights keep the rubric's order.
  const cascade = [...criteria].sort((a, b) => b.weight - a.weight || a.order - b.order);
  const EPS = 1e-9;
  /** Negative when a ranks above b on the tie-break, with the reason. */
  const breakTie = (a: LeaderboardRow, b: LeaderboardRow): { cmp: number; reason: string | null } => {
    if (!autoTieBreak || !a.evaluations || !b.evaluations) return { cmp: 0, reason: null };
    for (const c of cascade) {
      const d = (b.criteriaShare[c.name] ?? 0) - (a.criteriaShare[c.name] ?? 0);
      if (Math.abs(d) > EPS) return { cmp: d, reason: `a higher ${c.name} average` };
    }
    const ta = a.submittedAt?.getTime() ?? Infinity;
    const tb = b.submittedAt?.getTime() ?? Infinity;
    if (ta !== tb) return { cmp: ta - tb, reason: "an earlier submission" };
    return { cmp: 0, reason: null };
  };

  const ranked = (rows: LeaderboardRow[]) => {
    rows.sort((a, b) => b.score - a.score || breakTie(a, b).cmp || b.evaluations - a.evaluations || a.title.localeCompare(b.title));
    rows.forEach((r, i) => {
      const prev = rows[i - 1];
      if (prev && prev.score === r.score && r.evaluations && prev.evaluations) {
        const t = breakTie(prev, r);
        if (t.cmp !== 0) {
          r.rank = i + 1;
          // Explain on the winner of the tie.
          prev.tieBreak ??= `Tie with ${r.title} broken by ${t.reason}`;
          return;
        }
      }
      r.rank = prev && prev.score === r.score ? prev.rank : i + 1;
    });
    const counts = new Map<number, number>();
    rows.forEach((r) => counts.set(r.rank, (counts.get(r.rank) ?? 0) + 1));
    rows.forEach((r) => (r.tied = (counts.get(r.rank) ?? 0) > 1));
    return rows;
  };

  const on = event?.fairScoring ?? true;
  const byAverage = ranked(unranked.map((r) => ({ ...r })));
  const byFair = ranked(unranked.map((r) => ({ ...r, score: r.fair })));
  const rankIn = (list: LeaderboardRow[]) => new Map(list.map((r) => [r.submissionId, r.rank]));
  const [averageRanks, fairRanks] = [rankIn(byAverage), rankIn(byFair)];
  const rows = (on ? byFair : byAverage).map((r) => ({ ...r, averageRank: averageRanks.get(r.submissionId)!, fairRank: fairRanks.get(r.submissionId)! }));
  return { rows, fair: { on, lean: adjusted.lean, linked: adjusted.linked } };
}

/** Turns fairer scoring on or off. Not once results are out: they'd no longer say how they were made. */
export async function setFairScoring(actor: CurrentUser, hackathonId: string, on: boolean) {
  const { count } = await prisma.hackathon.updateMany({ where: { id: hackathonId, resultsPublishedAt: null }, data: { fairScoring: on } });
  if (!count) throw badRequest("Results are published. Unpublish them first.");
  await audit(actor.id, "judging.fair_scoring", "Hackathon", hackathonId, { on });
}

export async function judgingProgress(hackathonId: string) {
  const [assigned, submitted, judges] = await Promise.all([
    prisma.judgeAssignment.count({ where: { hackathonId } }),
    prisma.evaluation.count({ where: { status: "SUBMITTED", assignment: { hackathonId } } }),
    prisma.eventStaff.findMany({
      where: { hackathonId, role: "JUDGE" },
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);
  const perJudge = await Promise.all(
    judges.map(async (j) => {
      const [total, done] = await Promise.all([
        prisma.judgeAssignment.count({ where: { hackathonId, judgeId: j.userId } }),
        prisma.evaluation.count({ where: { judgeId: j.userId, status: "SUBMITTED", assignment: { hackathonId } } }),
      ]);
      return { id: j.userId, name: j.user.name, total, done };
    }),
  );
  return { assigned, submitted, perJudge };
}

/** Freezes the current leaderboard into ResultEntry rows and announces winners. */
export async function publishResults(
  actor: CurrentUser,
  hackathonId: string,
  opts: { finalistCount: number; awards: { submissionId: string; award: string }[] },
) {
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId } });
  if (!h) throw notFound("Hackathon not found.");
  const board = await computeLeaderboard(hackathonId);
  if (board.length === 0) throw badRequest("There are no submitted projects to rank.");
  if (board.every((r) => r.evaluations === 0)) throw badRequest("No evaluations have been submitted yet.");

  const awardBy = new Map(opts.awards.map((a) => [a.submissionId, a.award]));
  await prisma.$transaction(async (tx) => {
    await tx.resultEntry.deleteMany({ where: { hackathonId } });
    await tx.resultEntry.createMany({
      data: board.map((r) => ({
        hackathonId,
        submissionId: r.submissionId,
        rank: r.rank,
        score: r.score,
        award: awardBy.get(r.submissionId) ?? null,
        isFinalist: r.rank <= opts.finalistCount || awardBy.has(r.submissionId),
      })),
    });
    await tx.hackathon.update({ where: { id: hackathonId }, data: { resultsPublishedAt: new Date() } });
  });

  const participants = await prisma.teamMember.findMany({ where: { hackathonId }, select: { userId: true } });
  await notify(participants.map((p) => p.userId), {
    type: "RESULT",
    title: `Results are out for ${h.title}`,
    email: true,
    push: true,
    body: "See the final leaderboard and winners.",
    link: `/hackathons/${h.slug}/results`,
  });
  await prisma.announcement.create({
    data: {
      hackathonId,
      authorId: actor.id,
      title: "🏆 Results published",
      body: `Final results for ${h.title} are live. Congratulations to every team!`,
      audience: "EVERYONE",
      pinned: true,
    },
  });
  await audit(actor.id, "results.publish", "Hackathon", hackathonId, { awards: opts.awards, finalistCount: opts.finalistCount });
}

export async function unpublishResults(actor: CurrentUser, hackathonId: string) {
  await prisma.$transaction([
    prisma.resultEntry.deleteMany({ where: { hackathonId } }),
    prisma.hackathon.update({ where: { id: hackathonId }, data: { resultsPublishedAt: null } }),
  ]);
  await audit(actor.id, "results.unpublish", "Hackathon", hackathonId);
}

export async function getPublishedResults(hackathonId: string) {
  return prisma.resultEntry.findMany({
    where: { hackathonId },
    orderBy: [{ rank: "asc" }, { id: "asc" }], // ties always in the same order
    include: {
      submission: {
        select: { id: true, title: true, tagline: true, githubUrl: true, liveUrl: true, videoUrl: true, technologies: true, submittedAt: true, team: { select: { name: true } }, track: { select: { name: true } } },
      },
    },
  });
}

/**
 * Results as the public may see them. With winners only, other teams and all
 * scores are left out. A team judged on paper that never pressed Submit is
 * listed by its name: its draft and links were never meant to be public.
 */
export async function getPublicResults(h: { id: string; resultsWinnersOnly: boolean }) {
  const results = (await getPublishedResults(h.id)).map((r) =>
    r.submission.submittedAt ? r : { ...r, submission: { ...r.submission, title: r.submission.team.name, tagline: null, githubUrl: null, liveUrl: null, videoUrl: null } },
  );
  if (!h.resultsWinnersOnly) return results;
  return results.filter((r) => r.award || r.isFinalist).map((r) => ({ ...r, rank: null, score: null }));
}

/** Judges' comments for one team, without names. Null until results are out, or when the event keeps them private. */
export async function getTeamFeedback(teamId: string) {
  const s = await prisma.submission.findUnique({
    where: { teamId },
    select: {
      hackathon: { select: { shareFeedback: true, resultsPublishedAt: true } },
      // Ordered by a random id, so the order says nothing about who wrote what.
      evaluations: { where: { status: "SUBMITTED", comments: { not: null } }, orderBy: { id: "desc" }, select: { comments: true } },
    },
  });
  if (!s?.hackathon.shareFeedback || !s.hackathon.resultsPublishedAt) return null;
  return s.evaluations.map((e) => e.comments!.trim()).filter(Boolean);
}

// ── Score spread (judge calibration) ──────────────────────────────────

export type SpreadRow = {
  submissionId: string;
  title: string;
  teamName: string;
  /** paper: the marks were read from a score sheet, so they are corrected there. */
  scores: { assignmentId: string; judgeId: string; judgeName: string; score: number; paper: boolean }[];
  min: number;
  max: number;
  spread: number;
  stdev: number;
};

/**
 * How much judges disagree. For each project: every judge's weighted score
 * (0–100), the range and standard deviation. Per judge: their average against
 * the event average, so a very harsh or generous judge stands out.
 */
export async function scoreSpread(hackathonId: string) {
  const [criteria, sheets, evaluations] = await Promise.all([
    prisma.judgingCriterion.findMany({ where: { hackathonId } }),
    prisma.scoreSheet.findMany({ where: { batch: { hackathonId }, status: "CONFIRMED" }, select: { teamId: true, judgeId: true } }),
    prisma.evaluation.findMany({
      where: { status: "SUBMITTED", assignment: { hackathonId } },
      include: { scores: true, judge: { select: { id: true, name: true } }, submission: { select: { id: true, title: true, teamId: true, team: { select: { name: true } } } } },
    }),
  ]);
  const onPaper = new Set(sheets.map((s) => `${s.teamId}:${s.judgeId}`));
  const totalWeight = criteria.reduce((s, c) => s + c.weight, 0) || 1;
  const weighted = (scores: { criterionId: string; value: number }[]) =>
    (criteria.reduce((sum, c) => sum + ((scores.find((x) => x.criterionId === c.id)?.value ?? 0) / c.maxScore) * c.weight, 0) / totalWeight) * 100;
  const round = (n: number) => Math.round(n * 10) / 10;

  const bySub = new Map<string, SpreadRow>();
  const byJudge = new Map<string, { judgeId: string; name: string; total: number; n: number }>();
  for (const e of evaluations) {
    const score = weighted(e.scores);
    const row = bySub.get(e.submissionId) ?? { submissionId: e.submissionId, title: e.submission.title, teamName: e.submission.team.name, scores: [], min: 0, max: 0, spread: 0, stdev: 0 };
    row.scores.push({ assignmentId: e.assignmentId, judgeId: e.judge.id, judgeName: e.judge.name, score: round(score), paper: onPaper.has(`${e.submission.teamId}:${e.judge.id}`) });
    bySub.set(e.submissionId, row);
    const j = byJudge.get(e.judge.id) ?? { judgeId: e.judge.id, name: e.judge.name, total: 0, n: 0 };
    j.total += score;
    j.n++;
    byJudge.set(e.judge.id, j);
  }
  const rows = [...bySub.values()].map((r) => {
    const v = r.scores.map((s) => s.score);
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    r.min = Math.min(...v);
    r.max = Math.max(...v);
    r.spread = round(r.max - r.min);
    r.stdev = round(Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length));
    r.scores.sort((a, b) => b.score - a.score);
    return r;
  });
  rows.sort((a, b) => b.spread - a.spread || a.title.localeCompare(b.title));
  const overall = evaluations.length ? [...byJudge.values()].reduce((s, j) => s + j.total, 0) / evaluations.length : 0;
  const judges = [...byJudge.values()]
    .map((j) => ({ judgeId: j.judgeId, name: j.name, evaluations: j.n, average: round(j.total / j.n), vsEvent: round(j.total / j.n - overall) }))
    .sort((a, b) => a.average - b.average);
  return { rows, judges, overall: round(overall) };
}
