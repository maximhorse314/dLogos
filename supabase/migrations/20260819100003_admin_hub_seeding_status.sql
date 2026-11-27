-- One page's seeding status for the Admin Hub (spec §3.2). Profile-keyed for
-- nominations: get_admin_seeding_overview keys them on x_handle and therefore returns
-- no row for an X-less nominee. Section ids and flag semantics mirror the overview
-- (20260804120000) so the two never disagree; when the overview gains a section, add
-- it here in the same migration (see the Admin Seeding Tracker checklist in CLAUDE.md).
--
-- Deliberate divergences from the overview (verified, not bugs) — all three are the
-- same fix, applied where the overview's handle-keying loses an X-less nominee:
--   * the podcast-level `topics_questions` flag also excludes speaker_profile_id (the
--     overview only checks speaker_x_handle IS NULL, which would misclassify an X-less
--     nominee's topic as podcast-level);
--   * the speaker `embedded_media` flag also matches by nominee_profile_id (the
--     overview only matches by handle, which drops X-less speaker media entirely);
--   * the nomination `what_people_are_saying` media leg likewise matches by
--     nominee_profile_id first, falling back to the handle.
-- Otherwise `what_people_are_saying` mirrors the overview's nomination_wpas_ts exactly:
-- comments ON the WPAS topic UNION ALL nomination-scoped embedded media, so an empty
-- WPAS topic reads unseeded and a media-only nomination reads seeded.
--
-- last_seeded_at is gated on the row's own flag (the overview's `parent_updated_at`
-- pattern): a section backed by the parent row's updated_at reports NULL until that
-- section is actually seeded, so an untouched page never claims a timestamp.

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
        (COALESCE(jsonb_array_length(p.page_config->'featured_episode_guids'),0) > 0)                                                              AS f_featured_episode,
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
