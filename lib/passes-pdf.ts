import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";
import { printable } from "@/lib/score-sheets/pdf";

const WIDTH = 360, HEIGHT = 520, QR = 288;
const ink = rgb(0.08, 0.09, 0.14), muted = rgb(0.38, 0.4, 0.47);

/** One phone-sized page per person, so a team lead can swipe through them at the desk. */
export async function renderPassesPdf({ event, team, passes }: { event: string; team: string; passes: { name: string; code: string }[] }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Entry passes: ${team}`);
  pdf.setAuthor("HackNexus");
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const [i, p] of passes.entries()) {
    const page = pdf.addPage([WIDTH, HEIGHT]);
    page.drawRectangle({ x: 0, y: 0, width: WIDTH, height: HEIGHT, color: rgb(1, 1, 1) });
    const center = (raw: string, y: number, font: PDFFont, size: number, color = ink) => {
      const text = printable(font, raw);
      const s = Math.min(size, (WIDTH - 40) / Math.max(font.widthOfTextAtSize(text, 1), 1));
      page.drawText(text, { x: (WIDTH - font.widthOfTextAtSize(text, s)) / 2, y, size: s, font, color });
    };
    center(event, HEIGHT - 42, bold, 15);
    center(team, HEIGHT - 64, sans, 13, muted);
    const qr = await pdf.embedPng(await QRCode.toBuffer(`hnx:${p.code}`, { margin: 2, width: 720 }));
    page.drawImage(qr, { x: (WIDTH - QR) / 2, y: HEIGHT - 84 - QR, width: QR, height: QR });
    // The built-in fonts only know Latin letters. A name in another script becomes its place on the team.
    center(printable(bold, p.name) || `Member ${i + 1}`, 104, bold, 22);
    center("Show this at the registration desk and at meals.", 72, sans, 11.5, muted);
    center(`Pass ${i + 1} of ${passes.length}`, 52, sans, 11.5, muted);
  }
  return Buffer.from(await pdf.save());
}
