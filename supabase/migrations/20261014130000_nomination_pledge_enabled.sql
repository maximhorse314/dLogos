-- Per-nomination pledging switch.
--
-- Until now pledging had one switch per SHOW, podcasts.page_config->>'pledge_enabled',
-- covering every nomination on it. This adds one per NOMINATION:
--
--   podcast_nomination_metadata.pledge_enabled  BOOLEAN NULL
--     NULL  = use the show's switch (every existing row, so nothing changes today)
--     TRUE  = take pledges on this nomination even when the show is off
--     FALSE = refuse new pledges on this nomination even when the show is on
--
-- ONE RULE, two halves that must agree:
--   SQL        public.nomination_pledge_enabled(podcast_id, nominee_profile_id), below
--   TypeScript lib/pledging/pledgeSwitch.ts effectivePledgeEnabled
--
-- Every SQL function that gated on the show's switch is redefined here with its latest
-- body and ONLY the gate changed to call the helper:
--   get_nomination_page_core            (latest: 20261007100000_podcast_hosts.sql)
--   get_nomination_page_pledging        (20260917110000)
--   get_nomination_page_beneficiary     (latest: 20261008100000)
--   get_nomination_pledged_profile_ids  (20260918130000)
-- create_podcast_pledge also read the show's switch but was dropped in
-- 20260812100102_pledge_surface_removals.sql, so there is nothing to change there.
--
-- Off stops NEW pledges only: the gate is read by the page reads and the pledge write
-- chokepoint (lib/pledging/service.ts fetchPodcastPledgeContext), never by the
-- lifecycle of a pledge already made.
--
-- Writer: PATCH /api/v2/admin/pledges/switches (admins only). The show's switch keeps its
-- one writer, the page_layout Manage section.

-- ── 1. The column ───────────────────────────────────────────────────────────
ALTER TABLE public.podcast_nomination_metadata
  ADD COLUMN IF NOT EXISTS pledge_enabled BOOLEAN;

COMMENT ON COLUMN public.podcast_nomination_metadata.pledge_enabled IS
  'Per-nomination pledging switch. NULL = use the show''s podcasts.page_config->>''pledge_enabled''; '
  'TRUE/FALSE overrides it for this nomination only. Off stops new pledges, never existing ones. '
  'Resolved by public.nomination_pledge_enabled and lib/pledging/pledgeSwitch.ts.';

-- The /admin list of nominations with an override reads this set; it is a handful of rows.
CREATE INDEX IF NOT EXISTS idx_podcast_nomination_metadata_pledge_override
  ON public.podcast_nomination_metadata (podcast_id)
  WHERE pledge_enabled IS NOT NULL;

-- The /admin list of shows with pledging on. podcasts has ~2.8M rows and page_config is
-- not indexed, so without this the list would scan the table (g74). The predicate is the
-- exact text PostgREST sends for page_config->>pledge_enabled=eq.true.
CREATE INDEX IF NOT EXISTS idx_podcasts_pledge_enabled_on
  ON public.podcasts (id)
  WHERE (page_config->>'pledge_enabled') = 'true';

-- A fresh partial index on a big table is only used once the planner has statistics
-- for it (g169).
ANALYZE public.podcasts;
ANALYZE public.podcast_nomination_metadata;

