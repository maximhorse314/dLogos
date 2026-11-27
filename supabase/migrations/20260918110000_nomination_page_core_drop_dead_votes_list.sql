-- get_nomination_page_core: drop the dead `votes` row list (and the
-- `recent_voters` limit that fed it).
--
-- get_nomination_page_core fetched up to `recent_voters` (default 10) recent
-- signature+voter rows into `nomination.votes` for a "recent supporters hero
-- strip" that no longer reads it: `nomination.votes`/`nomination?.votes` has
-- zero consumers anywhere in the app (verified — the only client reader of
-- `guestPageKeys.nomination` uses `votes_count`, never `votes`). The sticky
-- supporters rail and the Supporters section both get their rows from
-- get_nomination_page_sections' `signatures` instead. This was pure wasted
-- work: a jsonb_agg + profile join on every page load for an array nothing
-- ever unwrapped.
--
-- `votes_count` / `first_vote_at` (the aggregate COUNT/MIN) are UNCHANGED —
-- those still gate the 404 decision and back `nomination.votes_count`, which
-- IS read (vote-count copy, share card, etc.). Only the row-fetching query
-- and the `votes` key are removed. Everything else in this function is
-- byte-for-byte identical to 20260916120000.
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

  v_host_primary   TEXT;
  v_host_secondary TEXT;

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
      'host_x_handle', pod.host_x_handle,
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
  IF v_show_hero_overlay THEN
    v_host_primary   := NULLIF(BTRIM(v_podcast->>'host_x_handle'), '');
    v_host_secondary := NULLIF(BTRIM(
      v_podcast_cfg->'additional_hosts'->0->>'handle'), '');

    SELECT jsonb_agg(
             CASE
               WHEN h.handle IS NULL OR h.handle ~* 'dlogos\.xyz' THEN NULL
               ELSE (
                 SELECT jsonb_build_object(
                          'first_name', p.first_name,
                          'image_url',  p.image_url,
                          'slug',       p.slug
                        )
                 FROM public.profiles p
                 WHERE p.x_handle = '@' || LOWER(LTRIM(h.handle, '@'))
                 LIMIT 1
               )
             END
             ORDER BY h.idx
           )
      INTO v_host_profiles
    FROM (
      SELECT 1 AS idx, v_host_primary   AS handle
      UNION ALL
      SELECT 2 AS idx, v_host_secondary AS handle
    ) h;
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
    'host_profiles',    COALESCE(v_host_profiles, '[null, null]'::jsonb),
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
from get_nomination_page_sections instead.';
