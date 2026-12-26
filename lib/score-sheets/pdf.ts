import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import { BOX, COL, layoutSheet, MARKER, MARKERS, PAGE, QR_BOX, QR_PREFIX, TICK, type SheetCriterion } from "./layout";

export type PrintSheet = { code: string; judge: string; team: string; leader: string | null };
type SheetSet = { title: string; slug: string; dateText: string; criteria: SheetCriterion[]; sheets: PrintSheet[] };

const ink = rgb(0.08, 0.09, 0.14);
const muted = rgb(0.38, 0.4, 0.47);
const rule = rgb(0.72, 0.73, 0.79);
const tint = rgb(0.945, 0.945, 0.965);
const boxLine = rgb(0.45, 0.46, 0.53);
const black = rgb(0, 0, 0);

/** The built-in PDF fonts only know Latin letters; drop what they can't draw instead of failing the whole print. */
export function printable(font: PDFFont, text: string) {
  const known = new Set(font.getCharacterSet());
  return [...text.normalize("NFC")]
    .flatMap((ch) => (known.has(ch.codePointAt(0)!) ? [ch] : [...ch.normalize("NFKD")].filter((c) => known.has(c.codePointAt(0)!))))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

class Pen {
  constructor(private page: PDFPage) {}
  text(t: string, x: number, y: number, font: PDFFont, size: number, color = ink) {
    if (t) this.page.drawText(t, { x, y: PAGE.height - y, size, font, color });
  }
  center(t: string, x: number, y: number, font: PDFFont, size: number, color = ink) {
    this.text(t, x - font.widthOfTextAtSize(t, size) / 2, y, font, size, color);
  }
  /** Shrinks, then trims with an ellipsis, so nothing ever runs into the next column. */
  fit(t: string, x: number, y: number, font: PDFFont, size: number, width: number, min: number, color = ink) {
    let s = size;
    while (s > min && font.widthOfTextAtSize(t, s) > width) s -= 0.5;
    let out = t;
    while (out.length > 1 && font.widthOfTextAtSize(out, s) > width) out = `${out.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
    this.text(out, x, y, font, s, color);
  }
  rect(x: number, y: number, w: number, h: number, o: { fill?: ReturnType<typeof rgb>; line?: ReturnType<typeof rgb>; width?: number }) {
    this.page.drawRectangle({ x, y: PAGE.height - y - h, width: w, height: h, color: o.fill, borderColor: o.line, borderWidth: o.line ? (o.width ?? 0.75) : 0 });
  }
  line(x1: number, y1: number, x2: number, y2: number, color = rule, thickness = 0.75) {
    this.page.drawLine({ start: { x: x1, y: PAGE.height - y1 }, end: { x: x2, y: PAGE.height - y2 }, color, thickness });
  }
}

/** One A4 page per judge and team, ready to print. */
export async function renderSheetsPdf(set: SheetSet) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Judging score sheets: ${set.title}`);
  pdf.setAuthor("HackNexus");
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.CourierBold);
  const t = (s: string | null | undefined, font = sans) => printable(font, s ?? "");
  const layout = layoutSheet(set.criteria);
  const total = set.criteria.reduce((s, c) => s + c.maxScore, 0);

  for (const sheet of set.sheets) {
    const page = pdf.addPage([PAGE.width, PAGE.height]);
    const pen = new Pen(page);

    for (const m of Object.values(MARKERS)) pen.rect(m.x - MARKER / 2, m.y - MARKER / 2, MARKER, MARKER, { fill: black });

    // Header
    pen.text("JUDGING SCORE SHEET", COL.name, 66, bold, 9.5, muted);
    pen.fit(t(set.title, bold) || "Hackathon", COL.name, 92, bold, 23, 395, 13);
    pen.fit(`Hackathon ID: ${set.slug}`, COL.name, 110, sans, 10, 395, 7, muted);

    const qr = QRCode.create(`${QR_PREFIX}${sheet.code}`, { errorCorrectionLevel: "Q" });
    const cell = QR_BOX.size / qr.modules.size;
    for (let r = 0; r < qr.modules.size; r++) {
      for (let c = 0; c < qr.modules.size; c++) {
        if (!qr.modules.get(r, c)) continue;
        let run = 1;
        while (c + run < qr.modules.size && qr.modules.get(r, c + run)) run++;
        pen.rect(QR_BOX.x + c * cell, QR_BOX.y + r * cell, run * cell + 0.05, cell + 0.05, { fill: black });
        c += run;
      }
    }
    pen.center(`${sheet.code.slice(0, 4)} ${sheet.code.slice(4)}`, QR_BOX.x + QR_BOX.size / 2, 141, mono, 10);

    // Who and what
    const cells = [
      { label: "TEAM NAME", value: t(sheet.team, bold), x: COL.name, y: 150, w: 249 },
      { label: "DATE", value: t(set.dateText, bold), x: COL.name + 249, y: 150, w: 250 },
      { label: "TEAM LEADER", value: t(sheet.leader, bold), x: COL.name, y: 182, w: 249 },
      { label: "JUDGE", value: t(sheet.judge, bold), x: COL.name + 249, y: 182, w: 250 },
    ];
    for (const c of cells) {
      pen.rect(c.x, c.y, c.w, 32, { line: rule });
      pen.text(c.label, c.x + 8, c.y + 11, sans, 6.5, muted);
      pen.fit(c.value, c.x + 8, c.y + 25, bold, 12, c.w - 16, 7.5);
    }
    pen.text("Fill in or tick one box in every row. Changed your mind? Erase it, or write the right mark in the last column.", COL.name, 230, sans, 8, muted);

    // Categories
    layout.rows.forEach((row, i) => {
      const c = set.criteria[i]!;
      if (i % 2 === 0) pen.rect(COL.name, row.top, COL.right - COL.name, row.height, { fill: tint });
      const middle = row.top + row.height / 2;
      const about = t(c.description);
      pen.fit(t(c.name, bold) || `Category ${i + 1}`, COL.name + 6, middle + (about ? 0 : 4), bold, 10.5, 138, 7);
      if (about) pen.fit(about, COL.name + 6, middle + 10, sans, 7, 138, 6, muted);
      for (const line of row.lines) {
        for (const side of [TICK.left, TICK.right]) pen.rect(side - TICK.width / 2, line.y - TICK.height / 2, TICK.width, TICK.height, { fill: black });
        for (const b of line.boxes) {
          pen.rect(b.x - BOX / 2, b.y - BOX / 2, BOX, BOX, { fill: rgb(1, 1, 1), line: boxLine, width: 0.8 });
          pen.center(b.label, b.x, b.y - BOX / 2 - 2.5, sans, 7, ink);
        }
        if (line.kind !== "value") pen.text(line.kind === "tens" ? "tens" : "units", COL.boxes - 11 - sans.widthOfTextAtSize(line.kind, 6), line.y + 2, sans, 6, muted);
      }
      pen.rect(COL.written, middle - 11, 47, 22, { fill: rgb(1, 1, 1), line: rule });
      const of = `/ ${c.maxScore}`;
      pen.text(of, COL.written + 44 - sans.widthOfTextAtSize(of, 8), middle + 3, sans, 8, muted);
    });
    pen.line(COL.name, layout.tableTop, COL.right, layout.tableTop, ink, 1);
    pen.line(COL.name, layout.tableBottom, COL.right, layout.tableBottom, ink, 1);

    // Total, comments, signature
    let y = layout.tableBottom;
    pen.text("TOTAL", COL.written - 62, y + 21, bold, 11);
    pen.rect(COL.written - 14, y + 5, 61, 25, { line: ink, width: 1.2 });
    const of = `/ ${total}`;
    pen.text(of, COL.written + 43 - sans.widthOfTextAtSize(of, 9), y + 21, sans, 9, muted);
    y += 46;
    pen.text("COMMENTS", COL.name, y, sans, 6.5, muted);
    pen.rect(COL.name, y + 5, COL.right - COL.name, 748 - (y + 5), { line: rule });
    pen.line(COL.name, 786, 300, 786, ink);
    pen.text("Judge's name and signature", COL.name, 797, sans, 7.5, muted);
    pen.line(330, 786, COL.right - 40, 786, ink);
    pen.text("Date and time", 330, 797, sans, 7.5, muted);
    pen.center("Keep the corner squares, side bars and QR code clean: they are used to read this sheet.", PAGE.width / 2, 817, sans, 7, muted);
  }
  return pdf.save();
}
