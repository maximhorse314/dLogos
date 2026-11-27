import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

/**
 * Normalize a host handle input. Accepts X handles, X / Twitter URLs, and
 * dLogos.xyz profile URLs. Returns the @-prefixed handle for X inputs, the
 * full https URL for dLogos inputs, or null when the input is not parseable.
 */
export function normalizeHostHandle(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/dlogos\.xyz/i.test(trimmed)) {
    return trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
  }
  const urlMatch = trimmed.match(/(?:https?:\/\/)?(?:www\.)?(?:x\.com|twitter\.com)\/(@?[\w]+)/i);
  const extracted = urlMatch ? urlMatch[1] : trimmed;
  const formatted = formatTwitterHandle(extracted);
  if (!isValidTwitterHandle(formatted)) return null;
  return formatted;
}
