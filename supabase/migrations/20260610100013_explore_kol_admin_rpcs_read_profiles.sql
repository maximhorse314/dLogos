-- Migration: Explore, campaign, KOL, and admin RPCs read profiles (Phase 6 of reserved_profiles consolidation)
--
-- Functions recreated here:
--   1. get_admin_seeding_overview  (was: 20260529000001_seeding_overview_sponsors.sql)
--      Change: nomination_rows LEFT JOIN reserved_profiles rp removed; display_name
--      and image_url fall back to profiles pr only (already joined). Drop-and-recreate
--      pattern as prescribed by CLAUDE.md.
--
--   2. get_campaign_speakers  (was: 20260109030000_fix_campaign_rpc_has_voted.sql)
--      Change: LEFT JOIN reserved_profiles rp ON s.x_handle = rp.x_handle →
--      LEFT JOIN profiles rp ON LOWER(REPLACE(s.x_handle,'@','')) = LOWER(REPLACE(rp.x_handle,'@',''))
--      (defensive LOWER/REPLACE — campaign_speakers.x_handle has no CHECK constraint).
--
--   3. get_campaign_recent_activity  (was: 20260112000000_add_campaign_recent_activity_rpc.sql)
--      Change: LEFT JOIN reserved_profiles rp ON sp.x_handle = rp.x_handle →
--      LEFT JOIN profiles rp ON LOWER(REPLACE(sp.x_handle,'@','')) = LOWER(REPLACE(rp.x_handle,'@',''))
--
--   4. get_favorite_speakers_by_profile  (was: 20250723213657_refine_profiles_speakers_activity.sql)
--      Change: JOIN reserved_profiles rp ON sf.x_handle = rp.x_handle →
--      LEFT JOIN profiles rp ON LOWER(REPLACE(sf.x_handle,'@','')) = LOWER(REPLACE(rp.x_handle,'@',''))
--      (switched to LEFT JOIN — favorites should survive even if profile row is temporarily absent).
--
--   5. get_global_metrics  (was: 20260517000000_fix_get_global_metrics_perf.sql)
--      Change: COUNT(*) FROM reserved_profiles →
--      COUNT(*) FROM profiles WHERE (profile_type = 'reserved' OR node_type = 'kol')
--      Matches the app-side discovery-filter convention established in this branch.
--
-- Functions confirmed DEAD (not in pg_proc — excluded intentionally):
--   get_kol_activity_metrics       — not present in local Supabase
--   get_kols_list                  — not present in local Supabase
--   get_kol_by_x_handle            — not present in local Supabase
--   get_nominated_podcasts_by_x_handle — not present in local Supabase
--
-- Return shapes: byte-identical to previous definitions (no column additions).
-- GRANTs: preserved per proacl snapshot taken 2026-06-10.
-- SECURITY settings: preserved (prosecdef/proconfig per pg_proc snapshot).

-- ============================================================================
-- 1. get_admin_seeding_overview
--    Source: 20260529000001_seeding_overview_sponsors.sql
--    Change: nomination_rows — removed LEFT JOIN reserved_profiles rp; updated
--            COALESCE(pr.image_url, rp.image_url) → pr.image_url; and
--            display_name COALESCE drops the rp fallback.
--    Pattern: DROP IF EXISTS + CREATE OR REPLACE (drop-and-recreate per CLAUDE.md)
-- ============================================================================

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
      pr.nominations_count,
      jsonb_build_object(
        'description',       pr.f_description,
        'categories',        pr.f_categories,
        'hosts',             pr.f_hosts,
        'social_links',      pr.f_social_links,
        'similar_pods',      pr.f_similar_pods,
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
        (pr.f_featured_episode)::INT +
        (pr.f_latest_episode)::INT +
        (pr.f_clips)::INT +
        (pr.f_deep_dives)::INT
      ) AS sections_seeded,
      9 AS sections_total,
      GREATEST(
        CASE
          WHEN pr.f_description OR pr.f_categories OR pr.f_hosts
            OR pr.f_social_links OR pr.f_similar_pods
            OR pr.f_featured_episode
            THEN pr.parent_updated_at
        END,
        pr.clips_ts,
        pr.links_ts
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
        pr.username,
        nk.x_handle
      )::TEXT AS display_name,
      pr.image_url AS image_url,
      p.name AS podcast_name,
      p.slug AS podcast_slug,
      (COALESCE(nw.has_wtm, FALSE)) AS f_wtm,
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
        'topics',                 nr.f_topics,
        'comments',               nr.f_comments,
        'what_people_are_saying', nr.f_wpas,
        'updates',                nr.f_updates,
        'catalysts',              nr.f_catalysts,
        'custom_share_templates', nr.f_custom_share_templates,
        'sponsor',                nr.f_sponsor
      ) AS section_flags,
      (
        (nr.f_wtm)::INT + (nr.f_topics)::INT + (nr.f_comments)::INT +
        (nr.f_wpas)::INT + (nr.f_updates)::INT + (nr.f_catalysts)::INT +
        (nr.f_custom_share_templates)::INT + (nr.f_sponsor)::INT
      ) AS sections_seeded,
      8 AS sections_total,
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
      (sm.ts IS NOT NULL) AS f_media,
      pr.updated_at AS parent_updated_at,
      sm.ts AS media_ts
    FROM public.profiles pr
    LEFT JOIN speaker_media_ts sm
      ON sm.x_handle = LOWER(REPLACE(pr.x_handle, '@', ''))
    -- scope to speaker profiles: without this, any regular user with a bio
    -- would surface as a "speaker page" in the admin seeding tracker
    WHERE (pr.profile_type = 'reserved' OR pr.node_type = 'kol')
      AND ((pr.bio IS NOT NULL AND LENGTH(TRIM(pr.bio)) > 0) OR sm.ts IS NOT NULL)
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
  'Admin Seeding Tracker: per-page section flags + last-seeded timestamp + podcast nominations_count. WPAS counts AI-seeded pinned-topic comments OR nomination-scoped embedded media. Nominations also track custom share template uploads and sponsor attachments.';

