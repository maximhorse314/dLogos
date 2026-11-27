-- Featured episodes on the podcast page: a flag on the episode, not a page_config key.
--
-- 1. episodes.is_featured_on_pod — the admin's pick for the podcast page's "Featured
--    Episode" section. Written only by the admin Manage/Seed pipeline
--    (SEED_SECTIONS.featured_episode → ops-runner admin-write), which caps how many one
--    podcast may feature (MAX_FEATURED_EPISODES_PER_PODCAST, 1 today). The cap lives in
--    the API layer on purpose so it can grow to 3–5 without a migration. No index yet:
--    the podcast page reads it per podcast, and (podcast_id) is already indexed.
--
-- 2. The two admin seeding reads count a flagged episode as a seeded featured_episode
--    section, alongside the legacy page_config.featured_episode_guids pick:
--      * get_admin_seeding_status  (Admin Hub, one page) — CREATE OR REPLACE, only the
--        f_featured_episode expression changes.
--      * get_admin_seeding_overview (Seeding Tracker) — drop-and-recreate, body copied
--        from 20260804120000_seeding_overview_episode_taxonomy.sql with two edits:
--          a. f_featured_episode ORs in the flag.
--          b. The nomination rows no longer LEFT JOIN public.reserved_profiles — the
--             same fix as 20260930090000_seeding_overview_drop_reserved_profiles.sql
--             (develop, #2340): the table was dropped in the 2026-06 consolidation and
--             every call failed with 42P01. Carried here too so this recreation never
--             reintroduces the join, whichever of the two lands first.

BEGIN;

ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS is_featured_on_pod boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.episodes.is_featured_on_pod IS
  'Shown in the podcast page''s Featured Episode section. Set by the admin Manage/Seed pipeline, which caps the count per podcast (MAX_FEATURED_EPISODES_PER_PODCAST).';

COMMIT;

CREATE OR REPLACE FUNCTION public.get_admin_seeding_status(
  p_kind text, p_podcast_id uuid, p_profile_id uuid
) RETURNS TABLE (section_id text, seeded boolean, last_seeded_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_handle text;
BEGIN
  IF p_kind = 'podcast' THEN
    RETURN QUERY
    WITH p AS (SELECT * FROM public.podcasts WHERE id = p_podcast_id),
    clips AS (SELECT MAX(created_at) ts FROM public.podcast_embedded_media WHERE podcast_id = p_podcast_id AND show_on_podcast AND asset_type = 'media'),
    links AS (SELECT MAX(created_at) ts FROM public.podcast_embedded_media WHERE podcast_id = p_podcast_id AND show_on_podcast AND asset_type = 'link'),
    tps   AS (SELECT MAX(created_at) ts FROM public.topics WHERE podcast_id = p_podcast_id AND source = 'ai' AND speaker_x_handle IS NULL AND speaker_profile_id IS NULL),
    etax  AS (SELECT MAX(updated_at) ts FROM public.episodes WHERE podcast_id = p_podcast_id AND COALESCE(array_length(categories,1),0) > 0),
    f AS (
      SELECT
        (p.description IS NOT NULL AND LENGTH(TRIM(p.description)) > 0)                                                                            AS f_description,
        (COALESCE(array_length(p.categories,1),0) > 0)                                                                                             AS f_categories,
        ((p.host_x_handle IS NOT NULL AND LENGTH(TRIM(p.host_x_handle)) > 0) OR COALESCE(jsonb_array_length(p.page_config->'additional_hosts'),0) > 0) AS f_hosts,
        (COALESCE(jsonb_array_length(p.social_links),0) > 0)                                                                                       AS f_social_links,
        (COALESCE(jsonb_array_length(p.page_config->'similar_pods'),0) > 0)                                                                        AS f_similar_pods,
        (COALESCE(jsonb_array_length(p.page_config->'featured_episode_guids'),0) > 0
          OR EXISTS (SELECT 1 FROM public.episodes e WHERE e.podcast_id = p.id AND e.is_featured_on_pod))                                       AS f_featured_episode,
        (p.newest_episode_pub_at IS NOT NULL)                                                                                                      AS f_latest_episode,
        p.updated_at                                                                                                                               AS parent_updated_at
      FROM p
    )
    SELECT s.section_id, s.seeded, s.ts FROM f, clips, links, tps, etax, LATERAL (VALUES
      ('description',      f.f_description,      CASE WHEN f.f_description      THEN f.parent_updated_at END),
      ('categories',       f.f_categories,       CASE WHEN f.f_categories       THEN f.parent_updated_at END),
      ('hosts',            f.f_hosts,            CASE WHEN f.f_hosts            THEN f.parent_updated_at END),
      ('social_links',     f.f_social_links,     CASE WHEN f.f_social_links     THEN f.parent_updated_at END),
      ('similar_pods',     f.f_similar_pods,     CASE WHEN f.f_similar_pods     THEN f.parent_updated_at END),
      ('topics_questions', (tps.ts IS NOT NULL),  tps.ts),
      ('episode_taxonomy', (etax.ts IS NOT NULL), etax.ts),
      ('featured_episode', f.f_featured_episode, CASE WHEN f.f_featured_episode THEN f.parent_updated_at END),
      ('latest_episode',   f.f_latest_episode,   CASE WHEN f.f_latest_episode   THEN f.parent_updated_at END),
      ('clips',            (clips.ts IS NOT NULL), clips.ts),
      ('deep_dives',       (links.ts IS NOT NULL), links.ts)
    ) AS s(section_id, seeded, ts);
    RETURN;
  END IF;

  IF p_kind = 'speaker' THEN
    RETURN QUERY
    WITH pr AS (SELECT * FROM public.profiles WHERE id = p_profile_id),
    media AS (
      SELECT MAX(m.created_at) ts FROM public.podcast_embedded_media m, pr
      WHERE m.show_on_speaker
        AND (m.nominee_profile_id = pr.id OR (m.x_handle IS NOT NULL AND pr.x_handle IS NOT NULL AND LOWER(REPLACE(m.x_handle,'@','')) = LOWER(REPLACE(pr.x_handle,'@',''))))
    ),
    f AS (
      SELECT
        (pr.bio IS NOT NULL AND LENGTH(TRIM(pr.bio)) > 0)     AS f_bio,
        (COALESCE(array_length(pr.categories,1),0) > 0)       AS f_categories,
        (COALESCE(jsonb_array_length(pr.social_links),0) > 0) AS f_socials,
        pr.updated_at                                         AS parent_updated_at
      FROM pr
    )
    SELECT s.section_id, s.seeded, s.ts FROM f, media, LATERAL (VALUES
      ('bio',            f.f_bio,        CASE WHEN f.f_bio        THEN f.parent_updated_at END),
      ('categories',     f.f_categories, CASE WHEN f.f_categories THEN f.parent_updated_at END),
      ('socials',        f.f_socials,    CASE WHEN f.f_socials    THEN f.parent_updated_at END),
      ('embedded_media', (media.ts IS NOT NULL), media.ts)
    ) AS s(section_id, seeded, ts);
    RETURN;
  END IF;

  IF p_kind = 'nomination' THEN
    SELECT LOWER(REPLACE(x_handle,'@','')) INTO v_handle FROM public.profiles WHERE id = p_profile_id;
    RETURN QUERY
    WITH md AS (SELECT * FROM public.podcast_nomination_metadata WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_profile_id),
    tp AS (SELECT MAX(created_at) ts FROM public.topics WHERE podcast_id = p_podcast_id AND speaker_profile_id = p_profile_id AND LOWER(TRIM(COALESCE(title,''))) <> 'what people are saying'),
    cm AS (SELECT MAX(tc.created_at) ts FROM public.topic_comments tc JOIN public.topics t ON t.id = tc.topic_id WHERE t.podcast_id = p_podcast_id AND t.speaker_profile_id = p_profile_id),
    -- Mirrors the overview's nomination_wpas_ts: comments ON the WPAS topic UNION ALL
    -- nomination-scoped embedded media. An empty WPAS topic is NOT seeded on its own.
    wp AS (
      SELECT MAX(sub.ts) ts FROM (
        SELECT MAX(tc.created_at) ts
          FROM public.topic_comments tc
          JOIN public.topics t ON t.id = tc.topic_id
         WHERE t.podcast_id = p_podcast_id
           AND t.speaker_profile_id = p_profile_id
           AND LOWER(TRIM(COALESCE(t.title,''))) = 'what people are saying'
        UNION ALL
        SELECT MAX(m.created_at) ts
          FROM public.podcast_embedded_media m
         WHERE m.show_on_nomination
           AND m.podcast_id = p_podcast_id
           AND (m.nominee_profile_id = p_profile_id
                OR (v_handle IS NOT NULL AND m.x_handle IS NOT NULL AND LOWER(REPLACE(m.x_handle,'@','')) = v_handle))
      ) sub
    ),
    up AS (SELECT MAX(created_at) ts FROM public.nomination_updates WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_profile_id),
    ca AS (SELECT MAX(created_at) ts FROM public.nomination_catalysts WHERE podcast_id = p_podcast_id AND nominee_profile_id = p_profile_id),
    cs AS (SELECT MAX(created_at) ts FROM public.custom_share_templates WHERE entity_type = 'nomination' AND podcast_id = p_podcast_id AND profile_id = p_profile_id),
    sp AS (SELECT MAX(created_at) ts FROM public.nomination_sponsors WHERE podcast_id = p_podcast_id AND v_handle IS NOT NULL AND LOWER(REPLACE(x_handle,'@','')) = v_handle),
    -- md may hold no row at all; a FROM-less CTE still yields exactly one, so the
    -- function returns all 9 sections for a nomination that has no metadata row yet.
    mdf AS (
      SELECT
        COALESCE((SELECT why_this_matters IS NOT NULL AND LENGTH(TRIM(why_this_matters)) > 0 FROM md), false) AS f_why_this_matters,
        COALESCE((SELECT COALESCE(array_length(tags,1),0) > 0 FROM md), false)                                AS f_tags,
        (SELECT updated_at FROM md)                                                                           AS parent_updated_at
    )
    SELECT s.section_id, s.seeded, s.ts FROM mdf, tp, cm, wp, up, ca, cs, sp, LATERAL (VALUES
      ('why_this_matters',       mdf.f_why_this_matters, CASE WHEN mdf.f_why_this_matters THEN mdf.parent_updated_at END),
      ('tags',                   mdf.f_tags,             CASE WHEN mdf.f_tags             THEN mdf.parent_updated_at END),
      ('topics',                 (tp.ts IS NOT NULL), tp.ts),
      ('comments',               (cm.ts IS NOT NULL), cm.ts),
      ('what_people_are_saying', (wp.ts IS NOT NULL), wp.ts),
      ('updates',                (up.ts IS NOT NULL), up.ts),
      ('catalysts',              (ca.ts IS NOT NULL), ca.ts),
      ('custom_share_templates', (cs.ts IS NOT NULL), cs.ts),
      ('sponsor',                (sp.ts IS NOT NULL), sp.ts)
    ) AS s(section_id, seeded, ts);
    RETURN;
  END IF;

  RAISE EXCEPTION 'get_admin_seeding_status: unknown kind %', p_kind USING ERRCODE = 'P0001';
END $$;

REVOKE EXECUTE ON FUNCTION public.get_admin_seeding_status(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_seeding_status(text, uuid, uuid) TO service_role;
COMMENT ON FUNCTION public.get_admin_seeding_status(text, uuid, uuid) IS
  'Admin Hub: seeding flags for ONE page (podcast / speaker / nomination), nominations keyed on nominee_profile_id. Mirrors get_admin_seeding_overview section ids; last_seeded_at is NULL for an unseeded section.';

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
      (
        COALESCE(jsonb_array_length(p.page_config->'featured_episode_guids'), 0) > 0
        OR EXISTS (SELECT 1 FROM public.episodes e WHERE e.podcast_id = p.id AND e.is_featured_on_pod)
      ) AS f_featured_episode,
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
        pr.username,
        nk.x_handle
      )::TEXT AS display_name,
      pr.image_url AS image_url,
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
