/**
 * Fairer scoring: takes out how strict or generous each judge is.
 *
 * Every mark (0 to 100) is read as "how good the team is" plus "how the judge
 * leans". A judge's lean is only measured on teams that other judges marked
 * too, so a judge who happened to get the best teams isn't mistaken for a
 * generous one. This is the usual two-way least-squares fit, with each lean
 * pulled a little towards zero (PULL) so a judge with one or two marks can't
 * swing the ranking.
 *
 * What follows from that:
 *  - When the same judges marked every team, nothing changes.
 *  - A judge who gives every team the same mark is handled like any other.
 *  - Teams whose judges share no team with the other judges can't be compared
 *    fairly by any formula. They keep their average, and `linked` is false.
 */
export type Mark = { teamId: string; judgeId: string; score: number };

/** Acts like one extra marking of each judge that shows no lean at all. */
const PULL = 1;

export type FairScores = {
  /** Points to add to each team's plain average. Zero when there is nothing to correct. */
  change: Map<string, number>;
  /** Points each judge gives above (+) or below (-) the others, for the same teams. */
  lean: Map<string, number>;
  /** False when the judges form separate groups with no team in common. */
  linked: boolean;
};

export function fairScores(marks: Mark[]): FairScores {
  const teams = groupBy(marks, (m) => m.teamId);
  const judges = [...new Set(marks.map((m) => m.judgeId))].sort();
  const at = new Map(judges.map((id, i) => [id, i]));

  // With each team's level worked out from its own marks, one equation per judge is left.
  const a = judges.map(() => judges.map(() => 0));
  const b = judges.map(() => 0);
  for (const list of teams.values()) {
    const average = mean(list.map((m) => m.score));
    for (const m of list) {
      const j = at.get(m.judgeId)!;
      a[j][j] += 1;
      b[j] += m.score - average;
      for (const other of list) a[j][at.get(other.judgeId)!] -= 1 / list.length;
    }
  }
  judges.forEach((_, j) => (a[j][j] += PULL));
  const leans = solve(a, b);

  const change = new Map<string, number>();
  for (const [teamId, list] of teams) {
    const c = -mean(list.map((m) => leans[at.get(m.judgeId)!]));
    change.set(teamId, Math.abs(c) < 1e-6 ? 0 : c); // rounding dust must not break or make a tie
  }
  return { change, lean: new Map(judges.map((id, i) => [id, leans[i]])), linked: isLinked([...teams.values()]) };
}

/** Teams with fewer marks than the team with the most, such as "Alpha (2 of 3)". */
export function teamsMissingScores(rows: { teamName: string; evaluations: number }[]) {
  const most = Math.max(0, ...rows.map((r) => r.evaluations));
  return rows.filter((r) => r.evaluations < most).map((r) => `${r.teamName} (${r.evaluations} of ${most})`);
}

const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;

function groupBy<T>(items: T[], key: (item: T) => string) {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return out;
}

/** Gaussian elimination. PULL keeps the matrix positive definite, so no pivot is ever zero. */
function solve(a: number[][], b: number[]) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    for (let r = i + 1; r < n; r++) {
      const f = a[r][i] / a[i][i];
      for (let c = i; c < n; c++) a[r][c] -= f * a[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = b.map(() => 0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let c = i + 1; c < n; c++) sum -= a[i][c] * x[c];
    x[i] = sum / a[i][i];
  }
  return x;
}

/** Whether every judge can be reached from every other through teams they both marked. */
function isLinked(teams: Mark[][]) {
  let groups: Set<string>[] = [];
  for (const list of teams) {
    const joined = new Set(list.map((m) => m.judgeId));
    groups = groups.filter((g) => {
      if (![...g].some((id) => joined.has(id))) return true;
      g.forEach((id) => joined.add(id));
      return false;
    });
    groups.push(joined);
  }
  return groups.length <= 1;
}
