import { createHash } from "crypto";

/**
 * The one normalizer both halves of the reconcile use.
 *
 * We hash what we SEND; the reconcile hashes what X SHOWS. Those two strings are
 * never byte-identical for a post carrying a link:
 *
 *   · X rewrites every URL to a t.co shortlink, so URLs cannot be part of the hash.
 *   · The timeline serves `&`, `<`, `>` HTML-escaped.
 *   · Removing a URL leaves a double space behind, so whitespace must collapse
 *     AFTER the strip, on both sides, or the same post hashes two ways.
 *
 * Getting this wrong is not visible as an error: it silently leaves every
 * ambiguous row unmatched, and ambiguous rows are exactly the ones a human has to
 * check by hand.
 */
export function normalizeForHash(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * THERE ARE TWO DEFINITIONS OF `milestone_posts.content_hash`, and they do not
 * agree. This one hashes NORMALIZED text (above). The legacy backfill in
 * `20260820100002_milestone_legacy_migration.sql` hashes the RAW bytes
 * (`encode(sha256(convert_to(tweet_content, 'UTF8')), 'hex')`), because it is
 * SQL and this normalizer is TypeScript.
 *
 * Harmless today, and only because of one fact: those backfilled rows land as
 * `sent`, `failed` or `test_mode` and NEVER as `ambiguous`, while the reconcile
 * compares hashes for `ambiguous` rows alone. The two hash spaces never meet. Anyone widening that sweep past `ambiguous` has to renormalize the legacy
 * rows first, or every one of them will read as unmatched — silently, since an
 * unmatched row is exactly what a genuine miss looks like.
 */
export function contentHash(text: string): string {
  return createHash("sha256").update(normalizeForHash(text), "utf8").digest("hex");
}

/**
 * The ordered top-3 hash the detector writes into `milestone_events.set_hash`:
 * sha256 of the nominee ids joined by "," in RANK ORDER, and nothing else.
 * Counts are deliberately excluded — see the note at 5d in 20260820100003.
 */
export function leaderboardSetHash(orderedNomineeIds: string[]): string {
  return createHash("sha256").update(orderedNomineeIds.join(","), "utf8").digest("hex");
}
