/**
 * RALLY CODES: what a catalyst's links carry as `?ref=`, so a vote cast through them
 * stores `referrer_code = <code>` and counts toward that catalyst.
 *
 * Eight lowercase letters and digits. The vote API takes a referrer_code of at most ten
 * letters and digits (lib/attribution.ts), and a signature's own invite code is six
 * uppercase hex characters, so the two can never be confused. The database holds the
 * same pattern (nomination_catalysts_ref_code_check) and a unique index.
 */
export const REF_CODE_PATTERN = /^[a-z0-9]{8}$/;

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export function newRefCode(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  // 256 is not a multiple of 36, so the low letters are very slightly likelier. A code
  // only has to be unique (the index retries a collision), not uniformly distributed.
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function isRefCode(value: string | null | undefined): value is string {
  return !!value && REF_CODE_PATTERN.test(value);
}
