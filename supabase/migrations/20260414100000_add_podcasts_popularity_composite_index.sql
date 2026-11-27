-- The get_podcast_list RPC sorts by (spotify_rank ASC NULLS LAST, pi_popularity_score DESC NULLS LAST, name ASC)
-- for the 'popularity' strategy. The existing single-column index on spotify_rank doesn't cover this
-- multi-column sort, forcing PostgreSQL to sort all 3M+ rows in memory, which causes statement timeouts.
-- This composite index lets PG use an index scan with LIMIT instead.

CREATE INDEX IF NOT EXISTS idx_podcasts_popularity_composite
ON podcasts (spotify_rank ASC NULLS LAST, pi_popularity_score DESC NULLS LAST, name ASC);
