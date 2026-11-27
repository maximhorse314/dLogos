/**
 * Share Templates — Content Hashing
 *
 * Deterministic 8-char hex hash for custom share images.
 * Same inputs always produce the same hash → same filename → storage cache hit.
 *
 * The hash serves as:
 *   1. The ?t= query param value  (e.g., ?t=a3f8b2c1)
 *   2. The filename in storage    (e.g., share/guest/.../a3f8b2c1.jpg)
 *   3. The cache lookup key
 *
 * Uses SHA-256 (Web Crypto API — available in Node 18+ and all browsers),
 * truncated to 8 hex characters (4 bytes ≈ 4 billion combinations).
 * Collision risk within a single guest directory is negligible.
 */

import type { ShareToneId, ShareTemplateId } from "../../../../../lib/share-templates/types";

export interface HashInput {
  templateId: ShareTemplateId;
  toneId: ShareToneId;
  customText: string;
  /** Any additional context that distinguishes this custom image */
  contextKey?: string;
}

/**
 * Canonical JSON serialization — sorted keys, undefined stripped.
 * Ensures the same object always hashes to the same string.
 */
function toCanonicalJson(input: HashInput): string {
  const sorted: Record<string, string> = {};
  (Object.keys(input) as (keyof HashInput)[])
    .sort()
    .forEach((key) => {
      const val = input[key];
      if (val !== undefined) sorted[key] = String(val);
    });
  return JSON.stringify(sorted);
}

/**
 * Compute a deterministic 8-char hex hash from the given inputs.
 * Works in both browser and Node 18+ environments via Web Crypto API.
 */
export async function computeShareHash(input: HashInput): Promise<string> {
  const data = new TextEncoder().encode(toCanonicalJson(input));

  // Web Crypto API — available globally in Node 18+ and all modern browsers
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const fullHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");

  // Truncate to 8 chars (4 bytes)
  return fullHex.slice(0, 8);
}
