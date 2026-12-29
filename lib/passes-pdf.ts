import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";
import { printable } from "@/lib/score-sheets/pdf";
import { TICKET, ticketInfo, ticketQr, type TicketEvent } from "@/lib/ticket";
import * as fonts from "@/lib/ticket-fonts";

const WIDTH = 360;
/** The ticket on the page: left, right, corner radius, notch radius, and the room inside its edges. */
const L = 14, R = 340, CORNER = 16, NOTCH = 11, PAD = 20;
const INNER = R - L - 2 * PAD;
const QR = 236;
const BAND = 9;

const color = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** Breaks text into at most `max` lines, shrinking it first and only then cutting it off. */
function fit(font: PDFFont, text: string, size: number, min: number, width: number, max: number) {
  const wrap = (s: number) => {
    const lines: string[] = [];
    let line = "";
    const wide = (t: string) => font.widthOfTextAtSize(t, s) > width;
    for (let word of text.split(" ").filter(Boolean)) {
      if (line && !wide(`${line} ${word}`)) { line += ` ${word}`; continue; }
      if (line) lines.push(line);
      // One word longer than the ticket is broken wherever it has to be.
      while (wide(word)) {
        let n = word.length - 1;
        while (n > 1 && wide(word.slice(0, n))) n--;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    return line ? [...lines, line] : lines;
  };
  let s = size, lines = wrap(s);
  while (lines.length > max && s > min) lines = wrap((s -= 1));
  if (lines.length > max) {
    let last = lines[max - 1]!;
    while (last && font.widthOfTextAtSize(`${last}…`, s) > width) last = last.slice(0, -1);
    lines = [...lines.slice(0, max - 1), `${last.trimEnd()}…`];
  }
  return { lines, size: s };
}

/** One phone-sized ticket per person, so a team lead can swipe through them at the desk. */
export async function renderPassesPdf({ event, team, passes }: { event: TicketEvent; team: string; passes: { name: string; code: string }[] }) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`Entry passes: ${team}`);
  pdf.setAuthor("HackNexus");
  const load = (base64: string) => pdf.embedFont(Buffer.from(base64, "base64"));
  const [display, text, pixel, mono] = await Promise.all([fonts.display, fonts.text, fonts.pixel, fonts.mono].map(load)) as [PDFFont, PDFFont, PDFFont, PDFFont];
  const info = ticketInfo(event);

  for (const [i, p] of passes.entries()) {
    // The fonts only know Latin letters. A name in another script becomes its place on the team.
    const block = (font: PDFFont, raw: string, size: number, min: number, max: number, width = INNER) => ({ font, ...fit(font, printable(font, raw), size, min, width, max) });
    const title = block(display, info.event, 32, 17, 3);
    const name = block(display, printable(display, p.name) || `Member ${i + 1}`, 25, 16, 2);
    const facts = [
      { label: "TEAM", ...block(text, team, 16, 12, 2) },
      { label: "DATE", ...block(text, info.date, 14, 10, 1, INNER * 0.5 - 6) },
      { label: "TIME", ...block(text, info.time, 14, 10, 1, INNER * 0.5 - 6) },
      { label: "VENUE", ...block(text, info.venue ?? "", 14, 11, 3) },
    ];
    const [teamFact, dateFact, timeFact, venueFact] = facts as [typeof facts[0], typeof facts[0], typeof facts[0], typeof facts[0]];
    const tall = (b: { lines: string[]; size: number }) => b.lines.length * b.size * 1.12;
    const factTall = (b: { lines: string[]; size: number }) => (b.lines.length ? 14 + tall(b) + 11 : 0);

    // Everything is measured first, so the page is exactly as tall as the ticket. y counts down from the top.
    const top = 14;
    const headerEnd = top + 44 + tall(title) + 12;
    const tear = headerEnd + BAND + 14 + 14 + tall(name) + 12 + factTall(teamFact) + factTall(dateFact) + factTall(venueFact) + 6;
    const bottom = tear + 24 + QR + 58;
    const height = bottom + 20;

    const page = pdf.addPage([WIDTH, height]);
    const ink = color(TICKET.ink), muted = color(TICKET.muted), frame = color(TICKET.frame);
    page.drawRectangle({ x: 0, y: 0, width: WIDTH, height, color: color(TICKET.canvas) });
    const draw = (path: string, opts: Parameters<typeof page.drawSvgPath>[1]) => page.drawSvgPath(path, { x: 0, y: height, ...opts });
    const write = (t: string, x: number, y: number, font: PDFFont, size: number, c = ink) => page.drawText(t, { x, y: height - y, size, font, color: c });
    const center = (t: string, y: number, font: PDFFont, size: number, c = ink) => write(t, (L + R - font.widthOfTextAtSize(t, size)) / 2, y, font, size, c);
    /** Writes the lines below `y` and returns where they end. */
    const lines = (b: { lines: string[]; size: number; font: PDFFont }, x: number, y: number) => {
      b.lines.forEach((l, n) => write(l, x, y + b.size * (0.86 + 1.12 * n), b.font, b.size));
      return y + tall(b);
    };
    const fact = (f: typeof teamFact, x: number, y: number) => {
      if (!f.lines.length) return;
      write(f.label, x, y + 9, pixel, 10.5, muted);
      lines(f, x, y + 14);
    };

    const c = CORNER, n = NOTCH;
    const outline = `M ${L + c} ${top} H ${R - c} A ${c} ${c} 0 0 1 ${R} ${top + c} V ${tear - n} A ${n} ${n} 0 0 0 ${R} ${tear + n} V ${bottom - c} A ${c} ${c} 0 0 1 ${R - c} ${bottom} H ${L + c} A ${c} ${c} 0 0 1 ${L} ${bottom - c} V ${tear + n} A ${n} ${n} 0 0 0 ${L} ${tear - n} V ${top + c} A ${c} ${c} 0 0 1 ${L + c} ${top} Z`;
    draw(outline, { x: 5, y: height - 5, color: color(TICKET.shade) });
    draw(outline, { color: color(TICKET.paper) });
    draw(`M ${L} ${headerEnd} V ${top + c} A ${c} ${c} 0 0 1 ${L + c} ${top} H ${R - c} A ${c} ${c} 0 0 1 ${R} ${top + c} V ${headerEnd} Z`, { color: color(TICKET.header) });
    const bw = (R - L) / TICKET.band.length;
    TICKET.band.forEach((b, k) => page.drawRectangle({ x: L + k * bw, y: height - headerEnd - BAND, width: bw, height: BAND, color: color(b) }));
    for (const line of [headerEnd, headerEnd + BAND]) draw(`M ${L} ${line} H ${R}`, { borderColor: frame, borderWidth: 1.5 });
    draw(outline, { borderColor: frame, borderWidth: 1.5 });

    const x = L + PAD;
    write("ENTRY PASS", x, top + 29, pixel, 14, color(TICKET.frame));
    const stamp = "ADMIT ONE", sw = pixel.widthOfTextAtSize(stamp, 11) + 18;
    const sx = R - PAD - sw, sy = top + 14;
    draw(`M ${sx + 10} ${sy} h ${sw - 20} a 10 10 0 0 1 0 20 h ${20 - sw} a 10 10 0 0 1 0 -20 Z`, { color: color(TICKET.accent), borderColor: frame, borderWidth: 1.2 });
    write(stamp, sx + 9, sy + 14, pixel, 11);
    lines(title, x, top + 44);

    let y = headerEnd + BAND + 14;
    write("PARTICIPANT", x, y + 9, pixel, 10.5, muted);
    y = lines(name, x, y + 14) + 12;
    fact(teamFact, x, y);
    y += factTall(teamFact);
    fact(dateFact, x, y);
    fact(timeFact, x + INNER * 0.5 + 6, y);
    y += factTall(dateFact);
    fact(venueFact, x, y);

    draw(`M ${L + n + 6} ${tear} H ${R - n - 6}`, { borderColor: color(TICKET.line), borderWidth: 1.5, borderDashArray: [5, 5] });
    // Black on plain white with a clear margin all round: the ticket's colours stay away from the code.
    const qr = await pdf.embedPng(await QRCode.toBuffer(ticketQr(p.code), { margin: 0, scale: 16 }));
    page.drawImage(qr, { x: (L + R - QR) / 2, y: height - tear - 24 - QR, width: QR, height: QR });
    center(p.code, tear + 24 + QR + 22, mono, 12);
    center(passes.length > 1 ? `Show at the desk and at meals  ·  Pass ${i + 1} of ${passes.length}` : "Show at the desk and at meals", tear + 24 + QR + 41, text, 11, muted);
  }
  return Buffer.from(await pdf.save());
}
