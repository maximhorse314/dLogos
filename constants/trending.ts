/**
 * How far back "trending" looks.
 *
 * One constant rather than another inline literal, because more than one
 * subsystem asks the question: the /api/v2/kols list endpoint (which backs the
 * vote picker's Trending pill) and the browse-page loaders both rank speakers
 * by a windowed vote count.
 *
 * WHY 30 AND NOT 7. get_user_list's `votes_count_period` is a real windowed
 * count, but the window has to be wide enough to rank anything. Measured
 * against production's own public activity feed on 2026-08-10:
 *
 *     7d   11 votes across  9 distinct nominees  (top counts 3, 1, 1, 1, 1)
 *    14d   46 votes across 26 distinct nominees  (top counts 12, 5, 3, 2, 2)
 *    30d   68 votes across 34 distinct nominees  (top counts 12, 7, 5, 5, 4)
 *
 * At 7 days a "Trending" tab ranks nine people on one to three votes each and
 * leaves every other speaker tied at zero, so everything below the top handful
 * orders arbitrarily — a true label over an empty ranking (the same
 * degeneracy prod's popularity sort shows past rank 14). 30 days is the
 * narrowest window that still produces a ranking a fan can actually read,
 * while staying recency-based rather than lifetime.
 *
 * Revisit the number when vote volume grows: this is a property of how much
 * traffic the platform has, not a design preference. Re-measure before
 * changing it.
 */
export const TRENDING_PERIOD_DAYS = 30;
