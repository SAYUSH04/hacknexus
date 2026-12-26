import { PDFDocument } from "pdf-lib";
import type { CertificateTemplateKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { drawOnTemplate } from "@/lib/certificate-pdf";
import { DEFAULT_LAYOUT, readLayout, TEMPLATE_MAX_BYTES, TEMPLATE_MIN_PIXELS, type TemplateLayout } from "@/lib/certificate-template";
import { assertRoomFor } from "@/lib/storage";
import { locked } from "@/lib/tx";

/** The designs an event has, without the pictures. For organisers. */
export async function listTemplates(hackathonId: string) {
  const rows = await prisma.certificateTemplate.findMany({ where: { hackathonId }, select: { kind: true, fileId: true, width: true, height: true, layout: true } });
  return rows.map((r) => ({ ...r, layout: readLayout(r.layout) }));
}

/** A design with its picture, or null when there's none or its picture isn't back yet after a restore. */
export async function templateFor(hackathonId: string, kind: CertificateTemplateKind) {
  const t = await prisma.certificateTemplate.findUnique({ where: { hackathonId_kind: { hackathonId, kind } }, include: { file: { select: { data: true, size: true } } } });
  if (!t || t.file.data.length !== t.file.size) return null;
  return { data: t.file.data, width: t.width, height: t.height, layout: readLayout(t.layout) };
}

export async function saveTemplate(actor: CurrentUser, hackathonId: string, kind: CertificateTemplateKind, data: Buffer) {
  if (data.length > TEMPLATE_MAX_BYTES) throw badRequest("The design is too large. Upload a smaller one.");
  // Opened with the same library that makes the certificates, so a design that's accepted here works later.
  const image = await PDFDocument.create().then((pdf) => pdf.embedJpg(data)).catch(() => null);
  if (!image) throw badRequest("The design couldn't be read. Upload a PDF, PNG or JPG.");
  const { width, height } = image;
  if (Math.min(width, height) < TEMPLATE_MIN_PIXELS) throw badRequest(`The design is too small to print well. Each side needs at least ${TEMPLATE_MIN_PIXELS} pixels.`);
  if (Math.max(width, height) > 3 * Math.min(width, height)) throw badRequest("The design is too long and narrow for a certificate.");
  if (!(await prisma.hackathon.count({ where: { id: hackathonId } }))) throw notFound("Hackathon not found.");
  await assertRoomFor(data.length, "database");

  await locked(`certificate-template:${hackathonId}`, async (tx) => {
    const where = { hackathonId_kind: { hackathonId, kind } };
    const old = await tx.certificateTemplate.findUnique({ where });
    // A corrected version of the same design keeps the placement.
    const sameShape = old && Math.abs(old.width / old.height - width / height) < 0.02;
    const layout = sameShape ? readLayout(old.layout) : DEFAULT_LAYOUT;
    const file = await tx.storedFile.create({
      data: { ownerId: actor.id, purpose: "certificate", filename: `certificate-${kind.toLowerCase()}.jpg`, mimeType: "image/jpeg", size: data.length, data: new Uint8Array(data) },
      select: { id: true },
    });
    const next = { fileId: file.id, width, height, layout };
    await tx.certificateTemplate.upsert({ where, create: { hackathonId, kind, ...next }, update: next });
    if (old) await tx.storedFile.delete({ where: { id: old.fileId }, select: { id: true } });
  });
  await audit(actor.id, "certificates.template", "Hackathon", hackathonId, { kind });
}

export async function saveTemplateLayout(actor: CurrentUser, hackathonId: string, kind: CertificateTemplateKind, layout: TemplateLayout) {
  await prisma.certificateTemplate.update({ where: { hackathonId_kind: { hackathonId, kind } }, data: { layout } });
  await audit(actor.id, "certificates.template-layout", "Hackathon", hackathonId, { kind });
}

/** Certificates of this kind go back to HackNexus' own design. */
export async function removeTemplate(actor: CurrentUser, hackathonId: string, kind: CertificateTemplateKind) {
  // Deleting the picture takes the template with it.
  await prisma.storedFile.deleteMany({ where: { certificateTemplate: { hackathonId, kind } } });
  await audit(actor.id, "certificates.template-remove", "Hackathon", hackathonId, { kind });
}

/** A certificate for a made-up person, to check the placement before anyone gets a real one. */
export async function sampleCertificate(hackathonId: string, kind: CertificateTemplateKind, name: string, baseUrl: string) {
  const template = await templateFor(hackathonId, kind);
  if (!template) throw notFound("Upload a design first.");
  const code = "HNX-TEST-0000";
  return drawOnTemplate(template, { kind, name, award: "First place", code, verifyUrl: `${baseUrl.replace(/\/$/, "")}/verify/${code}`, title: "Test certificate" });
}
