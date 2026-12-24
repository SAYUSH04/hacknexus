import { after } from "next/server";
import { route, parseBody, ok, clientIp } from "@/lib/api";
import { forgotPasswordSchema } from "@/lib/validations/auth";
import { rateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { createPasswordReset } from "@/services/users";
import { appUrl, sendEmail } from "@/lib/email";

export const POST = route(async (req) => {
  // Per address (a venue shares one on its Wi-Fi), then per account below.
  await rateLimit(`forgot:${clientIp(req)}`, 40, 15 * 60 * 1000);
  const { email } = await parseBody(req, forgotPasswordSchema);
  await rateLimit(`forgot-account:${email}`, 3, 15 * 60 * 1000);
  const user = await prisma.user.findUnique({ where: { email } });
  // Same response whether or not the account exists, so emails can't be probed.
  // The work happens after the answer, so its speed doesn't give it away either.
  if (user?.isActive) after(async () => {
    const token = await createPasswordReset(user.id);
    await sendEmail({
      to: user.email,
      subject: "Reset your HackNexus password",
      text: `Hi ${user.name},\n\nUse this link to choose a new password. It expires in 30 minutes and works once:\n${appUrl(req)}/reset-password?token=${token}\n\nIf you didn't ask for this, you can ignore this email.`,
    });
  });
  return ok();
});
