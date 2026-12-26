import { z } from "zod";
import { route, ok, parseBody } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { appUrl } from "@/lib/email";
import { badRequest } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { TEMPLATE_KINDS, templateLayoutSchema } from "@/lib/certificate-template";
import { removeTemplate, sampleCertificate, saveTemplate, saveTemplateLayout } from "@/services/certificate-templates";

type Ctx = { params: Promise<{ id: string }> };
const kindSchema = z.enum(TEMPLATE_KINDS, "Choose which certificates the design is for.");

/** A test certificate on the uploaded design. */
export const GET = route<Ctx>(async (req, { params }) => {
  await apiRole("ADMIN");
  const { id } = await params;
  const query = new URL(req.url).searchParams;
  const kind = kindSchema.parse(query.get("kind"));
  const name = query.get("name")?.trim().slice(0, 80) || "Aisha Rahman";
  const bytes = await sampleCertificate(id, kind, name, appUrl(req));
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="test-certificate-${kind.toLowerCase()}.pdf"` },
  });
});

export const POST = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  await rateLimit(`upload:${admin.id}`, 30, 60 * 60 * 1000);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("No file attached.");
  await saveTemplate(admin, id, kindSchema.parse(form!.get("kind")), Buffer.from(await file.arrayBuffer()));
  return ok({ ok: true }, 201);
});

export const PATCH = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { kind, layout } = await parseBody(req, z.object({ kind: kindSchema, layout: templateLayoutSchema }));
  await saveTemplateLayout(admin, id, kind, layout);
  return ok();
});

export const DELETE = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  const { kind } = await parseBody(req, z.object({ kind: kindSchema }));
  await removeTemplate(admin, id, kind);
  return ok();
});
