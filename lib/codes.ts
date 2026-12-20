import { randomBytes, createHash } from "crypto";

// Crockford-style alphabet: no 0/O or 1/I/L confusion when read aloud.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function randomCode(length: number) {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i]! % ALPHABET.length];
  return out;
}

/** e.g. HNX-7K2P-QW9D — printed on certificates and checked at /verify. */
export const certificateCode = () => `HNX-${randomCode(4)}-${randomCode(4)}`;

/** Secret token stored in a participant's QR code for check-in. */
export const checkInCode = () => randomBytes(18).toString("base64url");

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// Mixed-case alphabet without look-alikes (0/O, 1/l/I) for passwords read off a slip.
const PASSWORD_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";

/**
 * A random temporary password like "k7Pq-x3Mn-9aTd" (about 69 bits).
 * Always contains a letter and a digit, so it passes the password rules.
 */
export function tempPassword() {
  for (;;) {
    const bytes = randomBytes(12);
    let raw = "";
    for (let i = 0; i < 12; i++) raw += PASSWORD_ALPHABET[bytes[i]! % PASSWORD_ALPHABET.length];
    if (/[0-9]/.test(raw) && /[a-zA-Z]/.test(raw)) return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
  }
}
