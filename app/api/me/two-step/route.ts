import QRCode from "qrcode";
import { z } from "zod";
import { route, parseBody, ok } from "@/lib/api";
import { apiRole, apiUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { confirmTwoStep, startTwoStep, turnOffTwoStep } from "@/services/two-step";

const password = z.string().min(1, "Enter your password.").max(72);
const code = z.string().trim().min(6, "Enter the 6-digit code.").max(20);
const limit = (userId: string) => rateLimit(`two-step:${userId}`, 15, 15 * 60 * 1000);

/** Start: returns the QR code to scan. */
export const POST = route(async (req) => {
  const user = await apiRole("ADMIN");
  await limit(user.id);
  const body = await parseBody(req, z.object({ password }));
  const { secret, uri } = await startTwoStep(user.id, body.password);
  return ok({ secret, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) });
});

/** Confirm a code from the app and switch it on. */
export const PUT = route(async (req) => {
  const user = await apiRole("ADMIN");
  await limit(user.id);
  const body = await parseBody(req, z.object({ code }));
  return ok({ recoveryCodes: await confirmTwoStep(user.id, body.code) });
});

/** Any role, so someone who stopped being an admin can still turn it off. */
export const DELETE = route(async (req) => {
  const user = await apiUser();
  await limit(user.id);
  const body = await parseBody(req, z.object({ password, code }));
  await turnOffTwoStep(user.id, body.password, body.code);
  return ok();
});
