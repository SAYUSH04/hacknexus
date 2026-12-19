import { route, parseBody, ok, clientIp } from "@/lib/api";
import { forgotPasswordSchema } from "@/lib/validations/auth";
import { rateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { createPasswordReset } from "@/services/users";
import { appUrl, sendEmail } from "@/lib/email";

export const POST = route(async (req) => {
  await rateLimit(`forgot:${clientIp(req)}`, 5, 15 * 60 * 1000);
  const { email } = await parseBody(req, forgotPasswordSchema);
  const user = await prisma.user.findUnique({ where: { email } });
  // Same response whether or not the account exists, so emails can't be probed.
  if (user?.isActive) {
    const token = await createPasswordReset(user.id);
    await sendEmail({
      to: user.email,
      subject: "Reset your HackNexus password",
      text: `Hi ${user.name},\n\nUse this link to choose a new password. It expires in 30 minutes and works once:\n${appUrl(req)}/reset-password?token=${token}\n\nIf you didn't ask for this, you can ignore this email.`,
    });
  }
  return ok();
});
