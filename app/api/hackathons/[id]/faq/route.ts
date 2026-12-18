import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { faqSchema } from "@/lib/validations/extras";
import { addFaq } from "@/services/schedule";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const admin = await apiRole("ADMIN");
  const { id } = await params;
  return ok({ faq: await addFaq(admin, id, await parseBody(req, faqSchema)) }, 201);
});
