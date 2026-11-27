/**
 * The one set of person-identity helpers (service map X1): pure, no database, safe in a client
 * bundle. Import this file directly (`@/services/profiles/identity`), not the `profiles` barrel,
 * which pulls in Drizzle.
 *
 * `profiles.x_handle` is stored canonically as `@lowercase` (DB CHECK); a nominee without X has
 * NULL there, so every helper here takes null and undefined.
 */

type Part = string | null | undefined;

// Built from strings: the `u` flag is not allowed in literals under the project's ES5 target.
const MARKS = new RegExp("\\p{M}+", "gu");
const NOT_LETTER_OR_DIGIT = new RegExp("[^\\p{L}\\p{N}]+", "gu");

/** The canonical `@lowercase` X handle, or null when there is none (`" @Foo "` → `"@foo"`). */
export function toHandle(handle: Part): string | null {
  const bare = bareHandle(handle);
  return bare ? `@${bare}` : null;
}

/** The handle without `@`, lowercased; `""` when there is none (`"@Foo"` → `"foo"`). */
export function bareHandle(handle: Part): string {
  return (handle ?? "").trim().replace(/^@+/, "").toLowerCase();
}

/** "First Last", else the bare handle, else `""`. Callers add their own last fallback ("Speaker"). */
export function personName(first: Part, last: Part, handle?: Part): string {
  const full = [first, last].map((part) => (part ?? "").trim()).filter(Boolean).join(" ");
  return full || bareHandle(handle);
}

/**
 * A name reduced for matching: accents, case, punctuation and spacing ignored, so "Brené Brown",
 * "brene  brown" and "Brene-Brown" all match. Letters of every script are kept.
 */
export function matchName(name: Part): string {
  return (name ?? "")
    .normalize("NFKD")
    .replace(MARKS, "")
    .toLowerCase()
    .replace(NOT_LETTER_OR_DIGIT, " ")
    .trim();
}

/**
 * Individual (non-@dlogos.xyz) addresses with dLogos admin access. Keep this list small: every
 * entry has the same application-layer privileges as a @dlogos.xyz account. Lowercase.
 */
const STAFF_ALLOWLIST = ["daginaruto@gmail.com"];

/**
 * Is this a dLogos staff address (any @dlogos.xyz, or one on the allow-list)? The canonical
 * app-level admin check; case-insensitive. Proof of the address is the caller's job (a verified
 * access token, never the identity cookie).
 */
export function isStaffEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.toLowerCase();
  return normalized.endsWith("@dlogos.xyz") || STAFF_ALLOWLIST.includes(normalized);
}
