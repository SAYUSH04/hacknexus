import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { hashToken, randomCode } from "@/lib/codes";
import { matchStep, newSecret, otpauthUri, seal, unseal } from "@/lib/auth/totp";
import { notify } from "./notifications";

const RECOVERY_CODES = 10;
const clean = (code: string) => code.replace(/[\s-]/g, "").toUpperCase();

async function assertPassword(userId: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, password: true, totpEnabledAt: true },
  });
  if (!user) throw notFound();
  if (!(await bcrypt.compare(password, user.password))) throw badRequest("That password is incorrect.");
  return user;
}

/** Step 1: a new secret for the authenticator app. Sign-in doesn't change until a code from the app is confirmed. */
export async function startTwoStep(userId: string, password: string) {
  const user = await assertPassword(userId, password);
  if (user.totpEnabledAt) throw conflict("Two-step sign-in is already on.");
  const secret = newSecret();
  await prisma.user.update({ where: { id: userId }, data: { totpSecret: seal(secret), totpLastStep: null } });
  return { secret, uri: otpauthUri(secret, user.email) };
}

/** Step 2: prove the app works, then switch it on. Returns the recovery codes, which are shown only this once. */
export async function confirmTwoStep(userId: string, code: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { totpSecret: true, totpEnabledAt: true } });
  if (user?.totpEnabledAt) throw conflict("Two-step sign-in is already on.");
  const secret = user?.totpSecret && unseal(user.totpSecret);
  if (!secret) throw badRequest("Start again to get a new QR code.");
  const step = /^\d{6}$/.test(clean(code)) ? matchStep(secret, clean(code)) : null;
  if (step === null) throw badRequest("That code doesn't match. Check that your phone's time is set automatically, then try the newest code.");

  const codes = Array.from({ length: RECOVERY_CODES }, () => randomCode(10));
  const done = await prisma.user.updateMany({
    where: { id: userId, totpEnabledAt: null, totpSecret: user!.totpSecret },
    data: { totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: codes.map(hashToken) },
  });
  if (!done.count) throw conflict("This was changed in another tab. Reload the page.");
  await audit(userId, "auth.two_step_on", "User", userId);
  return codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`);
}

/** Checks a code from the app or a recovery code. Each one works once. */
export async function verifySecondStep(userId: string, raw: string) {
  const code = clean(raw);
  if (/^\d{6}$/.test(code)) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { totpSecret: true } });
    const secret = user?.totpSecret && unseal(user.totpSecret);
    const step = secret ? matchStep(secret, code) : null;
    if (step === null) return false;
    const used = await prisma.user.updateMany({
      where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
      data: { totpLastStep: step },
    });
    return used.count === 1;
  }
  const hash = hashToken(code);
  const used = await prisma.$executeRaw`
    UPDATE "User" SET "recoveryCodes" = array_remove("recoveryCodes", ${hash})
    WHERE "id" = ${userId} AND ${hash} = ANY("recoveryCodes")`;
  if (used !== 1) return false;
  await audit(userId, "auth.recovery_code_used", "User", userId);
  await notify(userId, {
    type: "SYSTEM",
    title: "A recovery code was used to sign in",
    body: "If this wasn't you, change your password now.",
    link: "/profile",
    email: true,
  });
  return true;
}

const OFF = { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] };

export async function turnOffTwoStep(userId: string, password: string, code: string) {
  const user = await assertPassword(userId, password);
  if (!user.totpEnabledAt) throw badRequest("Two-step sign-in is already off.");
  if (!(await verifySecondStep(userId, code))) throw badRequest("That code is wrong or was already used. Wait for the next one.");
  await prisma.user.update({ where: { id: userId }, data: OFF });
  await audit(userId, "auth.two_step_off", "User", userId);
}

/** For someone who lost their phone and their recovery codes: another admin switches it off. */
export async function resetTwoStep(actorId: string, userId: string) {
  if (actorId === userId) throw badRequest("Turn off your own two-step sign-in from your profile.");
  const done = await prisma.user.updateMany({ where: { id: userId, totpEnabledAt: { not: null } }, data: OFF });
  if (!done.count) throw badRequest("Two-step sign-in isn't on for this account.");
  await audit(actorId, "user.two_step_reset", "User", userId);
  await notify(userId, {
    type: "SYSTEM",
    title: "Two-step sign-in was turned off",
    body: "Another admin turned it off for your account. Set it up again from your profile. If you didn't ask for this, tell the other organisers.",
    link: "/profile",
    email: true,
  });
}

export async function twoStepStatus(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { totpEnabledAt: true, recoveryCodes: true } });
  return { on: !!u?.totpEnabledAt, codesLeft: u?.recoveryCodes.length ?? 0 };
}
