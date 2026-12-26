import { route, parseBody, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { AppError } from "@/lib/errors";
import { appUrl, sendEmail } from "@/lib/email";
import { forgotPasswordSchema } from "@/lib/validations/auth";

export const POST = route(async (req) => {
  const admin = await apiRole("ADMIN");
  await rateLimit(`test-email:${admin.id}`, 10, 10 * 60_000);
  const { email } = await parseBody(req, forgotPasswordSchema);
  const { delivered, error } = await sendEmail({
    to: email,
    subject: "HackNexus test email",
    text: `Email from HackNexus is working.\n\nAn organiser sent this from the admin dashboard to check it. There's nothing you need to do.\n\n${appUrl(req)}`,
  });
  if (!delivered) throw new AppError(502, error ?? "The email wasn't sent.");
  return ok();
});