REVOKE ALL ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT, TEXT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_seeding_overview(TEXT, TEXT, INT, INT, TEXT) TO service_role;

COMMIT;

-- ============================================================================
-- 2. get_campaign_speakers
--    Source: 20260109030000_fix_campaign_rpc_has_voted.sql (the live version,
--            confirmed via pg_proc prosrc — uses EXISTS (...)::BOOLEAN for has_voted)
--    Change: LEFT JOIN reserved_profiles rp ON s.x_handle = rp.x_handle →
--            LEFT JOIN profiles rp ON LOWER(REPLACE(s.x_handle,'@','')) = LOWER(REPLACE(rp.x_handle,'@',''))
--            Defensive normalization: campaign_speakers.x_handle has no CHECK constraint.
-- ============================================================================

DROP FUNCTION IF EXISTS get_campaign_speakers(UUID);
DROP FUNCTION IF EXISTS get_campaign_speakers(UUID, UUID);
DROP FUNCTION IF EXISTS get_campaign_speakers(UUID, UUID, UUID);

CREATE OR REPLACE FUNCTION get_campaign_speakers(
    p_campaign_id UUID,
    p_signature_id UUID DEFAULT NULL,
    p_anonymous_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    campaign_id UUID,
    profile_id UUID,
    x_handle TEXT,
    display_name TEXT,
    title TEXT,
    bio TEXT,
    image_url TEXT,
    is_featured BOOLEAN,
    vote_count BIGINT,
    created_at TIMESTAMP WITH TIME ZONE,
    has_voted BOOLEAN,
    nominator_name TEXT,
    voters JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        s.id,
        s.campaign_id,
        s.profile_id,
        COALESCE(s.x_handle, rp.x_handle)::TEXT as x_handle,
        COALESCE(s.display_name, CONCAT(rp.first_name, ' ', rp.last_name))::TEXT as display_name,
        s.title,
        COALESCE(s.bio, rp.bio)::TEXT as bio,
        COALESCE(s.image_url, rp.image_url)::TEXT as image_url,
        s.is_featured,
        (SELECT COUNT(*) FROM campaign_speaker_votes v WHERE v.campaign_speaker_id = s.id)::BIGINT as vote_count,
        s.created_at,
        -- Check if user has voted (by signature_id OR anonymous_id)
        (EXISTS (
            SELECT 1 FROM campaign_speaker_votes v
            WHERE v.campaign_speaker_id = s.id
            AND (
                (p_signature_id IS NOT NULL AND v.signature_id = p_signature_id)
                OR (p_anonymous_id IS NOT NULL AND v.anonymous_id = p_anonymous_id)
            )
        ))::BOOLEAN as has_voted,
        -- Nominator name from profiles (who created/nominated the speaker)
        (SELECT CONCAT(p.first_name, ' ', LEFT(p.last_name, 1), '.')
         FROM profiles p
         WHERE p.id = s.created_by)::TEXT as nominator_name,
        -- Voters array (top 10)
        (SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'name', COALESCE(cs.display_name, CONCAT(cs.first_name, ' ', LEFT(cs.last_name, 1), '.')),
                    'voted_at', v.created_at
                )
                ORDER BY v.created_at DESC
            ) FILTER (WHERE cs.id IS NOT NULL),
            '[]'::jsonb
        )
        FROM (
            SELECT * FROM campaign_speaker_votes
            WHERE campaign_speaker_id = s.id
            ORDER BY created_at DESC
            LIMIT 10
        ) v
        LEFT JOIN campaign_signatures cs ON v.signature_id = cs.id
        ) as voters
    FROM campaign_speakers s
    LEFT JOIN profiles rp
        ON LOWER(REPLACE(s.x_handle, '@', '')) = LOWER(REPLACE(rp.x_handle, '@', ''))
    WHERE s.campaign_id = p_campaign_id
    ORDER BY s.is_featured DESC, vote_count DESC, s.created_at ASC;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION get_campaign_speakers(UUID, UUID, UUID) TO anon, authenticated, service_role;

