-- Snapshot of x_handle population per table. Run before each migration phase.
-- Diff the output across phases to detect unexpected drift in source data.
--
-- Usage:
--   psql "$DB_URL" -f supabase/tests/audits/x_handle_state.sql > supabase/tests/audits/baseline_local.txt

\pset format aligned
\pset border 2

SELECT 'profiles' AS table_name,
       COUNT(*) AS total,
       COUNT(x_handle) AS with_x_handle,
       COUNT(DISTINCT x_handle) AS distinct_x_handles,
       COUNT(*) FILTER (WHERE x_handle IS NOT NULL AND x_handle NOT LIKE '@%') AS non_at_prefixed,
       COUNT(*) FILTER (WHERE x_handle IS NOT NULL AND x_handle <> lower(x_handle)) AS mixed_case
FROM profiles
-- reserved_profiles removed: table dropped in phase 8 (data merged into profiles)
UNION ALL
SELECT 'nomination_signatures', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle <> lower(x_handle))
FROM nomination_signatures
UNION ALL
SELECT 'nomination_videos', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle <> lower(x_handle))
FROM nomination_videos
UNION ALL
SELECT 'nomination_catalysts', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle <> lower(x_handle))
FROM nomination_catalysts
UNION ALL
SELECT 'nomination_updates', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle <> lower(x_handle))
FROM nomination_updates
UNION ALL
SELECT 'nomination_shares', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle <> lower(x_handle))
FROM nomination_shares
UNION ALL
SELECT 'nomination_boosts', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle <> lower(x_handle))
FROM nomination_boosts
UNION ALL
SELECT 'podcast_nomination_metadata', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle <> lower(x_handle))
FROM podcast_nomination_metadata
UNION ALL
SELECT 'podcast_embedded_media', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle IS NOT NULL AND x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle IS NOT NULL AND x_handle <> lower(x_handle))
FROM podcast_embedded_media
UNION ALL
SELECT 'podcast_pledges', COUNT(*), COUNT(x_handle), COUNT(DISTINCT x_handle),
       COUNT(*) FILTER (WHERE x_handle IS NOT NULL AND x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE x_handle IS NOT NULL AND x_handle <> lower(x_handle))
FROM podcast_pledges
UNION ALL
SELECT 'topics (speaker_x_handle)', COUNT(*), COUNT(speaker_x_handle), COUNT(DISTINCT speaker_x_handle),
       COUNT(*) FILTER (WHERE speaker_x_handle IS NOT NULL AND speaker_x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE speaker_x_handle IS NOT NULL AND speaker_x_handle <> lower(speaker_x_handle))
FROM topics
UNION ALL
SELECT 'podcasts (host_x_handle)', COUNT(*), COUNT(host_x_handle), COUNT(DISTINCT host_x_handle),
       COUNT(*) FILTER (WHERE host_x_handle IS NOT NULL AND host_x_handle NOT LIKE '@%'),
       COUNT(*) FILTER (WHERE host_x_handle IS NOT NULL AND host_x_handle <> lower(host_x_handle))
FROM podcasts
ORDER BY table_name;
