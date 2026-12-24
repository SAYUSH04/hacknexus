import { BOX, MARKER, MARKERS, PAGE, QR_BOX, TICK, type SheetLayout, type SheetLine } from "./layout";

/**
 * Reads tick marks off a scanned or photographed score sheet. Plain image
 * arithmetic: no AI service, no key, and the picture never leaves the browser
 * for it. Anything that isn't clearly one mark per line is reported as unsure
 * instead of guessed, and an admin confirms every sheet before it counts.
 */
export type Gray = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };
type Pt = { x: number; y: number };
/** Maps page points to image pixels (3×3, row-major, last entry 1). */
export type Mapping = number[];

export type RowIssue = "blank" | "several" | "faint" | "over";
export type RowReading = { value: number | null; issue: RowIssue | null; /** Boxes that look marked. */ marked: Pt[] };
export type SheetReading = { mapping: Mapping; rows: RowReading[] };

/** Share of a box's inside covered in ink. A thin tick is about 0.1, a filled box 0.6 or more. */
const MARKED = 0.045;
const FAINT = 0.02;

export function toGray(rgba: Uint8ClampedArray, width: number, height: number): Gray {
  const data = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < data.length; i++, j += 4) data[i] = (rgba[j]! * 77 + rgba[j + 1]! * 150 + rgba[j + 2]! * 29) >> 8;
  return { data, width, height };
}

export function project(m: Mapping, x: number, y: number): Pt {
  const w = m[6]! * x + m[7]! * y + m[8]!;
  return { x: (m[0]! * x + m[1]! * y + m[2]!) / w, y: (m[3]! * x + m[4]! * y + m[5]!) / w };
}

function sample(g: Gray, p: Pt): number {
  const x = Math.max(0, Math.min(g.width - 1.001, p.x));
  const y = Math.max(0, Math.min(g.height - 1.001, p.y));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const i = y0 * g.width + x0;
  const d = g.data;
  return (d[i]! * (1 - fx) + d[i + 1]! * fx) * (1 - fy) + (d[i + g.width]! * (1 - fx) + d[i + g.width + 1]! * fx) * fy;
}

/** Solves A·x = b by elimination; null when the points don't pin down an answer. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (Math.abs(M[p]![c]!) < 1e-12) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((r, i) => r[n]! / r[i]!);
}

/** Least-squares fit page → image. Affine for a first guess, perspective once markers are known. */
function fit(pairs: { page: Pt; img: Pt }[], perspective: boolean): Mapping | null {
  const n = perspective ? 8 : 6;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  // Page coordinates scaled to about 1 so the equations stay well behaved.
  const S = 1 / PAGE.height;
  for (const { page, img } of pairs) {
    const x = page.x * S, y = page.y * S;
    const eqs: [number[], number][] = perspective
      ? [[[x, y, 1, 0, 0, 0, -img.x * x, -img.x * y], img.x], [[0, 0, 0, x, y, 1, -img.y * x, -img.y * y], img.y]]
      : [[[x, y, 1, 0, 0, 0], img.x], [[0, 0, 0, x, y, 1], img.y]];
    for (const [row, rhs] of eqs) {
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) A[i]![j]! += row[i]! * row[j]!;
        b[i]! += row[i]! * rhs;
      }
    }
  }
  const s = solve(A, b);
  if (!s) return null;
  return [s[0]! * S, s[1]! * S, s[2]!, s[3]! * S, s[4]! * S, s[5]!, (s[6] ?? 0) * S, (s[7] ?? 0) * S, 1];
}