-- ============================================================================
-- 3. get_campaign_recent_activity
--    Source: 20260112000000_add_campaign_recent_activity_rpc.sql
--    Change: LEFT JOIN reserved_profiles rp ON sp.x_handle = rp.x_handle →
--            LEFT JOIN profiles rp ON LOWER(REPLACE(sp.x_handle,'@','')) = LOWER(REPLACE(rp.x_handle,'@',''))
--            Defensive normalization preserved.
-- ============================================================================

DROP FUNCTION IF EXISTS get_campaign_recent_activity(UUID, INTEGER);

CREATE OR REPLACE FUNCTION get_campaign_recent_activity(
    p_campaign_id UUID,
    p_limit INTEGER DEFAULT 30
)
RETURNS TABLE (
    id UUID,
    activity_type TEXT,
    actor_name TEXT,
    actor_image_url TEXT,
    target_name TEXT,
    target_image_url TEXT,
    comment TEXT,
    video_playback_id TEXT,
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY

    -- Videos (highest priority)
    SELECT
        cv.id,
        'video'::TEXT as activity_type,
        COALESCE(cs.display_name, 'Supporter')::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        NULL::TEXT as target_name,
        NULL::TEXT as target_image_url,
        NULL::TEXT as comment,
        cv.mux_playback_id::TEXT as video_playback_id,
        cv.created_at
    FROM campaign_videos cv
    LEFT JOIN campaign_signatures cs ON cv.signature_id = cs.id
    LEFT JOIN profiles p ON cv.signer_id = p.id
    WHERE cv.campaign_id = p_campaign_id
        AND cv.status = 'ready'
        AND cv.moderation_status = 'approved'
        AND cv.mux_playback_id IS NOT NULL

    UNION ALL

    -- Signatures with comments (second priority)
    SELECT
        cs.id,
        'comment'::TEXT as activity_type,
        COALESCE(cs.display_name, 'Anonymous')::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        NULL::TEXT as target_name,
        NULL::TEXT as target_image_url,
        cs.comment::TEXT,
        NULL::TEXT as video_playback_id,
        cs.created_at
    FROM campaign_signatures cs
    LEFT JOIN profiles p ON cs.signer_id = p.id
    WHERE cs.campaign_id = p_campaign_id
        AND cs.is_public = true
        AND cs.comment IS NOT NULL

    UNION ALL

    -- Speaker votes (third priority)
    SELECT
        sv.id,
        'speaker_vote'::TEXT as activity_type,
        COALESCE(
            cs.display_name,
            CONCAT(cs.first_name, ' ', LEFT(cs.last_name, 1), '.'),
            'Supporter'
        )::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        COALESCE(sp.display_name, CONCAT(rp.first_name, ' ', rp.last_name))::TEXT as target_name,
        COALESCE(sp.image_url, rp.image_url)::TEXT as target_image_url,
        NULL::TEXT as comment,
        NULL::TEXT as video_playback_id,
        sv.created_at
    FROM campaign_speaker_votes sv
    JOIN campaign_speakers sp ON sv.campaign_speaker_id = sp.id
    LEFT JOIN profiles rp
        ON LOWER(REPLACE(sp.x_handle, '@', '')) = LOWER(REPLACE(rp.x_handle, '@', ''))
    LEFT JOIN campaign_signatures cs ON sv.signature_id = cs.id
    LEFT JOIN profiles p ON cs.signer_id = p.id
    WHERE sp.campaign_id = p_campaign_id

    UNION ALL

    -- Podcast votes (fourth priority)
    SELECT
        pv.id,
        'podcast_vote'::TEXT as activity_type,
        COALESCE(
            cs.display_name,
            CONCAT(cs.first_name, ' ', LEFT(cs.last_name, 1), '.'),
            'Supporter'
        )::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        pod.name::TEXT as target_name,
        pod.image_url::TEXT as target_image_url,
        NULL::TEXT as comment,
        NULL::TEXT as video_playback_id,
        pv.created_at
    FROM campaign_podcast_votes pv
    JOIN campaign_podcast_nominations pn ON pv.nomination_id = pn.id
    JOIN podcasts pod ON pn.podcast_id = pod.id
    LEFT JOIN campaign_signatures cs ON pv.signature_id = cs.id
    LEFT JOIN profiles p ON cs.signer_id = p.id
    WHERE pn.campaign_id = p_campaign_id

    UNION ALL

    -- Plain signatures (lowest priority)
    SELECT
        cs.id,
        'signature'::TEXT as activity_type,
        COALESCE(cs.display_name, 'Anonymous')::TEXT as actor_name,
        p.image_url::TEXT as actor_image_url,
        NULL::TEXT as target_name,
        NULL::TEXT as target_image_url,
        NULL::TEXT as comment,
        NULL::TEXT as video_playback_id,
        cs.created_at
    FROM campaign_signatures cs
    LEFT JOIN profiles p ON cs.signer_id = p.id
    WHERE cs.campaign_id = p_campaign_id
        AND cs.is_public = true
        AND cs.comment IS NULL

    ORDER BY created_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION get_campaign_recent_activity(UUID, INTEGER) TO anon, authenticated, service_role;

-- ============================================================================
-- 4. get_favorite_speakers_by_profile
--    Source: 20250723213657_refine_profiles_speakers_activity.sql
--    Change: JOIN reserved_profiles rp ON sf.x_handle = rp.x_handle →
--            LEFT JOIN profiles rp ON LOWER(REPLACE(sf.x_handle,'@','')) = LOWER(REPLACE(rp.x_handle,'@',''))
--            Switched to LEFT JOIN: favorites must survive even if the profile row
--            is temporarily absent (defensive for the migration window).
-- ============================================================================

DROP FUNCTION IF EXISTS get_favorite_speakers_by_profile(UUID, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION get_favorite_speakers_by_profile(
  profile_uuid UUID,
  items_per_page INTEGER DEFAULT 10,
  current_page INTEGER DEFAULT 1
)
RETURNS TABLE (
    id UUID,
    profile_id UUID,
    comment TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    x_handle TEXT,
    speaker_first_name VARCHAR,
    speaker_last_name VARCHAR,
    speaker_image_url TEXT,
    speaker_bio TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        sf.id,
        sf.profile_id,
        sf.comment,
        sf.created_at,
        sf.updated_at,
        sf.x_handle,
        rp.first_name,
        rp.last_name,
        rp.image_url,
        rp.bio
    FROM speaker_favorites sf
    LEFT JOIN profiles rp
        ON LOWER(REPLACE(sf.x_handle, '@', '')) = LOWER(REPLACE(rp.x_handle, '@', ''))
    WHERE sf.profile_id = profile_uuid
    ORDER BY sf.created_at DESC
    LIMIT items_per_page OFFSET (current_page - 1) * items_per_page;
END;
$$ LANGUAGE plpgsql STABLE;

GRANT EXECUTE ON FUNCTION get_favorite_speakers_by_profile(UUID, INTEGER, INTEGER) TO anon, authenticated, service_role;

-- ============================================================================
-- 5. get_global_metrics
--    Source: 20260517000000_fix_get_global_metrics_perf.sql
--    Change: COUNT(*) FROM reserved_profiles →
--            COUNT(*) FROM profiles WHERE (profile_type = 'reserved' OR node_type = 'kol')
--    This matches the app-side discovery-filter convention: reserved_profiles rows
--    were merged into profiles with profile_type='reserved'; KOLs have node_type='kol'.
--    O(1) podcast estimate retained; nomination counts unchanged.
-- ============================================================================

CREATE OR REPLACE FUNCTION get_global_metrics()
RETURNS TABLE (podcasts BIGINT, speakers BIGINT, nominations BIGINT, votes BIGINT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT GREATEST(reltuples, 0)::BIGINT FROM pg_class WHERE relname = 'podcasts'),
    (SELECT COUNT(*) FROM profiles
       WHERE (profile_type = 'reserved' OR node_type = 'kol'))::BIGINT,
    (SELECT COUNT(DISTINCT (podcast_id, LOWER(REPLACE(x_handle, '@', ''))))
       FROM nomination_signatures)::BIGINT,
    (SELECT COUNT(*) FROM nomination_signatures)::BIGINT;
$$;

GRANT EXECUTE ON FUNCTION get_global_metrics() TO anon, authenticated, service_role;
