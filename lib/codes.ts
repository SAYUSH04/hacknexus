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