/** Finds a solid dark rectangle of a known size near where it should be, and returns its true page position. */
function findSolid(g: Gray, m: Mapping, at: Pt, size: { w: number; h: number }, reach: number, step: number, tolerance: number): Pt | null {
  const n = Math.round((reach * 2) / step) + 1;
  const px = new Float32Array(n * n);
  const outside = new Uint8Array(n * n);
  let lo = 255, hi = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const p = project(m, at.x - reach + c * step, at.y - reach + r * step);
      const i = r * n + c;
      if (p.x < 0 || p.y < 0 || p.x > g.width - 1 || p.y > g.height - 1) { outside[i] = 1; px[i] = 255; continue; }
      const v = sample(g, p);
      px[i] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  if (hi - lo < 40) return null;
  const cut = lo + (hi - lo) * 0.45;
  const seen = new Uint8Array(n * n);
  let best: { p: Pt; d: number } | null = null;
  const stack: number[] = [];
  for (let s = 0; s < n * n; s++) {
    if (seen[s] || outside[s] || px[s]! > cut) continue;
    let count = 0, sx = 0, sy = 0, x0 = n, x1 = 0, y0 = n, y1 = 0;
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      const c = i % n, r = (i - c) / n;
      count++; sx += c; sy += r;
      if (c < x0) x0 = c;
      if (c > x1) x1 = c;
      if (r < y0) y0 = r;
      if (r > y1) y1 = r;
      for (const j of [c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1, r > 0 ? i - n : -1, r < n - 1 ? i + n : -1]) {
        if (j >= 0 && !seen[j] && !outside[j] && px[j]! <= cut) { seen[j] = 1; stack.push(j); }
      }
    }
    if (x0 === 0 || y0 === 0 || x1 === n - 1 || y1 === n - 1) continue; // cut off, or the table behind the paper
    const w = (x1 - x0 + 1) * step, h = (y1 - y0 + 1) * step;
    if (w < size.w / tolerance || w > size.w * tolerance || h < size.h / tolerance || h > size.h * tolerance) continue;
    if ((count * step * step) / (w * h) < 0.7) continue;
    const p = { x: at.x - reach + (sx / count) * step, y: at.y - reach + (sy / count) * step };
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (!best || d < best.d) best = { p, d };
  }
  return best?.p ?? null;
}

/** Works out how the page sits in the picture, starting from its QR code and then its four corner squares. */
export function locatePage(g: Gray, qr: { tl: Pt; tr: Pt; br: Pt; bl: Pt }): Mapping | null {
  // Strongly tilted photos put the far corners further from the first guess, so look wider the second time.
  return locateWithin(g, qr, 1, 1.7) ?? locateWithin(g, qr, 1.8, 2.1);
}

