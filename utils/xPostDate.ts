/**
 * Canonical parser for the original creation date of an X (Twitter) post, used
 * across every path that imports X-sourced nomination votes (admin CSV dialog,
 * /api/v2/add-voters, /api/v2/external/upload-votes). The supporters table on the
 * nomination page renders `nomination_signatures.created_at`, so capturing the
 * post's ORIGINAL date here — rather than the upload time — is what makes that
 * table show "when they actually commented" (BLD-2206). `dateFromTweetId`
 * below covers the case where neither a CSV timestamp column nor the X API is
 * available, by decoding the date straight out of the tweet's own Snowflake ID
 * (BLD-2464).
 *
 * Single source of truth: do not re-implement timestamp parsing per caller.
 */

/**
 * Normalize a human- or machine-readable X post date to an ISO 8601 string.
 *
 * Accepts:
 * - ISO 8601 (e.g. "2025-11-16T22:51:00.000Z") — what the X API and most Apify
 *   tweet scrapers emit.
 * - The format X renders on a post: "10:51 PM · Nov 16 2025" (middle-dot, bullet,
 *   dash, or whitespace separator).
 * - Date-only: "Nov 16 2025" (defaults to 00:00:00 in the runtime's timezone).
 * - The same formats with stray commas ("Nov 16, 2025").
 *
 * Returns the ISO string, or `null` if the value is empty or unparseable.
 */
export function normalizeXPostDate(value?: string | null): string | null {
  if (!value || !value.trim()) {
    return null;
  }

  const trimmed = value.trim();

  try {
    // "12:56 PM · Mar 21 2025" — TIME + SEPARATOR (· • - or spaces) + DATE
    const withTimeMatch = trimmed.match(
      /^(\d{1,2}:\d{2}\s*(?:AM|PM))\s*[·•\-\s]+\s*(.+)$/i
    );
    if (withTimeMatch) {
      const timeStr = withTimeMatch[1].trim();
      const dateStr = withTimeMatch[2].trim().replace(/,/g, "");
      const date = new Date(`${dateStr} ${timeStr}`);
      if (!isNaN(date.getTime())) {
        return date.toISOString();
      }
    }

    // Everything else: strip commas and let Date parse it. This covers ISO 8601
    // (no commas) and date-only human formats ("Mar 21 2025").
    const cleaned = trimmed.replace(/,/g, "");
    const date = new Date(cleaned);
    if (!isNaN(date.getTime())) {
      return date.toISOString();
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Column-name aliases under which a scraper/CSV may carry the X post's ORIGINAL
 * creation date. Deliberately excludes `scraped_at` / `uploaded_at` / `imported_at`
 * — those are ingestion times, the very thing BLD-2206 must NOT use.
 *
 * Order matters: the canonical `timestamp` is consulted first.
 */
const X_POST_DATE_COLUMNS = [
  "timestamp",
  "created_at",
  "tweet_created_at",
  "tweet_date",
  "posted_at",
  "post_date",
  "date",
] as const;

// X (Twitter) status IDs are Snowflake IDs: the top 42 bits are milliseconds
// since this custom epoch. https://en.wikipedia.org/wiki/Snowflake_ID
// (BigInt() call, not a `123n` literal — this repo's tsconfig targets ES5,
// which rejects BigInt literal syntax even though the BigInt global itself
// is available via the "esnext" lib.)
const X_SNOWFLAKE_EPOCH_MS = BigInt("1288834974657");

// Snowflake IDs only exist from the rollout in Nov 2010 onward, and the
// smallest real ones from that era are 17 digits. Anything shorter is either
// a pre-Snowflake sequential ID (Twitter's original IDs topped out around 11
// digits) or a placeholder/malformed value — decoding those as Snowflake
// would silently produce a plausible-looking but WRONG date near the epoch
// itself (Nov 2010), which is worse than declining to guess.
const MIN_SNOWFLAKE_ID_LENGTH = 17;

/**
 * Derive a tweet's original post date directly from its status ID — no X API
 * call, no rate limit, no bearer token required. This is the SAME timestamp
 * the X API's `created_at` field is itself derived from, since the ID is
 * minted at post time (BLD-2464): CSV imports that only supply a `reply_url`
 * (no `timestamp` column) can still get the real post date even when the X
 * API is unavailable or rate-limited, which is what previously left those
 * rows on the DB default (`created_at = NOW()`, rendered as "Just now").
 *
 * Returns an ISO string, or `null` if the ID isn't a plausible Snowflake ID
 * or decodes to a future date (a sign it wasn't really a status ID).
 */
export function dateFromTweetId(tweetId?: string | null): string | null {
  if (!tweetId) return null;
  const trimmed = tweetId.trim();
  if (!/^\d+$/.test(trimmed) || trimmed.length < MIN_SNOWFLAKE_ID_LENGTH) {
    return null;
  }

  let id: bigint;
  try {
    id = BigInt(trimmed);
  } catch {
    return null;
  }

  const timestampMs = Number((id >> BigInt(22)) + X_SNOWFLAKE_EPOCH_MS);
  if (!Number.isFinite(timestampMs) || timestampMs > Date.now()) {
    return null;
  }

  return new Date(timestampMs).toISOString();
}

/**
 * Pick and normalize the X post date from a parsed CSV row, tolerant of whatever
 * column name the scraper used. Returns an ISO string, or `undefined` when no
 * column holds a usable date (so callers can fall through to other sources).
 */
export function pickXPostDate(
  row: Record<string, string | undefined>
): string | undefined {
  for (const col of X_POST_DATE_COLUMNS) {
    const raw = row[col];
    if (raw && raw.trim()) {
      const normalized = normalizeXPostDate(raw);
      if (normalized) {
        return normalized;
      }
    }
  }
  return undefined;
}