-- ── 2. The rule ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.nomination_pledge_enabled(
  p_podcast_id         UUID,
  p_nominee_profile_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT COALESCE(
    (SELECT m.pledge_enabled
       FROM public.podcast_nomination_metadata m
      WHERE m.podcast_id = p_podcast_id
        AND m.nominee_profile_id = p_nominee_profile_id
      LIMIT 1),
    (SELECT (p.page_config->>'pledge_enabled')::boolean
       FROM public.podcasts p
      WHERE p.id = p_podcast_id),
    FALSE
  );
$$;

GRANT EXECUTE ON FUNCTION public.nomination_pledge_enabled(UUID, UUID)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.nomination_pledge_enabled(UUID, UUID) IS
'Does this nomination take new pledges? The nomination''s own
podcast_nomination_metadata.pledge_enabled when it is set, else the show''s
podcasts.page_config->>''pledge_enabled'', else FALSE. A NULL nominee reads the
show''s switch. The TypeScript twin is lib/pledging/pledgeSwitch.ts
effectivePledgeEnabled; the two must agree.';

-- ── 3. get_nomination_page_core: latest body from 20261007100000_podcast_hosts.sql,
--    only the pledge gate changed. ─────────────────────────────────────────────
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
  -- The nomination's own override, else the show's switch (one rule, see
  -- nomination_pledge_enabled above).
  v_pledge_enabled    := public.nomination_pledge_enabled(v_podcast_id, v_nominee_id);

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

-- ── 4. get_nomination_page_pledging: body from 20260917110000, the nominee is read
--    before the gate so the override can apply. ───────────────────────────────
CREATE OR REPLACE FUNCTION public.get_nomination_page_pledging(
  p_podcast_slug TEXT,
  p_nominee_slug TEXT,
  p_limit        INTEGER DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id     UUID;
  v_podcast_cfg    JSONB;
  v_pledge_enabled BOOLEAN;
  v_nominee_id     UUID;
  v_board          JSONB;
BEGIN
  SELECT id, page_config INTO v_podcast_id, v_podcast_cfg
  FROM public.podcasts
  WHERE slug = p_podcast_slug;

  -- Same shape as every sibling bundle: an unresolved slug degrades to an
  -- empty/absent result, never a 404 or an exception from THIS function --
  -- get_nomination_page_core already owns the 404 decision.
  IF v_podcast_id IS NULL THEN
    RETURN jsonb_build_object(
      'pledge_enabled', FALSE, 'podcast_id', NULL,
      'nominee_profile_id', NULL, 'board', '[]'::jsonb
    );
  END IF;

  SELECT id INTO v_nominee_id
  FROM public.profiles
  WHERE slug = p_nominee_slug;

  -- The same rule as get_nomination_page_core: the nomination's own override,
  -- else the show's switch. Read after the nominee so the override can apply.
  v_pledge_enabled := public.nomination_pledge_enabled(v_podcast_id, v_nominee_id);

  IF NOT v_pledge_enabled OR v_nominee_id IS NULL THEN
    RETURN jsonb_build_object(
      'pledge_enabled', v_pledge_enabled,
      'podcast_id', v_podcast_id,
      'nominee_profile_id', v_nominee_id,
      'board', '[]'::jsonb
    );
  END IF;

  -- THE DELEGATION. Every ranking/aggregation/privacy rule lives in this one
  -- call and nowhere else -- see get_nomination_pledge_leaderboard's own
  -- extensive comment (20260812100502) for what it does and why.
  SELECT jsonb_agg(to_jsonb(b))
    INTO v_board
  FROM public.get_nomination_pledge_leaderboard(
    v_podcast_id, v_nominee_id, NULL, p_limit
  ) b;

  RETURN jsonb_build_object(
    'pledge_enabled', TRUE,
    'podcast_id', v_podcast_id,
    'nominee_profile_id', v_nominee_id,
    'board', COALESCE(v_board, '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_pledging(TEXT, TEXT, INTEGER)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_page_pledging(TEXT, TEXT, INTEGER) IS
'Slug-addressed, self-gating front door onto get_nomination_pledge_leaderboard
for the nomination page''s SSR. Resolves podcast_id/nominee_profile_id from
slugs, checks nomination_pledge_enabled (the nomination override, else
podcasts.page_config->>''pledge_enabled''), and -- only when both
resolve and pledging is on -- delegates to the existing, UNMODIFIED
get_nomination_pledge_leaderboard for the board itself. Never RAISEs; an
unresolved slug or disabled podcast returns an empty board, matching every
sibling nomination-page bundle''s degrade-gracefully shape. Also returns the
resolved ids so the caller can resolve the beneficiary (a separate,
TypeScript-only resolution chain -- see lib/pledging/beneficiary.ts) off this
cheap result instead of off the full get_nomination_page_core bundle.';

-- ── 5. get_nomination_page_beneficiary: latest body from 20261008100000, the
--    nominee is read before the gate. ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_nomination_page_beneficiary(
  p_podcast_slug TEXT,
  p_nominee_slug TEXT
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id      UUID;
  v_podcast_cfg     JSONB;
  v_pledge_enabled  BOOLEAN;
  v_nominee_id      UUID;
  v_tier_nominee    UUID;
  v_tier_found      BOOLEAN := FALSE;
  v_list            JSONB;
  v_org             public.verified_organizations%ROWTYPE;
  v_default_org_raw TEXT;
BEGIN
  SELECT id, page_config INTO v_podcast_id, v_podcast_cfg
  FROM public.podcasts
  WHERE slug = p_podcast_slug;

  IF v_podcast_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_nominee_id
  FROM public.profiles
  WHERE slug = p_nominee_slug;

  -- The nomination's own override, else the show's switch. An unknown nominee
  -- reads the show's switch, as before.
  v_pledge_enabled := public.nomination_pledge_enabled(v_podcast_id, v_nominee_id);
  IF NOT v_pledge_enabled THEN
    RETURN NULL;
  END IF;

  -- Tier 1 (the nomination's own rows), then tier 2 (the show default rows).
  IF v_nominee_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.nomination_beneficiaries
    WHERE podcast_id = v_podcast_id AND nominee_profile_id = v_nominee_id
  ) THEN
    v_tier_nominee := v_nominee_id;
    v_tier_found := TRUE;
  ELSIF EXISTS (
    SELECT 1 FROM public.nomination_beneficiaries
    WHERE podcast_id = v_podcast_id AND nominee_profile_id IS NULL
  ) THEN
    v_tier_nominee := NULL;
    v_tier_found := TRUE;
  END IF;

  IF v_tier_found THEN
    SELECT jsonb_agg(item ORDER BY pos)
      INTO v_list
    FROM (
      SELECT
        nb.position AS pos,
        jsonb_build_object(
          'assignment_id', nb.id,
          'position', nb.position,
          'chosen_by', COALESCE(
            nb.chosen_by,
            CASE WHEN nb.set_by_role = 'podcaster' THEN 'show' ELSE 'dlogos' END
          ),
          'set_by_role', CASE WHEN nb.set_by_role = 'podcaster' THEN 'podcaster' ELSE 'admin' END,
          'is_podcast_default', nb.nominee_profile_id IS NULL,
          'source', CASE WHEN nb.nominee_profile_id IS NOT DISTINCT FROM v_nominee_id
                         THEN 'nomination' ELSE 'podcast_default' END,
          'organization', to_jsonb(vo),
          'organization_name_snapshot', COALESCE(nb.organization_name_snapshot, vo.name),
          'organization_ein_snapshot', COALESCE(nb.organization_ein_snapshot, vo.ein)
        ) AS item
      FROM public.nomination_beneficiaries nb
      JOIN public.verified_organizations vo
        ON vo.id = nb.organization_id
       AND vo.is_active = TRUE
       AND vo.is_501c3_verified = TRUE
      WHERE nb.podcast_id = v_podcast_id
        AND nb.nominee_profile_id IS NOT DISTINCT FROM v_tier_nominee
    ) ranked;

    -- Rows exist but none is eligible: refuse, never fall to the global default.
    IF v_list IS NULL OR jsonb_array_length(v_list) = 0 THEN
      RETURN NULL;
    END IF;

    RETURN (v_list->0) || jsonb_build_object('beneficiaries', v_list);
  END IF;

  -- Tier 3: the global default, fail-safe exactly as before.
  BEGIN
    SELECT value INTO v_default_org_raw
    FROM public.app_configs
    WHERE key = 'pledge_default_organization_id';
  EXCEPTION WHEN OTHERS THEN
    v_default_org_raw := NULL;
  END;

  IF v_default_org_raw IS NULL
     OR trim(v_default_org_raw) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_org
  FROM public.verified_organizations
  WHERE id = trim(v_default_org_raw)::uuid
    AND is_active = TRUE
    AND is_501c3_verified = TRUE;

  IF v_org.id IS NULL THEN
    RETURN NULL;
  END IF;

  v_list := jsonb_build_array(jsonb_build_object(
    'assignment_id', NULL,
    'position', 1,
    'chosen_by', 'dlogos',
    'set_by_role', 'admin',
    'is_podcast_default', FALSE,
    'source', 'global_default',
    'organization', to_jsonb(v_org),
    'organization_name_snapshot', v_org.name,
    'organization_ein_snapshot', v_org.ein
  ));

  RETURN (v_list->0) || jsonb_build_object('beneficiaries', v_list);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_beneficiary(TEXT, TEXT)
  TO authenticated, anon, service_role;

-- ── 6. get_nomination_pledged_profile_ids: body from 20260918130000, only the
--    gate changed. ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_nomination_pledged_profile_ids(
  p_podcast_id         UUID,
  p_nominee_profile_id UUID,
  p_profile_ids        UUID[]
)
RETURNS TABLE (
  profile_id    UUID,
  amount_cents  BIGINT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_pledge_enabled BOOLEAN;
BEGIN
  IF p_profile_ids IS NULL OR array_length(p_profile_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  v_pledge_enabled := public.nomination_pledge_enabled(p_podcast_id, p_nominee_profile_id);

  IF NOT COALESCE(v_pledge_enabled, FALSE) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT pp.backer_id AS profile_id, SUM(pp.total_amount_cents)::BIGINT AS amount_cents
  FROM public.podcast_pledges pp
  WHERE pp.podcast_id = p_podcast_id
    AND pp.nominee_profile_id = p_nominee_profile_id
    AND pp.backer_id = ANY(p_profile_ids)
    AND public.pledge_on_leaderboard(pp.status, pp.conditional_status, pp.is_public)
  GROUP BY pp.backer_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_pledged_profile_ids(UUID, UUID, UUID[])
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_pledged_profile_ids(UUID, UUID, UUID[]) IS
'Given a page of already-loaded signer ids, returns which of them have a named
(pledge_on_leaderboard) pledge on this (podcast, nominee) and their summed
total_amount_cents. Bounded to whatever the caller passes -- never a separate
capped list to intersect in JS. Self-gates on nomination_pledge_enabled (the
nomination override, else podcasts.page_config->>''pledge_enabled'', default
FALSE); returns no rows at
all when pledging is off. Uses pledge_on_leaderboard rather than
pledge_counts_publicly deliberately: a private backer must not have an amount
attached to a name this function''s callers already display. Used by
get_nomination_page_sections (signatures/featured_signatures) and the
/nominations/[xHandle]/signatures REST route to set each row''s
pledged/pledge_amount_cents.';
