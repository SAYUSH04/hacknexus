/**
 * Where everything sits on a printed score sheet, in PDF points from the
 * page's top-left corner. The PDF maker draws from this and the reader looks
 * for marks at the same places, so the two can never disagree. Sheets that are
 * already printed are read back with it too: if positions have to change, add a
 * new layout version instead of editing this one.
 */
export type SheetCriterion = { name: string; description?: string | null; weight: number; maxScore: number };

export type SheetBox = { x: number; y: number; label: string; value: number };
/** One horizontal line of tick boxes. Big scales use two: tens and units. */
export type SheetLine = { y: number; kind: "value" | "tens" | "units"; boxes: SheetBox[] };
export type SheetRow = { top: number; height: number; lines: SheetLine[] };
export type SheetLayout = { rows: SheetRow[]; tableTop: number; tableBottom: number };

export const PAGE = { width: 595, height: 842 };
export const MARKER = 16;
/** Solid squares in the corners: they undo tilt, rotation and perspective in photos. */
export const MARKERS = { tl: { x: 30, y: 30 }, tr: { x: 565, y: 30 }, bl: { x: 30, y: 812 }, br: { x: 565, y: 812 } };
export const QR_BOX = { x: 466, y: 50, size: 78 };
export const BOX = 13;
/** Small bars at both ends of every line of boxes: they correct for curled paper. */
export const TICK = { width: 9, height: 6, left: 30, right: 565 };
export const COL = { name: 48, boxes: 204, pitch: 26, written: 496, right: 547 };

const TABLE_TOP = 238;
const TABLE_MAX_BOTTOM = 668;
const LINE_GAP = 28;

export const QR_PREFIX = "HNX1:";
export const isSheetCode = (s: string) => /^[2-9A-HJKMNP-Z]{8}$/.test(s);

const isDouble = (max: number) => max > 10;

/** Room each criterion needs. Null when they can't all fit on one page. */
function rowHeights(criteria: { maxScore: number }[]) {
  const singles = criteria.filter((c) => !isDouble(c.maxScore)).length;
  const doubles = criteria.length - singles;
  const room = TABLE_MAX_BOTTOM - TABLE_TOP;
  for (let h = 44; h >= 29; h--) {
    if (singles * h + doubles * (h + LINE_GAP) <= room) return { single: h, double: h + LINE_GAP };
  }
  return null;
}

export const fitsOnSheet = (criteria: { maxScore: number }[]) => criteria.length > 0 && rowHeights(criteria) !== null;

export function layoutSheet(criteria: { maxScore: number }[]): SheetLayout {
  const heights = rowHeights(criteria);
  if (!heights || !criteria.length) throw new Error("These categories don't fit on one page.");
  const line = (y: number, kind: SheetLine["kind"], from: number, to: number, step = 1): SheetLine => ({
    y,
    kind,
    boxes: Array.from({ length: to - from + 1 }, (_, i) => ({ x: COL.boxes + i * COL.pitch, y, label: String((from + i) * step), value: (from + i) * step })),
  });
  let top = TABLE_TOP;
  const rows = criteria.map(({ maxScore }) => {
    const height = isDouble(maxScore) ? heights.double : heights.single;
    // Labels sit above the boxes, so the boxes ride slightly low in the row.
    const first = top + (height - (isDouble(maxScore) ? LINE_GAP : 0)) / 2 + 4;
    const lines = !isDouble(maxScore)
      ? [line(first, "value", 0, maxScore)]
      : maxScore <= 20
        ? [line(first, "value", 0, 10), line(first + LINE_GAP, "value", 11, maxScore)]
        : [line(first, "tens", 0, Math.floor(maxScore / 10), 10), line(first + LINE_GAP, "units", 0, 9)];
    const row = { top, height, lines };
    top += height;
    return row;
  });
  return { rows, tableTop: TABLE_TOP, tableBottom: top };
}
