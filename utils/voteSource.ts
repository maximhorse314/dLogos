/**
 * Maps a content URL (e.g. reply tweet, Reddit comment, IG post) to the
 * vote-source token stored in `nomination_signatures.source`.
 *
 * The allow-list matches the DB check constraint `valid_signature_source`.
 * When a URL is recognised, return the platform token; otherwise return
 * `"app"` (i.e. no external source). Callers that want a stricter behaviour
 * — e.g. "only tag 'x' if this is unambiguously an X URL" — should inspect
 * the return and override.
 */

export type VoteSource =
  | "app"
  | "x"
  | "reddit"
  | "instagram"
  | "threads"
  | "facebook"
  | "tiktok"
  | "youtube"
  | "linkedin"
  | "substack"
  | "discord"
  | "bluesky"
  | "migrated"
  | "admin";

// Order matters: more-specific hosts first (e.g. threads.net before net).
const DOMAIN_MAP: Array<[RegExp, VoteSource]> = [
  [/(^|\.)x\.com$/i, "x"],
  [/(^|\.)twitter\.com$/i, "x"],
  [/(^|\.)reddit\.com$/i, "reddit"],
  [/(^|\.)redd\.it$/i, "reddit"],
  [/(^|\.)instagram\.com$/i, "instagram"],
  [/(^|\.)threads\.(net|com)$/i, "threads"],
  [/(^|\.)facebook\.com$/i, "facebook"],
  [/(^|\.)fb\.(com|watch)$/i, "facebook"],
  [/(^|\.)tiktok\.com$/i, "tiktok"],
  [/(^|\.)youtube\.com$/i, "youtube"],
  [/(^|\.)youtu\.be$/i, "youtube"],
  [/(^|\.)linkedin\.com$/i, "linkedin"],
  [/(^|\.)substack\.com$/i, "substack"],
  [/(^|\.)discord\.(com|gg)$/i, "discord"],
  [/(^|\.)bsky\.app$/i, "bluesky"],
  [/(^|\.)bluesky\.social$/i, "bluesky"],
];

/**
 * Derive the source token from a content URL. Returns `"app"` when no URL
 * is provided OR the host isn't in the allow-list (defensive default so we
 * never violate the DB check constraint).
 */
export function deriveSourceFromUrl(url: string | null | undefined): VoteSource {
  if (!url) return "app";
  const trimmed = String(url).trim();
  if (!trimmed) return "app";
  let host: string;
  try {
    host = new URL(trimmed).host.toLowerCase();
  } catch {
    return "app";
  }
  for (const [pattern, token] of DOMAIN_MAP) {
    if (pattern.test(host)) return token;
  }
  return "app";
}
