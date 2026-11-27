-- Fix: get_admin_seeding_overview was still timing out because the podcasts
-- table (2.8M rows) had no index that cleanly matched the seeded-signal
-- predicate. Even with a partial index added in a prior migration, the planner
-- wasn't pruning the scan effectively.
--
-- New strategy: gate the podcast-row universe to podcasts with > 1 nomination
-- (in podcast_nomination_votes). Rationale: if a podcast has ≤1 nomination, it
-- isn't actively being tracked — there's no meaningful "seeding" to audit.
-- That reduces the working set from 2.8M rows to ~48 on dev. Section flags
-- are then computed only for that tiny set.
--
-- Categories/social_links/similar_pods flags still appear in section_flags
-- for the included podcasts (computed cheaply per-row), just no longer gate
-- which podcasts are listed.

BEGIN;

DROP FUNCTION IF EXISTS public.get_admin_seeding_overview(TEXT, TEXT, INT, INT);

CREATE OR REPLACE FUNCTION public.get_admin_seeding_overview(
  p_type   TEXT DEFAULT 'all',
  p_search TEXT DEFAULT NULL,
  p_limit  INT  DEFAULT 50,
  p_offset INT  DEFAULT 0
)
RETURNS TABLE (
  page_id          UUID,
  page_type        TEXT,
  name             TEXT,
  subtitle         TEXT,
  image_url        TEXT,
  href             TEXT,
  section_flags    JSONB,
  sections_seeded  INT,
  sections_total   INT,
  last_seeded_at   TIMESTAMPTZ,
  total_count      BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_search TEXT := CASE
    WHEN p_search IS NULL OR LENGTH(TRIM(p_search)) = 0 THEN NULL
    ELSE '%' || LOWER(TRIM(p_search)) || '%'
  END;
  v_type TEXT := LOWER(COALESCE(p_type, 'all'));
BEGIN
  RETURN QUERY
  WITH
  -- ========== PODCAST PAGES ==========
  -- Universe of podcasts worth tracking: > 1 nomination recorded.
  -- Below that threshold, there's no real seeding to audit.
  tracked_podcast_ids AS (
    SELECT pnv.podcast_id
    FROM public.podcast_nomination_votes pnv
    WHERE pnv.podcast_id IS NOT NULL
    GROUP BY pnv.podcast_id
    HAVING COUNT(*) > 1
  ),
  podcast_clip_ts AS (
    SELECT m.podcast_id, MAX(m.created_at) AS max_created_at
    FROM public.podcast_embedded_media m
    WHERE m.show_on_podcast = TRUE AND m.asset_type = 'media'
      AND m.podcast_id IS NOT NULL
    GROUP BY m.podcast_id
  ),
  podcast_link_ts AS (
    SELECT m.podcast_id, MAX(m.created_at) AS max_created_at
    FROM public.podcast_embedded_media m
    WHERE m.show_on_podcast = TRUE AND m.asset_type = 'link'
      AND m.podcast_id IS NOT NULL
    GROUP BY m.podcast_id
  ),
  podcast_rows AS (
    SELECT
      p.id AS page_id,
      'podcast'::TEXT AS page_type,
      p.name AS name,
      COALESCE(p.slug, '')::TEXT AS subtitle,
      p.image_url AS image_url,
      ('/podcasts/' || p.slug)::TEXT AS href,
      (COALESCE(array_length(p.categories, 1), 0) > 0) AS f_categories,
      (COALESCE(jsonb_array_length(p.social_links), 0) > 0) AS f_social_links,
      (COALESCE(jsonb_array_length(p.page_config->'similar_pods'), 0) > 0) AS f_similar_pods,
      (pct.max_created_at IS NOT NULL) AS f_clips,
      (plt.max_created_at IS NOT NULL) AS f_deep_dives,
      p.updated_at AS parent_updated_at,
      pct.max_created_at AS clips_ts,
      plt.max_created_at AS links_ts
    FROM public.podcasts p
    JOIN tracked_podcast_ids tpi ON tpi.podcast_id = p.id
    LEFT JOIN podcast_clip_ts pct ON pct.podcast_id = p.id
    LEFT JOIN podcast_link_ts plt ON plt.podcast_id = p.id
  ),
  podcast_shaped AS (
    SELECT
      pr.page_id,
      pr.page_type,
      pr.name,
      pr.subtitle,
      pr.image_url,
      pr.href,
      jsonb_build_object(
        'categories',   pr.f_categories,
        'social_links', pr.f_social_links,
        'similar_pods', pr.f_similar_pods,
        'clips',        pr.f_clips,
        'deep_dives',   pr.f_deep_dives
      ) AS section_flags,
      (
        (pr.f_categories)::INT +
        (pr.f_social_links)::INT +
        (pr.f_similar_pods)::INT +
        (pr.f_clips)::INT +
        (pr.f_deep_dives)::INT
      ) AS sections_seeded,
      5 AS sections_total,
      GREATEST(
        CASE
          WHEN pr.f_categories OR pr.f_social_links OR pr.f_similar_pods
            THEN pr.parent_updated_at
        END,
        pr.clips_ts,
        pr.links_ts
      ) AS last_seeded_at
    FROM podcast_rows pr
  ),

  -- ========== NOMINATION / GUEST PAGES ==========
  nomination_keys AS (
    SELECT podcast_id, x_handle FROM public.podcast_nomination_metadata
    UNION
    SELECT podcast_id, speaker_x_handle AS x_handle FROM public.topics
      WHERE podcast_id IS NOT NULL AND speaker_x_handle IS NOT NULL
    UNION
    SELECT podcast_id, x_handle FROM public.nomination_updates
    UNION
    SELECT podcast_id, x_handle FROM public.nomination_catalysts
    UNION
    SELECT m.podcast_id, m.x_handle
      FROM public.podcast_embedded_media m
      WHERE m.show_on_nomination = TRUE
        AND m.podcast_id IS NOT NULL
        AND m.x_handle IS NOT NULL
  ),
  nomination_wtm AS (
    SELECT
      nm.podcast_id, nm.x_handle,
      (nm.why_this_matters IS NOT NULL AND LENGTH(TRIM(nm.why_this_matters)) > 0) AS has_wtm,
      nm.updated_at AS ts
    FROM public.podcast_nomination_metadata nm
  ),
  nomination_topics_ts AS (
    SELECT t.podcast_id, t.speaker_x_handle AS x_handle,
           MAX(t.created_at) AS ts
    FROM public.topics t
    WHERE t.podcast_id IS NOT NULL AND t.speaker_x_handle IS NOT NULL
    GROUP BY t.podcast_id, t.speaker_x_handle
  ),
  nomination_comments_ts AS (
    SELECT t.podcast_id, t.speaker_x_handle AS x_handle,
           MAX(tc.created_at) AS ts
    FROM public.topic_comments tc
    JOIN public.topics t ON t.id = tc.topic_id
    WHERE t.podcast_id IS NOT NULL AND t.speaker_x_handle IS NOT NULL
    GROUP BY t.podcast_id, t.speaker_x_handle
  ),
  nomination_updates_ts AS (
    SELECT u.podcast_id, u.x_handle,
           MAX(u.created_at) AS ts
    FROM public.nomination_updates u
    GROUP BY u.podcast_id, u.x_handle
  ),
  nomination_catalysts_ts AS (
    SELECT c.podcast_id, c.x_handle,
           MAX(c.created_at) AS ts
    FROM public.nomination_catalysts c
    GROUP BY c.podcast_id, c.x_handle
  ),
  nomination_rows AS (
    SELECT
      nk.podcast_id,
      nk.x_handle,
      COALESCE(
        NULLIF(TRIM(CONCAT_WS(' ', pr.first_name, pr.last_name)), ''),
        NULLIF(TRIM(CONCAT_WS(' ', rp.first_name, rp.last_name)), ''),
        pr.username,
        rp.x_handle,
        nk.x_handle
      )::TEXT AS display_name,
      COALESCE(pr.image_url, rp.image_url) AS image_url,
      p.name AS podcast_name,
      p.slug AS podcast_slug,
      (COALESCE(nw.has_wtm, FALSE)) AS f_wtm,
      (nt.ts IS NOT NULL) AS f_topics,
      (nc.ts IS NOT NULL) AS f_comments,
      (nu.ts IS NOT NULL) AS f_updates,
      (ncat.ts IS NOT NULL) AS f_catalysts,
      GREATEST(
        CASE WHEN COALESCE(nw.has_wtm, FALSE) THEN nw.ts END,
        nt.ts, nc.ts, nu.ts, ncat.ts
      ) AS last_seeded_at
    FROM nomination_keys nk
    JOIN public.podcasts p ON p.id = nk.podcast_id
    LEFT JOIN public.profiles pr          ON pr.x_handle = nk.x_handle
    LEFT JOIN public.reserved_profiles rp ON rp.x_handle = nk.x_handle
    LEFT JOIN nomination_wtm           nw   ON nw.podcast_id   = nk.podcast_id AND nw.x_handle   = nk.x_handle
    LEFT JOIN nomination_topics_ts     nt   ON nt.podcast_id   = nk.podcast_id AND nt.x_handle   = nk.x_handle
    LEFT JOIN nomination_comments_ts   nc   ON nc.podcast_id   = nk.podcast_id AND nc.x_handle   = nk.x_handle
    LEFT JOIN nomination_updates_ts    nu   ON nu.podcast_id   = nk.podcast_id AND nu.x_handle   = nk.x_handle
    LEFT JOIN nomination_catalysts_ts  ncat ON ncat.podcast_id = nk.podcast_id AND ncat.x_handle = nk.x_handle
  ),
  nomination_shaped AS (
    SELECT
      md5(nr.podcast_id::text || '::' || nr.x_handle)::uuid AS page_id,
      'nomination'::TEXT AS page_type,
      (nr.podcast_name || ' × ' || nr.display_name)::TEXT AS name,
      ('@' || REGEXP_REPLACE(nr.x_handle, '^@', ''))::TEXT AS subtitle,
      nr.image_url AS image_url,
      ('/podcasts/' || nr.podcast_slug || '/guests/' || REGEXP_REPLACE(nr.x_handle, '^@', ''))::TEXT AS href,
      jsonb_build_object(
        'why_this_matters', nr.f_wtm,
        'topics',           nr.f_topics,
        'comments',         nr.f_comments,
        'updates',          nr.f_updates,
        'catalysts',        nr.f_catalysts
      ) AS section_flags,
      (
        (nr.f_wtm)::INT + (nr.f_topics)::INT + (nr.f_comments)::INT +
        (nr.f_updates)::INT + (nr.f_catalysts)::INT
      ) AS sections_seeded,
      5 AS sections_total,
      nr.last_seeded_at
    FROM nomination_rows nr
  ),

  -- ========== SPEAKER PROFILES ==========
  speaker_media_ts AS (
    SELECT m.x_handle, MAX(m.created_at) AS ts
    FROM public.podcast_embedded_media m
    WHERE m.show_on_speaker = TRUE AND m.x_handle IS NOT NULL
    GROUP BY m.x_handle
  ),
  speaker_rows AS (
    SELECT
      pr.id AS page_id,
      'speaker'::TEXT AS page_type,
      (COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pr.first_name, pr.last_name)), ''), pr.username, pr.x_handle))::TEXT AS name,
      ('@' || REGEXP_REPLACE(COALESCE(pr.x_handle, pr.username, ''), '^@', ''))::TEXT AS subtitle,
      pr.image_url AS image_url,
      ('/' || COALESCE(pr.username, REGEXP_REPLACE(pr.x_handle, '^@', '')))::TEXT AS href,
      (pr.bio IS NOT NULL AND LENGTH(TRIM(pr.bio)) > 0) AS f_bio,
      (sm.ts IS NOT NULL) AS f_media,
      pr.updated_at AS parent_updated_at,
      sm.ts AS media_ts
    FROM public.profiles pr
    LEFT JOIN speaker_media_ts sm ON sm.x_handle = pr.x_handle
    WHERE (pr.bio IS NOT NULL AND LENGTH(TRIM(pr.bio)) > 0)
       OR sm.ts IS NOT NULL
  ),
  speaker_shaped AS (
    SELECT
      sr.page_id,
      sr.page_type,
      sr.name,
      sr.subtitle,
      sr.image_url,
      sr.href,
      jsonb_build_object(
        'bio',            sr.f_bio,
        'embedded_media', sr.f_media
      ) AS section_flags,
      ((sr.f_bio)::INT + (sr.f_media)::INT) AS sections_seeded,
      2 AS sections_total,
      GREATEST(
        CASE WHEN sr.f_bio THEN sr.parent_updated_at END,
        sr.media_ts
      ) AS last_seeded_at
    FROM speaker_rows sr
  ),

  -- ========== UNION & FILTER ==========
  all_rows AS (
    SELECT * FROM podcast_shaped    WHERE v_type IN ('all', 'podcast')
    UNION ALL
    SELECT * FROM nomination_shaped WHERE v_type IN ('all', 'nomination')
    UNION ALL
    SELECT * FROM speaker_shaped    WHERE v_type IN ('all', 'speaker')
  ),
  filtered AS (
    SELECT *
    FROM all_rows
    WHERE all_rows.sections_seeded > 0
      AND all_rows.last_seeded_at IS NOT NULL
      AND (
        v_search IS NULL
        OR LOWER(all_rows.name) LIKE v_search
        OR LOWER(all_rows.subtitle) LIKE v_search
      )
  )
  SELECT
    f.page_id,
    f.page_type,
    f.name,
    f.subtitle,
    f.image_url,
    f.href,
    f.section_flags,
    f.sections_seeded,
    f.sections_total,
    f.last_seeded_at,
    COUNT(*) OVER () AS total_count
  FROM filtered f
  ORDER BY f.last_seeded_at DESC NULLS LAST, f.page_type, f.name
  LIMIT GREATEST(1, LEAST(p_limit, 100))
  OFFSET GREATEST(0, p_offset);
END;
$$;

COMMENT ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT) IS
  'Admin Seeding Tracker: returns per-page section-seeded flags + last-seeded timestamp for podcasts (gated to >1 nomination), nominations, and speakers with at least one seeded section.';

REVOKE ALL ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT) TO service_role;

COMMIT;
