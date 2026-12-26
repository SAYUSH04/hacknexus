import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";
import { badRequest } from "@/lib/errors";
import { printable } from "@/lib/score-sheets/pdf";
import { pageSize, qrPlate, type TemplateKind, type TemplateLayout } from "./certificate-template";

const FONTS = { serif: StandardFonts.TimesRomanBold, italic: StandardFonts.TimesRomanBoldItalic, sans: StandardFonts.HelveticaBold };

const color = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** The name as the built-in fonts can draw it. Refuses rather than printing a name with letters missing. */
export function printableName(font: PDFFont, name: string) {
  const out = printable(font, name);
  const letters = (s: string) => s.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "").length;
  if (letters(out) < letters(name)) {
    throw badRequest(`Certificates can only show English and other Latin letters, so "${name}" can't be printed. Change the name to English letters, then download again.`);
  }
  return out;
}

type Template = { data: Uint8Array; width: number; height: number; layout: TemplateLayout };
type Person = { kind: TemplateKind; name: string; award: string; code: string; verifyUrl: string; title: string };

/** Prints one person's details onto an organiser's own design. */
export async function drawOnTemplate(t: Template, who: Person) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(who.title);
  pdf.setAuthor("HackNexus");
  const { width, height } = pageSize(t);
  const page = pdf.addPage([width, height]);
  page.drawImage(await pdf.embedJpg(t.data), { x: 0, y: 0, width, height });

  const write = async (raw: string, box: TemplateLayout["name"], toText: (f: PDFFont, s: string) => string) => {
    const font = await pdf.embedFont(FONTS[box.font]);
    const text = toText(font, raw);
    const size = Math.min(box.size, (box.w * width) / font.widthOfTextAtSize(text, 1));
    // 0.34 of the size puts the middle of the letters where a browser puts it, so the editor's preview matches.
    page.drawText(text, { x: box.x * width - font.widthOfTextAtSize(text, size) / 2, y: (1 - box.y) * height - size * 0.34, size, font, color: color(box.color) });
  };
  await write(who.name, t.layout.name, printableName);
  if (who.kind === "AWARD" && t.layout.award.show) await write(who.award, t.layout.award, printable);

  if (t.layout.qr.show) {
    const p = qrPlate(t.layout, { width, height });
    const left = p.x - p.width / 2, top = height - (p.y - p.height / 2);
    page.drawRectangle({ x: left, y: top - p.height, width: p.width, height: p.height, color: rgb(1, 1, 1) });
    const side = p.width - 2 * p.pad;
    const qr = await pdf.embedPng(await QRCode.toBuffer(who.verifyUrl, { margin: 0, width: 240 }));
    page.drawImage(qr, { x: left + p.pad, y: top - p.pad - side, width: side, height: side });
    const font = await pdf.embedFont(StandardFonts.HelveticaBold);
    page.drawText(who.code, { x: p.x - font.widthOfTextAtSize(who.code, p.code) / 2, y: top - p.height + p.pad * 0.8, size: p.code, font, color: rgb(0.09, 0.1, 0.12) });
  }
  return pdf.save();
}
