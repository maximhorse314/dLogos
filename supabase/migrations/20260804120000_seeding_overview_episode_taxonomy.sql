-- Add an 'episode_taxonomy' flag to PODCAST section_flags in get_admin_seeding_overview.
--
-- Drop-and-recreate (the established pattern for this function). Everything below is
-- byte-identical to 20260731150000_seeding_overview_nomination_tags.sql except:
--   1. New podcast_episode_tax_ts CTE (any episode of the show with a non-empty
--      categories array, plus MAX(updated_at) as the seeding timestamp)
--   2. f_episode_taxonomy + episode_tax_ts on podcast_rows, and its LEFT JOIN
--   3. New 'episode_taxonomy' key in podcast section_flags
--   4. f_episode_taxonomy added to sections_seeded; podcast sections_total 10 -> 11
--   5. episode_tax_ts added to the podcast last_seeded_at GREATEST(...) — without it a
--      podcast whose only seeded section is episode taxonomy would be dropped from the
--      tracker, since the final WHERE requires last_seeded_at IS NOT NULL
--
-- The flag is deliberately "ANY episode classified" rather than "all of them": the
-- section annotates a batch of recent episodes, so per-episode completeness is not a
-- property of the podcast page. Matches checkMissingPodcastSections' gate.
-- The nomination Seed/Manage modal now seeds podcast_nomination_metadata.tags via the
-- new nomination_tags section, previously untracked by the admin Seeding Tracker.
-- Drop-and-recreate; signature unchanged. Body copied verbatim from
-- 20260731130000_seeding_overview_speaker_categories.sql with these edits, nomination
-- side only:
--   1. has_tags added to the nomination_wtm CTE (it already aggregates the
--      podcast_nomination_metadata row that tags live on, so no new join is needed)
--   2. f_tags added to nomination_rows
--
-- No change to last_seeded_at: tags share the podcast_nomination_metadata row whose
-- updated_at nomination_wtm already contributes via nw.ts, so a tags-only write is
-- already reflected there.
--
-- NOTE the nomination surface is TAGS ONLY — its categories are derived on read from
-- podcast ∩ guest and never stored, so there is deliberately no nomination categories
-- flag to track.

BEGIN;

DROP FUNCTION IF EXISTS public.get_admin_seeding_overview(TEXT, TEXT, INT, INT, TEXT);

