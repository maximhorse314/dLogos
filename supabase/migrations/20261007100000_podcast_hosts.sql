-- podcast_hosts: who hosts a show, as links to dLogos profiles (BLD-2543).
--
-- Replaces the three places a host used to live:
--   * podcasts.host_x_handle              (primary host's handle — or a pasted dlogos.xyz URL)
--   * podcasts.page_config.additional_hosts  ({name, handle} for hosts #2..N)
--   * profiles.host_podcast_id            (the reverse "hosts <Show>" link, one show per person)
-- A host is now a profiles row (reserved or user), so a host needs no X account and no
-- email, a show can have many hosts and a person can host many shows.
--
-- podcasts.host stays, as a DERIVED display string: tg_podcast_hosts_sync_host rewrites it
-- from the linked hosts' names whenever podcast_hosts changes. Search, spin, similar-pods,
-- the sidebar and the podcast RPCs keep reading it unchanged; nothing else writes it.
-- A show with no podcast_hosts rows keeps whatever host text it had (feed/legacy).
--
-- Expand/contract: this migration adds the table, backfills it and moves the SQL readers
-- (seeding status/overview, nomination page core). The app stops reading/writing the
-- legacy columns in the same change. Dropping host_x_handle / additional_hosts /
-- host_podcast_id is a follow-up migration once this is deployed (docs/tech-debt.md).
--
-- Writes: service role only (admin Manage → ops-runner, and the speaker hosts-podcast
-- admin route). Reads: public — the host line is public page content.

BEGIN;

-- The backfill below reads every podcast (~2.8M rows on prod). Prod's role-level
-- statement timeout (~2 min) cancelled it on every deploy from 2026-10-07, so lift
-- it for this transaction only; LOCAL ends at the COMMIT below.
SET LOCAL statement_timeout = '15min';

CREATE TABLE IF NOT EXISTS public.podcast_hosts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id  uuid NOT NULL REFERENCES public.podcasts(id) ON DELETE CASCADE,
  profile_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT podcast_hosts_podcast_profile_unique UNIQUE (podcast_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_podcast_hosts_profile_id ON public.podcast_hosts(profile_id);

ALTER TABLE public.podcast_hosts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.podcast_hosts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.podcast_hosts TO anon, authenticated;
GRANT ALL ON public.podcast_hosts TO service_role;

DROP POLICY IF EXISTS podcast_hosts_public_read ON public.podcast_hosts;
CREATE POLICY podcast_hosts_public_read ON public.podcast_hosts
  FOR SELECT TO anon, authenticated USING (true);

COMMENT ON TABLE public.podcast_hosts IS
  'Hosts of a podcast, as profiles. position 0 is the primary host. podcasts.host is derived from it (tg_podcast_hosts_sync_host). Service-role writes only.';

-- ── Backfill ──────────────────────────────────────────────────────────────────
-- Legacy hosts resolve to profiles by X handle (profiles.x_handle is '@lowercase'),
-- or, for a pasted dlogos.xyz URL, by profiles.slug. A legacy host that matches no
-- profile is not linked (its name stays in podcasts.host).
WITH legacy AS (
  SELECT p.id AS podcast_id, 0 AS ord, btrim(p.host_x_handle) AS raw
  FROM public.podcasts p
  WHERE NULLIF(btrim(p.host_x_handle), '') IS NOT NULL
  UNION ALL
  SELECT p.id, e.ord::int, btrim(e.h->>'handle')
  FROM public.podcasts p,
       jsonb_array_elements(
         CASE WHEN jsonb_typeof(p.page_config->'additional_hosts') = 'array'
              THEN p.page_config->'additional_hosts' ELSE '[]'::jsonb END
       ) WITH ORDINALITY AS e(h, ord)
  WHERE jsonb_typeof(p.page_config->'additional_hosts') = 'array'
    AND NULLIF(btrim(e.h->>'handle'), '') IS NOT NULL
),
-- Each legacy value becomes ONE lookup key, computed once: a profile slug for a
-- pasted dlogos.xyz URL, else an '@lowercase' X handle. The keys are then matched
-- by plain equality. profiles.slug and profiles.x_handle are both UNIQUE
-- (profiles_slug_unique, profiles_x_handle_unique), so each match is an index
-- lookup returning at most one profile: the same row the first version found
-- with a per-host LIMIT 1. That version put both rules in one CASE inside the
-- WHERE, which no index can serve, so every legacy host scanned all profiles
-- with a regex and the backfill hit the statement timeout on prod.
keyed AS (
  SELECT podcast_id, ord,
         CASE WHEN raw ~* 'dlogos\.xyz'
              THEN lower(substring(raw FROM '(?i)dlogos\.xyz/(?:profiles/)?([^/?#]+)'))
         END AS slug_key,
         CASE WHEN raw !~* 'dlogos\.xyz'
              THEN '@' || lower(substring(raw FROM '^(?:https?://)?(?:www\.)?(?:(?:x|twitter)\.com/)?@?([A-Za-z0-9_]+)'))
         END AS handle_key
  FROM legacy
),
resolved AS (
  SELECT k.podcast_id, k.ord, pr.id AS profile_id
  FROM keyed k
  JOIN public.profiles pr ON pr.slug = k.slug_key
  UNION ALL
  SELECT k.podcast_id, k.ord, pr.id
  FROM keyed k
  JOIN public.profiles pr ON pr.x_handle = k.handle_key
  UNION ALL
  SELECT pr.host_podcast_id, 1000, pr.id
  FROM public.profiles pr
  WHERE pr.host_podcast_id IS NOT NULL
),
deduped AS (
  SELECT podcast_id, profile_id, MIN(ord) AS ord
  FROM resolved
  GROUP BY podcast_id, profile_id
)
INSERT INTO public.podcast_hosts (podcast_id, profile_id, position)
SELECT podcast_id, profile_id,
       (ROW_NUMBER() OVER (PARTITION BY podcast_id ORDER BY ord, profile_id) - 1)::int
FROM deduped
ON CONFLICT (podcast_id, profile_id) DO NOTHING;

-- ── podcasts.host follows podcast_hosts ───────────────────────────────────────
-- Created AFTER the backfill on purpose: a backfilled show keeps its existing host text
-- (which may name a co-host the backfill could not link) until an admin edits its hosts.
CREATE OR REPLACE FUNCTION public.tg_podcast_hosts_sync_host()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id uuid;
BEGIN
  FOR v_podcast_id IN
    SELECT DISTINCT x FROM unnest(ARRAY[
      CASE WHEN TG_OP <> 'INSERT' THEN OLD.podcast_id END,
      CASE WHEN TG_OP <> 'DELETE' THEN NEW.podcast_id END
    ]) AS x
    WHERE x IS NOT NULL
  LOOP
    UPDATE public.podcasts pod
    SET host = (
      SELECT string_agg(
               COALESCE(NULLIF(btrim(concat_ws(' ', pr.first_name, pr.last_name)), ''), pr.username, pr.slug),
               ', ' ORDER BY ph.position, ph.created_at
             )
      FROM public.podcast_hosts ph
      JOIN public.profiles pr ON pr.id = ph.profile_id
      WHERE ph.podcast_id = v_podcast_id
    )
    WHERE pod.id = v_podcast_id;
  END LOOP;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS podcast_hosts_sync_host ON public.podcast_hosts;
CREATE TRIGGER podcast_hosts_sync_host
  AFTER INSERT OR UPDATE OR DELETE ON public.podcast_hosts
  FOR EACH ROW EXECUTE FUNCTION public.tg_podcast_hosts_sync_host();

COMMENT ON COLUMN public.podcasts.host IS
  'Display string of the show''s hosts. Derived from podcast_hosts by tg_podcast_hosts_sync_host once a show has linked hosts; never write it directly.';

COMMIT;

-- ── SQL readers move to podcast_hosts ─────────────────────────────────────────
-- Bodies copied from their latest definitions (get_admin_seeding_status /
-- get_admin_seeding_overview: 20260930130000_episodes_featured_on_pod.sql;
-- get_nomination_page_core: 20260918110000_nomination_page_core_drop_dead_votes_list.sql)
-- with only the host reads changed:
--   * seeding status/overview: f_hosts = the show has a podcast_hosts row.
--   * nomination page core: host_profiles = the first two podcast_hosts profiles
--     (was: a handle lookup on host_x_handle / additional_hosts[0]); the podcast
--     object drops host_x_handle.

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
        (EXISTS (SELECT 1 FROM public.podcast_hosts ph WHERE ph.podcast_id = p.id)) AS f_hosts,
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
      EXISTS (SELECT 1 FROM public.podcast_hosts ph WHERE ph.podcast_id = p.id) AS f_hosts,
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

CREATE OR REPLACE FUNCTION public.get_nomination_page_core(
  p_podcast_slug     TEXT,
  p_nominee_slug     TEXT,
  p_section_defaults JSONB DEFAULT '{}'::jsonb,
  p_limits           JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast      JSONB;
  v_podcast_id   UUID;
  v_podcast_cfg  JSONB;

  v_nominee_id     UUID;
  v_nominee        JSONB;
  v_nominee_handle TEXT;

  v_metadata     JSONB;
  v_page_config  JSONB;
  v_sections     JSONB;

  v_show_stats        BOOLEAN;
  v_show_hero_overlay BOOLEAN;
  v_pledge_enabled    BOOLEAN;

  v_nomination      JSONB;
  v_votes_count     BIGINT;
  v_first_vote_at   TIMESTAMPTZ;

  v_share_templates JSONB;
  v_sponsors        JSONB;
  v_host_profiles   JSONB;
  v_shares_count    BIGINT;
  v_page_views      BIGINT;
  v_pledge_stats    JSONB;


  v_result JSONB;
BEGIN
  -- ── Podcast (by slug) ─────────────────────────────────────────────────────
  SELECT
    jsonb_build_object(
      'id',            pod.id,
      'name',          pod.name,
      'slug',          pod.slug,
      'description',   pod.description,
      'image_url',     pod.image_url,
      'seo_image_url', pod.seo_image_url,
      'updated_at',    pod.updated_at,
      'host',          pod.host,
      'page_config',   pod.page_config,
      'categories',    pod.categories,
      'tags',          pod.tags
    ),
    pod.id,
    pod.page_config
  INTO v_podcast, v_podcast_id, v_podcast_cfg
  FROM public.podcasts pod
  WHERE pod.slug = p_podcast_slug
  LIMIT 1;

  IF v_podcast_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- ── Nominee (by slug) ─────────────────────────────────────────────────────
  SELECT
    p.id,
    p.x_handle,
    jsonb_build_object(
      'id',         p.id,
      'slug',       p.slug,
      'x_handle',   p.x_handle,
      'first_name', p.first_name,
      'last_name',  p.last_name,
      'bio',        p.bio,
      'image_url',  p.image_url
    )
  INTO v_nominee_id, v_nominee_handle, v_nominee
  FROM public.profiles p
  WHERE p.slug = p_nominee_slug
  LIMIT 1;

  IF v_nominee_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- ── Nomination metadata + section gating ──────────────────────────────────
  SELECT jsonb_build_object(
    'why_this_matters', m.why_this_matters,
    'hook',             m.hook,
    'custom_title',     m.custom_title,
    'sources',          m.sources,
    'page_config',      m.page_config,
    'tags',             m.tags
  ), m.page_config
  INTO v_metadata, v_page_config
  FROM public.podcast_nomination_metadata m
  WHERE m.podcast_id = v_podcast_id
    AND m.nominee_profile_id = v_nominee_id
  LIMIT 1;

  SELECT jsonb_object_agg(
           d.key,
           COALESCE(
             ovr.visible,
             CASE WHEN jsonb_typeof(d.value) = 'boolean'
                  THEN (d.value #>> '{}')::boolean END,
             FALSE
           )
         )
    INTO v_sections
  FROM jsonb_each(COALESCE(p_section_defaults, '{}'::jsonb)) d
  LEFT JOIN LATERAL (
    SELECT (s->>'visible')::boolean AS visible
    FROM jsonb_array_elements(COALESCE(v_page_config->'sections', '[]'::jsonb)) s
    WHERE s->>'id' = d.key
      AND jsonb_typeof(s->'visible') = 'boolean'
    LIMIT 1
  ) ovr ON TRUE;

  v_sections := COALESCE(v_sections, '{}'::jsonb);

  v_show_stats        := COALESCE((v_sections->>'stats')::boolean, FALSE);
  v_show_hero_overlay := COALESCE((v_sections->>'hero_speaker_overlay')::boolean, FALSE);
  v_pledge_enabled    := COALESCE((v_podcast_cfg->>'pledge_enabled')::boolean, FALSE);

  -- ── Nomination (vote count only — the `votes` row list is gone; see header) ─
  SELECT COUNT(*)::BIGINT, MIN(ns.created_at)
    INTO v_votes_count, v_first_vote_at
  FROM public.nomination_signatures ns
  WHERE ns.podcast_id = v_podcast_id
    AND ns.nominee_profile_id = v_nominee_id;

  IF v_votes_count > 0 THEN
    -- Mirrors get_podcast_nomination_votes' RETURNS TABLE row as the page calls
    -- it (group_by_voter false, include_podcast false) so the seeded cache entry
    -- and that RPC's refetch agree on `votes_count`/`first_vote_at`/`nominee`.
    v_nomination := jsonb_build_object(
      'podcast_id',    v_podcast_id,
      'x_handle',      v_nominee_handle,
      'voter_id',      NULL,
      'votes_count',   v_votes_count,
      'first_vote_at', v_first_vote_at,
      'podcast',       NULL,
      'nominee', jsonb_build_object(
        'id',         v_nominee_id,
        'slug',       v_nominee->>'slug',
        'first_name', v_nominee->>'first_name',
        'last_name',  v_nominee->>'last_name',
        'x_handle',   v_nominee_handle,
        'bio',        v_nominee->>'bio',
        'image_url',  v_nominee->>'image_url'
      ),
      'voter',         NULL
    );
  END IF;

  -- ── Hero carousel share templates ─────────────────────────────────────────
  SELECT jsonb_agg(
           jsonb_build_object(
             'slot',       t.slot,
             'image_url',  t.image_url,
             'width',      t.width,
             'height',     t.height,
             'hero_order', t.carousel_position
           ) ORDER BY t.slot ASC
         )
    INTO v_share_templates
  FROM public.custom_share_templates t
  WHERE t.entity_type = 'nomination'
    AND t.podcast_id  = v_podcast_id
    AND t.profile_id  = v_nominee_id;

  -- ── Sponsors ("Presented by" strip) ───────────────────────────────────────
  SELECT jsonb_agg(
           jsonb_build_object(
             'id',           sp.id,
             'name',         sp.name,
             'logo_url',     sp.logo_url,
             'link',         sp.link,
             'accent_color', sp.accent_color,
             'tagline',      sp.tagline,
             'comment',      sp.comment,
             'metadata',     sp.metadata,
             'sort_order',   sp.sort_order
           ) ORDER BY sp.sort_order ASC NULLS LAST, sp.created_at ASC
         )
    INTO v_sponsors
  FROM public.nomination_sponsors sp
  WHERE sp.podcast_id = v_podcast_id
    AND sp.nominee_profile_id = v_nominee_id;

  -- ── Host profiles (hero speaker overlay) ──────────────────────────────────
  -- The show's first two linked hosts (podcast_hosts, by position).
  IF v_show_hero_overlay THEN
    SELECT jsonb_agg(
             jsonb_build_object(
               'first_name', p.first_name,
               'last_name',  p.last_name,
               'image_url',  p.image_url,
               'slug',       p.slug,
               'x_handle',   p.x_handle
             )
             ORDER BY ph.position, ph.created_at
           )
      INTO v_host_profiles
    FROM (
      SELECT h.profile_id, h.position, h.created_at
      FROM public.podcast_hosts h
      WHERE h.podcast_id = v_podcast_id
      ORDER BY h.position, h.created_at
      LIMIT 2
    ) ph
    JOIN public.profiles p ON p.id = ph.profile_id;
  END IF;

  -- ── Stat counts (gated by the stats section) ──────────────────────────────
  IF v_show_stats THEN
    v_shares_count := public.get_nomination_shares_count(
      v_podcast_id, NULL, NULL, NULL, NULL, v_nominee_id
    );
    v_page_views := public.get_nomination_page_views(
      v_podcast_id, NULL, v_nominee_id
    );
  END IF;

  -- ── Pledge stats (bot-only SEO sentence + the pledges section) ────────────
  IF v_pledge_enabled THEN
    SELECT to_jsonb(ps) INTO v_pledge_stats
    FROM public.get_public_podcast_pledge_stats(v_podcast_id, v_nominee_id, NULL) ps
    LIMIT 1;
  END IF;

  -- ── Result ────────────────────────────────────────────────────────────────
  v_result := jsonb_build_object(
    'podcast',          v_podcast,
    'nominee',          v_nominee,
    'nomination',       v_nomination,
    'signature_count',  COALESCE(v_votes_count, 0),
    'metadata',         v_metadata,
    'sections',         v_sections,
    'share_templates',  COALESCE(v_share_templates, '[]'::jsonb),
    'sponsors',         COALESCE(v_sponsors, '[]'::jsonb),
    'host_profiles',    COALESCE(v_host_profiles, '[]'::jsonb),
    'shares_count',     COALESCE(v_shares_count, 0),
    'page_views_count', COALESCE(v_page_views, 0),
    'pledge_stats',     v_pledge_stats,
    'pledge_enabled',   v_pledge_enabled
  );

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_core(TEXT, TEXT, JSONB, JSONB)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_page_core(TEXT, TEXT, JSONB, JSONB) IS
'Nomination/guest page SSR core bundle, addressed entirely by slug (podcasts.slug
+ profiles.slug). Returns NULL when either slug is unknown -- there is no
x_handle fallback and no handle-URL redirect resolution. x_handle appears in the
output as a display attribute only; a WHERE clause mentioning it in this function
is a bug. Section visibility is resolved from the caller-supplied
p_section_defaults (lib/nomination/sections.ts) overlaid with the nomination
page_config, so no section id is named in SQL. Requires 20260916110000
(nomination_sponsors.nominee_profile_id). `nomination` carries votes_count/
first_vote_at/nominee only -- the row-level `votes` list (and the `recent_voters`
p_limits key that sized it) was removed 20260918110000 as dead: nothing on the
client ever read it, since the Supporters rail and section both source their rows
from get_nomination_page_sections instead. `host_profiles` is the show''s first two
podcast_hosts rows (profiles, by position) since 20261007100000; the podcast object
no longer carries host_x_handle.';
