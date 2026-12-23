import "server-only";
import { createHash } from "node:crypto";
import { AppError } from "@/lib/errors";

const TIMEOUT_MS = 1500;

/**
 * True when the password is in the public list of leaked passwords kept by
 * Have I Been Pwned. Only the first 5 characters of the password's SHA-1 hash
 * are sent, which match hundreds of different passwords, so the service never
 * learns which one was checked. If it is slow or down, the answer is false:
 * nobody should be stuck at sign-up because of someone else's outage.
 */
async function isLeaked(password: string) {
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  const base = process.env.LEAKED_PASSWORDS_URL || "https://api.pwnedpasswords.com/range";
  try {
    const res = await fetch(`${base}/${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const suffix = hash.slice(5);
    // Lines are SUFFIX:COUNT. Padding lines have a count of 0.
    return (await res.text()).split("\n").some((line) => {
      const [s, count] = line.trim().split(":");
      return s === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

export async function assertNotLeaked(password: string) {
  if (!(await isLeaked(password))) return;
  const msg = "This password has appeared in a data leak on another site, so it's easy to guess. Choose a different one.";
  throw new AppError(400, msg, { password: [msg] });
}