CREATE OR REPLACE FUNCTION public.get_admin_seeding_overview(
  p_type   TEXT DEFAULT 'all',
  p_search TEXT DEFAULT NULL,
  p_limit  INT  DEFAULT 50,
  p_offset INT  DEFAULT 0,
  p_sort   TEXT DEFAULT 'recency_desc'
)
RETURNS TABLE (
  page_id            UUID,
  page_type          TEXT,
  name               TEXT,
  subtitle           TEXT,
  image_url          TEXT,
  href               TEXT,
  section_flags      JSONB,
  sections_seeded    INT,
  sections_total     INT,
  last_seeded_at     TIMESTAMPTZ,
  nominations_count  INT,
  total_count        BIGINT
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
  v_sort TEXT := CASE
    WHEN LOWER(COALESCE(p_sort, '')) IN ('recency_desc', 'recency_asc', 'seeded_desc', 'seeded_asc')
      THEN LOWER(p_sort)
    ELSE 'recency_desc'
  END;
BEGIN
  RETURN QUERY
  WITH
  -- ========== PODCAST PAGES ==========
  tracked_podcast_ids AS (
    SELECT ns.podcast_id, COUNT(*)::INT AS nominations_count
    FROM public.nomination_signatures ns
    WHERE ns.podcast_id IS NOT NULL
    GROUP BY ns.podcast_id
    HAVING COUNT(*) > 1
  ),
  podcast_clip_ts AS (
    SELECT m.podcast_id, MAX(m.created_at) AS max_created_at
    FROM public.podcast_embedded_media m
    WHERE m.show_on_podcast = TRUE AND m.asset_type = 'media' AND m.podcast_id IS NOT NULL
    GROUP BY m.podcast_id
  ),
  podcast_link_ts AS (
    SELECT m.podcast_id, MAX(m.created_at) AS max_created_at
    FROM public.podcast_embedded_media m
    WHERE m.show_on_podcast = TRUE AND m.asset_type = 'link' AND m.podcast_id IS NOT NULL
    GROUP BY m.podcast_id
  ),
  -- Podcast-level AI topics (no nominee: speaker_x_handle NULL).
  podcast_topics_ts AS (
    SELECT t.podcast_id, MAX(t.created_at) AS max_created_at
    FROM public.topics t
    WHERE t.podcast_id IS NOT NULL AND t.source = 'ai' AND t.speaker_x_handle IS NULL
    GROUP BY t.podcast_id
  ),
  -- Per-episode taxonomy (episodes.categories). The page-level flag is "ANY episode
  -- of this show is classified" — the section annotates a batch of recent episodes, so
  -- per-episode completeness is not a property of the podcast page. updated_at is the
  -- seeding timestamp (episodes has an update trigger); date_published is the air date
  -- and would be wrong here.
  podcast_episode_tax_ts AS (
    SELECT e.podcast_id, MAX(e.updated_at) AS max_updated_at
    FROM public.episodes e
    WHERE e.podcast_id IS NOT NULL
      AND COALESCE(array_length(e.categories, 1), 0) > 0
    GROUP BY e.podcast_id
  ),
  podcast_rows AS (
    SELECT
      p.id AS page_id,
      'podcast'::TEXT AS page_type,
      p.name AS name,
      COALESCE(p.slug, '')::TEXT AS subtitle,
      p.image_url AS image_url,
      ('/podcasts/' || p.slug)::TEXT AS href,
      tpi.nominations_count AS nominations_count,
      (p.description IS NOT NULL AND LENGTH(TRIM(p.description)) > 0) AS f_description,
      (COALESCE(array_length(p.categories, 1), 0) > 0) AS f_categories,
      (
        (p.host_x_handle IS NOT NULL AND LENGTH(TRIM(p.host_x_handle)) > 0)
        OR COALESCE(jsonb_array_length(p.page_config->'additional_hosts'), 0) > 0
      ) AS f_hosts,
      (COALESCE(jsonb_array_length(p.social_links), 0) > 0) AS f_social_links,
      (COALESCE(jsonb_array_length(p.page_config->'similar_pods'), 0) > 0) AS f_similar_pods,
      (COALESCE(jsonb_array_length(p.page_config->'featured_episode_guids'), 0) > 0) AS f_featured_episode,
      (p.newest_episode_pub_at IS NOT NULL) AS f_latest_episode,
      (pct.max_created_at IS NOT NULL) AS f_clips,
      (plt.max_created_at IS NOT NULL) AS f_deep_dives,
      (ptt.max_created_at IS NOT NULL) AS f_topics,
      (pet.max_updated_at IS NOT NULL) AS f_episode_taxonomy,
      p.updated_at AS parent_updated_at,
      pct.max_created_at AS clips_ts,
      plt.max_created_at AS links_ts,
      ptt.max_created_at AS topics_ts,
      pet.max_updated_at AS episode_tax_ts
    FROM public.podcasts p
    JOIN tracked_podcast_ids tpi ON tpi.podcast_id = p.id
    LEFT JOIN podcast_clip_ts pct ON pct.podcast_id = p.id
    LEFT JOIN podcast_link_ts plt ON plt.podcast_id = p.id
    LEFT JOIN podcast_topics_ts ptt ON ptt.podcast_id = p.id
    LEFT JOIN podcast_episode_tax_ts pet ON pet.podcast_id = p.id
  ),
  podcast_shaped AS (
    SELECT
      pr.page_id,
      pr.page_type,
      pr.name,
      pr.subtitle,
      pr.image_url,
      pr.href,
      pr.nominations_count,
      jsonb_build_object(
        'description',       pr.f_description,
        'categories',        pr.f_categories,
        'hosts',             pr.f_hosts,
        'social_links',      pr.f_social_links,
        'similar_pods',      pr.f_similar_pods,
        'topics_questions',  pr.f_topics,
        'episode_taxonomy',  pr.f_episode_taxonomy,
        'featured_episode',  pr.f_featured_episode,
        'latest_episode',    pr.f_latest_episode,
        'clips',             pr.f_clips,
        'deep_dives',        pr.f_deep_dives
      ) AS section_flags,
      (
        (pr.f_description)::INT +
        (pr.f_categories)::INT +
        (pr.f_hosts)::INT +
        (pr.f_social_links)::INT +
        (pr.f_similar_pods)::INT +
        (pr.f_topics)::INT +
        (pr.f_episode_taxonomy)::INT +
        (pr.f_featured_episode)::INT +
        (pr.f_latest_episode)::INT +
        (pr.f_clips)::INT +
        (pr.f_deep_dives)::INT
      ) AS sections_seeded,
      11 AS sections_total,
      GREATEST(
        CASE
          WHEN pr.f_description OR pr.f_categories OR pr.f_hosts
            OR pr.f_social_links OR pr.f_similar_pods
            OR pr.f_featured_episode
            THEN pr.parent_updated_at
        END,
        pr.clips_ts,
        pr.links_ts,
        pr.topics_ts,
        pr.episode_tax_ts
      ) AS last_seeded_at
    FROM podcast_rows pr
  ),

  -- ========== NOMINATION / GUEST PAGES ==========
  nomination_keys AS (
    SELECT podcast_id, LOWER(REPLACE(x_handle, '@', '')) AS x_handle
      FROM public.podcast_nomination_metadata
      WHERE podcast_id IS NOT NULL AND x_handle IS NOT NULL
    UNION
    SELECT podcast_id, LOWER(REPLACE(speaker_x_handle, '@', '')) AS x_handle
      FROM public.topics
      WHERE podcast_id IS NOT NULL AND speaker_x_handle IS NOT NULL
    UNION
    SELECT podcast_id, LOWER(REPLACE(x_handle, '@', '')) AS x_handle
      FROM public.nomination_updates
      WHERE podcast_id IS NOT NULL AND x_handle IS NOT NULL
    UNION
    SELECT podcast_id, LOWER(REPLACE(x_handle, '@', '')) AS x_handle
      FROM public.nomination_catalysts
      WHERE podcast_id IS NOT NULL AND x_handle IS NOT NULL
    UNION
    SELECT podcast_id, LOWER(REPLACE(x_handle, '@', '')) AS x_handle
      FROM public.podcast_embedded_media
      WHERE show_on_nomination = TRUE AND podcast_id IS NOT NULL AND x_handle IS NOT NULL
  ),
  nomination_wtm AS (
    SELECT
      nm.podcast_id,
      LOWER(REPLACE(nm.x_handle, '@', '')) AS x_handle,
      BOOL_OR(nm.why_this_matters IS NOT NULL AND LENGTH(TRIM(nm.why_this_matters)) > 0) AS has_wtm,
      BOOL_OR(COALESCE(array_length(nm.tags, 1), 0) > 0) AS has_tags,
      MAX(nm.updated_at) AS ts
    FROM public.podcast_nomination_metadata nm
    WHERE nm.podcast_id IS NOT NULL AND nm.x_handle IS NOT NULL
    GROUP BY nm.podcast_id, LOWER(REPLACE(nm.x_handle, '@', ''))
  ),
  nomination_topics_ts AS (
    SELECT
      t.podcast_id,
      LOWER(REPLACE(t.speaker_x_handle, '@', '')) AS x_handle,
      MAX(t.created_at) AS ts
    FROM public.topics t
    WHERE t.podcast_id IS NOT NULL AND t.speaker_x_handle IS NOT NULL
      AND LOWER(TRIM(COALESCE(t.title, ''))) <> 'what people are saying'
    GROUP BY t.podcast_id, LOWER(REPLACE(t.speaker_x_handle, '@', ''))
  ),
  nomination_comments_ts AS (
    SELECT
      t.podcast_id,
      LOWER(REPLACE(t.speaker_x_handle, '@', '')) AS x_handle,
      MAX(tc.created_at) AS ts
    FROM public.topic_comments tc
    JOIN public.topics t ON t.id = tc.topic_id
    WHERE t.podcast_id IS NOT NULL AND t.speaker_x_handle IS NOT NULL
    GROUP BY t.podcast_id, LOWER(REPLACE(t.speaker_x_handle, '@', ''))
  ),
  nomination_wpas_ts AS (
    SELECT podcast_id, x_handle, MAX(ts) AS ts FROM (
      SELECT
        t.podcast_id,
        LOWER(REPLACE(t.speaker_x_handle, '@', '')) AS x_handle,
        MAX(tc.created_at) AS ts
      FROM public.topic_comments tc
      JOIN public.topics t ON t.id = tc.topic_id
      WHERE t.podcast_id IS NOT NULL AND t.speaker_x_handle IS NOT NULL
        AND LOWER(TRIM(t.title)) = 'what people are saying'
      GROUP BY t.podcast_id, LOWER(REPLACE(t.speaker_x_handle, '@', ''))
      UNION ALL
      SELECT
        m.podcast_id,
        LOWER(REPLACE(m.x_handle, '@', '')) AS x_handle,
        MAX(m.created_at) AS ts
      FROM public.podcast_embedded_media m
      WHERE m.show_on_nomination = TRUE
        AND m.podcast_id IS NOT NULL
        AND m.x_handle IS NOT NULL
      GROUP BY m.podcast_id, LOWER(REPLACE(m.x_handle, '@', ''))
    ) sub
    GROUP BY podcast_id, x_handle
  ),
  nomination_updates_ts AS (
    SELECT
      u.podcast_id,
      LOWER(REPLACE(u.x_handle, '@', '')) AS x_handle,
      MAX(u.created_at) AS ts
    FROM public.nomination_updates u
    WHERE u.podcast_id IS NOT NULL AND u.x_handle IS NOT NULL
    GROUP BY u.podcast_id, LOWER(REPLACE(u.x_handle, '@', ''))
  ),
  nomination_catalysts_ts AS (
    SELECT
      c.podcast_id,
      LOWER(REPLACE(c.x_handle, '@', '')) AS x_handle,
      MAX(c.created_at) AS ts
    FROM public.nomination_catalysts c
    WHERE c.podcast_id IS NOT NULL AND c.x_handle IS NOT NULL
    GROUP BY c.podcast_id, LOWER(REPLACE(c.x_handle, '@', ''))
  ),
  nom_custom_share_ts AS (
    SELECT podcast_id, LOWER(REPLACE(x_handle, '@', '')) AS h, MAX(created_at) AS ts
    FROM public.nomination_custom_share_templates
    GROUP BY 1, 2
  ),
  nom_sponsor_ts AS (
    SELECT podcast_id, LOWER(REPLACE(x_handle, '@', '')) AS h, MAX(created_at) AS ts
    FROM public.nomination_sponsors
    GROUP BY 1, 2
  ),
  nomination_rows AS (
    SELECT
      nk.podcast_id,
      nk.x_handle,
      COALESCE(
        NULLIF(TRIM(CONCAT_WS(' ', pr.first_name, pr.last_name)), ''),
        NULLIF(TRIM(CONCAT_WS(' ', rp.first_name, rp.last_name)), ''),
        pr.username,
        nk.x_handle
      )::TEXT AS display_name,
      COALESCE(pr.image_url, rp.image_url) AS image_url,
      p.name AS podcast_name,
      p.slug AS podcast_slug,
      (COALESCE(nw.has_wtm, FALSE)) AS f_wtm,
      (COALESCE(nw.has_tags, FALSE)) AS f_tags,
      (nt.ts IS NOT NULL) AS f_topics,
      (nc.ts IS NOT NULL) AS f_comments,
      (nwpas.ts IS NOT NULL) AS f_wpas,
      (nu.ts IS NOT NULL) AS f_updates,
      (ncat.ts IS NOT NULL) AS f_catalysts,
      (
        EXISTS (
          SELECT 1 FROM public.nomination_custom_share_templates t
          WHERE t.podcast_id = nk.podcast_id
            AND LOWER(REPLACE(t.x_handle, '@', '')) = nk.x_handle
        )
      ) AS f_custom_share_templates,
      (
        EXISTS (
          SELECT 1 FROM public.nomination_sponsors s
          WHERE s.podcast_id = nk.podcast_id
            AND LOWER(REPLACE(s.x_handle, '@', '')) = nk.x_handle
        )
      ) AS f_sponsor,
      GREATEST(
        CASE WHEN COALESCE(nw.has_wtm, FALSE) THEN nw.ts END,
        nt.ts, nc.ts, nwpas.ts, nu.ts, ncat.ts,
        nom_custom_share_ts.ts, nom_sponsor_ts.ts
      ) AS last_seeded_at
    FROM nomination_keys nk
    JOIN public.podcasts p ON p.id = nk.podcast_id
    LEFT JOIN public.profiles pr
      ON LOWER(REPLACE(pr.x_handle, '@', '')) = nk.x_handle
    LEFT JOIN public.reserved_profiles rp
      ON LOWER(REPLACE(rp.x_handle, '@', '')) = nk.x_handle
    LEFT JOIN nomination_wtm          nw    ON nw.podcast_id    = nk.podcast_id AND nw.x_handle    = nk.x_handle
    LEFT JOIN nomination_topics_ts    nt    ON nt.podcast_id    = nk.podcast_id AND nt.x_handle    = nk.x_handle
    LEFT JOIN nomination_comments_ts  nc    ON nc.podcast_id    = nk.podcast_id AND nc.x_handle    = nk.x_handle
    LEFT JOIN nomination_wpas_ts      nwpas ON nwpas.podcast_id = nk.podcast_id AND nwpas.x_handle = nk.x_handle
    LEFT JOIN nomination_updates_ts   nu    ON nu.podcast_id    = nk.podcast_id AND nu.x_handle    = nk.x_handle
    LEFT JOIN nomination_catalysts_ts ncat  ON ncat.podcast_id  = nk.podcast_id AND ncat.x_handle  = nk.x_handle
    LEFT JOIN nom_custom_share_ts
      ON nom_custom_share_ts.podcast_id = nk.podcast_id
      AND nom_custom_share_ts.h = nk.x_handle
    LEFT JOIN nom_sponsor_ts
      ON nom_sponsor_ts.podcast_id = nk.podcast_id
      AND nom_sponsor_ts.h = nk.x_handle
  ),
  nomination_shaped AS (
    SELECT
      md5(nr.podcast_id::text || '::' || nr.x_handle)::uuid AS page_id,
      'nomination'::TEXT AS page_type,
      (nr.podcast_name || ' x ' || nr.display_name)::TEXT AS name,
      ('@' || nr.x_handle)::TEXT AS subtitle,
      nr.image_url AS image_url,
      ('/podcasts/' || nr.podcast_slug || '/guests/' || nr.x_handle)::TEXT AS href,
      NULL::INT AS nominations_count,
      jsonb_build_object(
        'why_this_matters',       nr.f_wtm,
        'tags',                   nr.f_tags,
        'topics',                 nr.f_topics,
        'comments',               nr.f_comments,
        'what_people_are_saying', nr.f_wpas,
        'updates',                nr.f_updates,
        'catalysts',              nr.f_catalysts,
        'custom_share_templates', nr.f_custom_share_templates,
        'sponsor',                nr.f_sponsor
      ) AS section_flags,
      (
        (nr.f_wtm)::INT + (nr.f_tags)::INT + (nr.f_topics)::INT + (nr.f_comments)::INT +
        (nr.f_wpas)::INT + (nr.f_updates)::INT + (nr.f_catalysts)::INT +
        (nr.f_custom_share_templates)::INT + (nr.f_sponsor)::INT
      ) AS sections_seeded,
      9 AS sections_total,
      nr.last_seeded_at
    FROM nomination_rows nr
  ),

  -- ========== SPEAKER PROFILES ==========
  speaker_media_ts AS (
    SELECT LOWER(REPLACE(m.x_handle, '@', '')) AS x_handle, MAX(m.created_at) AS ts
    FROM public.podcast_embedded_media m
    WHERE m.show_on_speaker = TRUE AND m.x_handle IS NOT NULL
    GROUP BY LOWER(REPLACE(m.x_handle, '@', ''))
  ),
  speaker_rows AS (
    SELECT
      pr.id AS page_id,
      'speaker'::TEXT AS page_type,
      (COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pr.first_name, pr.last_name)), ''), pr.username, pr.x_handle))::TEXT AS name,
      ('@' || LOWER(REPLACE(COALESCE(pr.x_handle, pr.username, ''), '@', '')))::TEXT AS subtitle,
      pr.image_url AS image_url,
      ('/' || COALESCE(pr.username, LOWER(REPLACE(pr.x_handle, '@', ''))))::TEXT AS href,
      (pr.bio IS NOT NULL AND LENGTH(TRIM(pr.bio)) > 0) AS f_bio,
      (COALESCE(array_length(pr.categories, 1), 0) > 0) AS f_categories,
      (COALESCE(jsonb_array_length(pr.social_links), 0) > 0) AS f_socials,
      (sm.ts IS NOT NULL) AS f_media,
      pr.updated_at AS parent_updated_at,
      sm.ts AS media_ts
    FROM public.profiles pr
    LEFT JOIN speaker_media_ts sm
      ON sm.x_handle = LOWER(REPLACE(pr.x_handle, '@', ''))
    WHERE (pr.bio IS NOT NULL AND LENGTH(TRIM(pr.bio)) > 0)
      OR COALESCE(array_length(pr.categories, 1), 0) > 0
      OR COALESCE(jsonb_array_length(pr.social_links), 0) > 0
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
      NULL::INT AS nominations_count,
      jsonb_build_object(
        'bio',            sr.f_bio,
        'categories',     sr.f_categories,
        'socials',        sr.f_socials,
        'embedded_media', sr.f_media
      ) AS section_flags,
      ((sr.f_bio)::INT + (sr.f_categories)::INT + (sr.f_socials)::INT + (sr.f_media)::INT) AS sections_seeded,
      4 AS sections_total,
      GREATEST(
        CASE WHEN sr.f_bio OR sr.f_categories OR sr.f_socials THEN sr.parent_updated_at END,
        sr.media_ts
      ) AS last_seeded_at
    FROM speaker_rows sr
  ),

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
    f.nominations_count,
    COUNT(*) OVER () AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN v_sort = 'recency_desc' THEN f.last_seeded_at END DESC NULLS LAST,
    CASE WHEN v_sort = 'recency_asc'  THEN f.last_seeded_at END ASC  NULLS LAST,
    CASE WHEN v_sort = 'seeded_desc'  THEN f.sections_seeded END DESC NULLS LAST,
    CASE WHEN v_sort = 'seeded_asc'   THEN f.sections_seeded END ASC  NULLS LAST,
    f.page_type, f.name
  LIMIT GREATEST(1, LEAST(p_limit, 100))
  OFFSET GREATEST(0, p_offset);
END;
$$;

COMMENT ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT, TEXT) IS
  'Admin Seeding Tracker: per-page section flags + last-seeded timestamp + podcast nominations_count. Podcasts also track podcast-level AI topics (topics_questions). WPAS counts AI-seeded pinned-topic comments OR nomination-scoped embedded media. Nominations also track custom share template uploads and sponsor attachments. Speakers also track profiles.social_links (socials).';

REVOKE ALL ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT, TEXT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT, TEXT) TO service_role;

COMMIT;
