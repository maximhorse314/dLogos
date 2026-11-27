-- Partial index on podcasts to speed up get_admin_seeding_overview.
--
-- The RPC's seeded_podcast_ids CTE tests three "admin-seeded" signals on the
-- podcasts table: non-empty social_links, non-empty page_config->'similar_pods',
-- and non-empty categories. On a 2.8M-row table with no matching index, a
-- sequential scan + row-level predicate evaluation was timing out (57014).
--
-- A partial btree index on (id) with the same predicate shrinks the index to
-- only matching rows (likely a few hundred), and the planner uses it directly
-- as a "here's the small list of ids" lookup when the RPC runs a WHERE that
-- matches the same predicate.
--
-- Not using CONCURRENTLY because Supabase CI wraps migrations in a transaction.
-- Brief DDL lock on podcasts during creation is acceptable for a hotfix.

CREATE INDEX IF NOT EXISTS idx_podcasts_admin_seed_signal
  ON public.podcasts (id)
  WHERE
    COALESCE(array_length(categories, 1), 0) > 0
    OR COALESCE(jsonb_array_length(social_links), 0) > 0
    OR COALESCE(jsonb_array_length(page_config->'similar_pods'), 0) > 0;

COMMENT ON INDEX public.idx_podcasts_admin_seed_signal IS
  'Partial index matching the seeded_podcast_ids filter in get_admin_seeding_overview. Keep the WHERE predicate in sync with that RPC.';
