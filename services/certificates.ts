import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import type { CertificateTemplateKind, CertificateType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { AppError, badRequest, notFound } from "@/lib/errors";
import { certificateCode } from "@/lib/codes";
import type { CurrentUser } from "@/lib/auth/session";
import { printable } from "@/lib/score-sheets/pdf";
import { drawOnTemplate, printableName } from "@/lib/certificate-pdf";
import { templateFor } from "./certificate-templates";
import { notify } from "./notifications";

/**
 * Issues certificates for an event. Idempotent: running it again only adds
 * certificates that are missing (unique on hackathon + user + type).
 *  - PARTICIPATION: every approved participant who checked in, or every approved
 *    participant on a submitting team when attendance wasn't tracked.
 *  - FINALIST / WINNER: members of teams marked finalist or given an award.
 */
export async function issueCertificates(actor: CurrentUser, hackathonId: string) {
  const h = await prisma.hackathon.findUnique({ where: { id: hackathonId } });
  if (!h) throw notFound("Hackathon not found.");
  if (!h.resultsPublishedAt) throw badRequest("Publish results before issuing certificates.");

  const [approved, attendance, results, members] = await Promise.all([
    prisma.registration.findMany({ where: { hackathonId, status: "APPROVED" }, select: { userId: true } }),
    prisma.attendance.findMany({ where: { hackathonId, type: "CHECK_IN" }, select: { userId: true } }),
    prisma.resultEntry.findMany({ where: { hackathonId }, include: { submission: { select: { teamId: true } } } }),
    prisma.teamMember.findMany({ where: { hackathonId }, select: { userId: true, teamId: true } }),
  ]);
  const approvedIds = new Set(approved.map((r) => r.userId));
  const attended = new Set(attendance.map((a) => a.userId));
  const submittingTeams = new Set(results.map((r) => r.submission.teamId));

  const participation =
    attended.size > 0
      ? [...attended].filter((u) => approvedIds.has(u))
      : members.filter((m) => submittingTeams.has(m.teamId) && approvedIds.has(m.userId)).map((m) => m.userId);

  const wanted: { userId: string; type: CertificateType; title: string }[] = [];
  for (const userId of new Set(participation)) wanted.push({ userId, type: "PARTICIPATION", title: "Certificate of Participation" });
  for (const r of results) {
    const teamMembers = members.filter((m) => m.teamId === r.submission.teamId && approvedIds.has(m.userId));
    for (const m of teamMembers) {
      if (r.award) wanted.push({ userId: m.userId, type: "WINNER", title: r.award });
      else if (r.isFinalist) wanted.push({ userId: m.userId, type: "FINALIST", title: "Finalist" });
    }
  }

  const existing = await prisma.certificate.findMany({ where: { hackathonId }, select: { userId: true, type: true } });
  const have = new Set(existing.map((c) => `${c.userId}:${c.type}`));
  const toCreate = wanted.filter((w) => !have.has(`${w.userId}:${w.type}`));
  for (const w of toCreate) {
    await prisma.certificate.create({ data: { ...w, hackathonId, code: certificateCode() } });
  }
  const recipients = [...new Set(toCreate.map((w) => w.userId))];
  await notify(recipients, {
    type: "CERTIFICATE",
    title: `Your ${h.title} certificate is ready`,
    email: true,
    body: "Download it or share the verification link.",
    link: "/my/certificates",
  });
  await audit(actor.id, "certificates.issue", "Hackathon", hackathonId, { issued: toCreate.length });
  return toCreate.length;
}

export async function revokeCertificate(actor: CurrentUser, id: string) {
  await prisma.certificate.update({ where: { id }, data: { revokedAt: new Date() } });
  await audit(actor.id, "certificate.revoke", "Certificate", id);
}

/** Public verification: returns only what's printed on the certificate itself. */
export async function verifyCertificate(code: string) {
  const c = await prisma.certificate.findUnique({
    where: { code: code.toUpperCase() },
    select: {
      code: true,
      type: true,
      title: true,
      issuedAt: true,
      revokedAt: true,
      user: { select: { name: true } },
      hackathon: { select: { title: true, slug: true, startsAt: true, endsAt: true } },
    },
  });
  return c;
}

/**
 * Whose certificates someone may download: their own, and on a one-login team
 * they lead, those of teammates without a login. Someone who signs in for
 * themselves keeps theirs to themselves, like their pass.
 */
async function certificatesOpenTo(userId: string): Promise<Prisma.CertificateWhereInput> {
  const teams = await prisma.team.findMany({
    where: { leaderId: userId, oneLogin: true },
    select: { hackathonId: true, members: { where: { user: { mustChangePassword: true } }, select: { userId: true } } },
  });
  return { OR: [{ userId }, ...teams.map((t) => ({ hackathonId: t.hackathonId, userId: { in: t.members.map((m) => m.userId) } }))] };
}

export async function canDownloadCertificate(userId: string, code: string) {
  return (await prisma.certificate.count({ where: { AND: [{ code }, await certificatesOpenTo(userId)] } })) > 0;
}

/** Their own first, then the teammates' they look after. */
export async function listMyCertificates(userId: string) {
  const all = await prisma.certificate.findMany({
    where: { AND: [{ revokedAt: null }, await certificatesOpenTo(userId)] },
    orderBy: [{ user: { name: "asc" } }, { issuedAt: "desc" }],
    include: { hackathon: { select: { title: true, slug: true } }, user: { select: { name: true } } },
  });
  return { mine: all.filter((c) => c.userId === userId), team: all.filter((c) => c.userId !== userId) };
}

function hexToRgb(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Renders a certificate: on the organiser's own design when there is one, otherwise as a landscape A4 page in ours. */
export async function renderCertificatePdf(code: string, baseUrl: string) {
  const c = await prisma.certificate.findUnique({
    where: { code },
    include: { user: { select: { name: true } }, hackathon: true },
  });
  if (!c || c.revokedAt) throw notFound("Certificate not found.");
  const h = c.hackathon;
  const verifyUrl = `${baseUrl.replace(/\/$/, "")}/verify/${c.code}`;
  const filename = `${h.slug}-${c.type.toLowerCase()}-${c.code}.pdf`;

  const kind: CertificateTemplateKind = c.type === "PARTICIPATION" ? "PARTICIPATION" : "AWARD";
  const template = await templateFor(h.id, kind);
  if (template) {
    try {
      const bytes = await drawOnTemplate(template, { kind, name: c.user.name, award: c.title, code: c.code, verifyUrl, title: `${c.title} – ${h.title}` });
      return { bytes, filename };
    } catch (e) {
      if (e instanceof AppError) throw e;
      // A certificate in our design is better than none.
      console.error("[certificates] template failed", h.id, kind, e);
    }
  }

  const pdf = await PDFDocument.create();
  pdf.setTitle(`${c.title} – ${h.title}`);
  pdf.setAuthor("HackNexus");
  const page = pdf.addPage([842, 595]);
  const { width, height } = page.getSize();
  const serif = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const sansBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const accent = hexToRgb(h.certificateAccent ?? "#0E7C66");
  const ink = rgb(0.09, 0.1, 0.12);
  const muted = rgb(0.42, 0.44, 0.48);

  page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.99, 0.985, 0.97) });
  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: accent, borderWidth: 2 });
  page.drawRectangle({ x: 32, y: 32, width: width - 64, height: height - 64, borderColor: accent, borderWidth: 0.5, opacity: 0 });
  page.drawRectangle({ x: 24, y: height - 34, width: width - 48, height: 10, color: accent });

  const center = (raw: string, y: number, font: typeof sans, size: number, color = ink) => {
    const text = printable(font, raw);
    const w = font.widthOfTextAtSize(text, size);
    page.drawText(text, { x: (width - w) / 2, y, size, font, color });
  };
  const fit = (raw: string, font: typeof sans, size: number, max: number) => {
    const text = printable(font, raw);
    let s = size;
    while (font.widthOfTextAtSize(text, s) > max && s > 10) s -= 1;
    return s;
  };

  const heading = c.type === "PARTICIPATION" ? "CERTIFICATE OF PARTICIPATION" : c.type === "FINALIST" ? "CERTIFICATE OF ACHIEVEMENT · FINALIST" : "CERTIFICATE OF ACHIEVEMENT";
  center("HACKNEXUS", height - 80, sansBold, 11, accent);
  center(heading, height - 130, sansBold, 20);
  center("This certifies that", height - 180, serifItalic, 16, muted);
  const name = printableName(serif, c.user.name);
  center(name, height - 240, serif, fit(name, serif, 44, width - 160));
  page.drawLine({ start: { x: width / 2 - 180, y: height - 255 }, end: { x: width / 2 + 180, y: height - 255 }, thickness: 0.75, color: accent });

  const line =
    c.type === "PARTICIPATION"
      ? `participated in ${h.title}`
      : c.type === "FINALIST"
        ? `was a finalist at ${h.title}`
        : `was awarded ${c.title} at ${h.title}`;
  center(line, height - 290, serifItalic, fit(line, serifItalic, 18, width - 160), ink);
  const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  center(`${fmt(h.startsAt)} – ${fmt(h.endsAt)}${h.location ? ` · ${h.location}` : ""}`, height - 318, sans, 11, muted);

  // Signature block
  const sigX = 110;
  page.drawLine({ start: { x: sigX, y: 120 }, end: { x: sigX + 200, y: 120 }, thickness: 0.75, color: ink });
  page.drawText(printable(sansBold, h.certificateSignatory ?? "Organising Committee"), { x: sigX, y: 102, size: 12, font: sansBold, color: ink });
  page.drawText(printable(sans, h.certificateSignatoryTitle ?? h.title), { x: sigX, y: 88, size: 10, font: sans, color: muted });

  // Verification block with QR
  const qr = await QRCode.toBuffer(verifyUrl, { margin: 0, width: 240, color: { dark: "#16181d", light: "#00000000" } });
  const qrImg = await pdf.embedPng(qr);
  const qrSize = 78;
  page.drawImage(qrImg, { x: width - 110 - qrSize, y: 80, width: qrSize, height: qrSize });
  const codeText = `ID ${c.code}`;
  page.drawText(codeText, { x: width - 110 - qrSize - sans.widthOfTextAtSize(codeText, 9) - 14, y: 128, size: 9, font: sansBold, color: ink });
  const v = "Verify at";
  page.drawText(v, { x: width - 110 - qrSize - sans.widthOfTextAtSize(v, 9) - 14, y: 114, size: 9, font: sans, color: muted });
  const host = verifyUrl.replace(/^https?:\/\//, "");
  const hs = fit(host, sans, 8, 260);
  page.drawText(host, { x: width - 110 - qrSize - sans.widthOfTextAtSize(host, hs) - 14, y: 101, size: hs, font: sans, color: muted });

  return { bytes: await pdf.save(), filename };
}