function locateWithin(g: Gray, qr: { tl: Pt; tr: Pt; br: Pt; bl: Pt }, wider: number, tolerance: number): Mapping | null {
  const { x, y, size: s } = QR_BOX;
  const qrPairs = [
    { page: { x, y }, img: qr.tl }, { page: { x: x + s, y }, img: qr.tr },
    { page: { x: x + s, y: y + s }, img: qr.br }, { page: { x, y: y + s }, img: qr.bl },
  ];
  const corners: { page: Pt; img: Pt }[] = [];
  let m = fit(qrPairs, false);
  // Nearest corner first, so each one found makes the next guess better.
  for (const [key, reach] of [["tr", 30], ["tl", 90], ["br", 120], ["bl", 70]] as const) {
    if (!m) return null;
    const at = MARKERS[key];
    const found = findSolid(g, m, at, { w: MARKER, h: MARKER }, key === "tr" ? reach : reach * wider, 1, tolerance);
    if (!found) return null;
    corners.push({ page: at, img: project(m, found.x, found.y) });
    // With three far corners known the QR adds only noise to the affine part, but still hints at perspective.
    m = corners.length === 4 ? fit(corners, true) : fit([...qrPairs, ...corners], corners.length === 3);
  }
  if (!m) return null;
  // Second look with the good mapping: marker centres measured without distortion.
  const refined: { page: Pt; img: Pt }[] = [];
  for (const first of corners) {
    const found = findSolid(g, m, first.page, { w: MARKER, h: MARKER }, 14, 0.5, 1.3);
    // A square clipped by the edge of a scan keeps its first position; the side bars correct the rest.
    refined.push(found ? { page: first.page, img: project(m, found.x, found.y) } : first);
  }
  return fit(refined, true);
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

/** How much ink is inside each box of a line, after lining up on the bars at its two ends. */
function measureLine(g: Gray, m: Mapping, line: SheetLine): { ink: number[]; shift: (x: number) => Pt } | null {
  const l = findSolid(g, m, { x: TICK.left, y: line.y }, { w: TICK.width, h: TICK.height }, 10, 0.5, 1.6);
  const r = findSolid(g, m, { x: TICK.right, y: line.y }, { w: TICK.width, h: TICK.height }, 10, 0.5, 1.6);
  if (!l || !r) return null;
  const shift = (x: number): Pt => {
    const t = (x - TICK.left) / (TICK.right - TICK.left);
    return { x: (l.x - TICK.left) * (1 - t) + (r.x - TICK.right) * t, y: (l.y - line.y) * (1 - t) + (r.y - line.y) * t };
  };
  const darkest = Math.min(sample(g, project(m, l.x, l.y)), sample(g, project(m, r.x, r.y)));
  const half = BOX / 2 - 2.6; // stay clear of the printed outline
  const ink = line.boxes.map((b) => {
    const d = shift(b.x);
    const cx = b.x + d.x, cy = b.y + d.y;
    // Paper brightness right next to this box, so shadows don't count as ink.
    const paper: number[] = [];
    for (let k = -5; k <= 5; k++) {
      paper.push(sample(g, project(m, cx + k, cy + BOX / 2 + 2.6)), sample(g, project(m, cx - BOX / 2 - 3, cy + k)), sample(g, project(m, cx + BOX / 2 + 3, cy + k)));
    }
    paper.sort((p, q) => p - q);
    const white = paper[Math.floor(paper.length * 0.7)]!;
    const range = Math.max(40, white - darkest);
    let sum = 0, n = 0;
    for (let yy = -half; yy <= half; yy += 0.5) {
      for (let xx = -half; xx <= half; xx += 0.5) {
        const dark = (white - sample(g, project(m, cx + xx, cy + yy))) / range;
        sum += dark < 0.07 ? 0 : Math.min(1, dark); // ignore paper texture
        n++;
      }
    }
    return sum / n;
  });
  const base = Math.min(median(ink), 0.05);
  return { ink: ink.map((v) => Math.max(0, v - base)), shift };
}

export function readMarks(g: Gray, m: Mapping, layout: SheetLayout, criteria: { maxScore: number }[]): SheetReading | null {
  const rows: RowReading[] = [];
  for (const [i, row] of layout.rows.entries()) {
    const max = criteria[i]!.maxScore;
    const lines = row.lines.map((line) => ({ line, m: measureLine(g, m, line) }));
    if (lines.some((l) => !l.m)) return null;
    // A 0–20 scale is one question over two lines; tens and units are two questions.
    const groups = row.lines[0]!.kind === "value" ? [lines] : lines.map((l) => [l]);
    const marked: Pt[] = [];
    let issue: RowIssue | null = null;
    const picks: number[] = [];
    for (const group of groups) {
      const boxes = group.flatMap(({ line, m: got }) => line.boxes.map((b, k) => ({ value: b.value, ink: got!.ink[k]!, at: { x: b.x + got!.shift(b.x).x, y: b.y + got!.shift(b.x).y } })));
      const on = boxes.filter((b) => b.ink >= MARKED);
      marked.push(...on.map((b) => b.at));
      if (on.length > 1) issue ??= "several";
      else if (on.length === 0) issue ??= boxes.some((b) => b.ink >= FAINT) ? "faint" : "blank";
      // The tail of a tick may brush the next box; a second mark of similar strength is a real doubt.
      else if (boxes.some((b) => b !== on[0] && b.ink >= Math.max(FAINT, on[0]!.ink * 0.35))) issue ??= "several";
      if (on.length === 1) picks.push(on[0]!.value);
    }
    let value = issue ? null : picks.reduce((a, b) => a + b, 0);
    if (value !== null && value > max) { value = null; issue = "over"; }
    rows.push({ value, issue, marked });
  }
  return { mapping: m, rows };
}

/** The page flattened to a straight-on grey picture, `scale` pixels per point. */
export function flatten(g: Gray, m: Mapping, scale: number): Gray {
  const width = Math.round(PAGE.width * scale), height = Math.round(PAGE.height * scale);
  const data = new Uint8Array(width * height);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) data[i] = sample(g, project(m, x / scale, y / scale));
  return { data, width, height };
}
