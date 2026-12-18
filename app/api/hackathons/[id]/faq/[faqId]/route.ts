import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { faqSchema } from "@/lib/validations/extras";
import { removeFaq, updateFaq } from "@/services/schedule";

type Ctx = { params: Promise<{ id: string; faqId: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, faqId } = await params;
  return ok({ faq: await updateFaq(admin, id, faqId, await parseBody(req, faqSchema)) });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id, faqId } = await params;
  await removeFaq(admin, id, faqId);
  return ok();
});
