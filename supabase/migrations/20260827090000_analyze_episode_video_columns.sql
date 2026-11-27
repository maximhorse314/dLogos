-- ============================================================================
-- Refresh planner statistics for the episode-video columns.
--
-- 20260826120001 added `podcasts.episode_watch` and its partial index. On a
-- freshly added boolean the planner has NO statistics and assumes 50%
-- selectivity — at staging scale that is an estimate of ~1.4M matching rows
-- out of 2.83M, which makes the 1-entry partial index look worthless. The
-- planner seq-scans instead, and `SELECT ... WHERE episode_watch = true` hits
-- the statement timeout. Measured, not theorised: EXPLAIN on staging showed
-- `Seq Scan on podcasts ... rows=1415648` for a query whose true answer was
-- one row, and with enable_seqscan off the partial index was chosen.
--
-- Autovacuum will not rescue this: analyze triggers on ~10% churn, and
-- flipping a few hundred watch flags on a 2.8M-row table never gets there.
--
-- ANALYZE is transactional-metadata only — no data changes, no locks that
-- block reads, seconds of runtime at this scale.
-- ============================================================================

ANALYZE public.podcasts;
ANALYZE public.episodes;
