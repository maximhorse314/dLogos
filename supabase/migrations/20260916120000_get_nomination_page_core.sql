-- get_nomination_page_core: one JSONB round trip for the guest/nomination
-- page's above-the-fold + SEO + section-gating data, resolved entirely BY SLUG.
--
-- WHY THIS EXISTS
-- getServerSideProps in pages/podcasts/[slug]/guests/[xHandle]/index.tsx was a
-- ~13-15 step DEPENDENCY CHAIN, not an under-parallelised fan-out: podcast ->
-- profile resolve -> nomination RPC -> signature count -> share overrides ->
-- seo default variant -> custom_share_templates x2 -> pledge stats -> host
-- profiles -> ... Each step waited on the id or the page_config the previous
-- one returned. Merging the already-parallel Promise.allSettled blocks would
-- have saved ~1 round trip; collapsing the CHAIN saves ~12. That is what this
-- function does.
--
-- It is deliberately the SMALL-READS half of the page. The heavy aggregations
-- (topics, signatures, media) and the discovery footer live in sibling
-- functions the caller fires IN PARALLEL with this one, because plpgsql runs a
-- function's statements SERIALLY in one backend: a single mega-bundle's latency
-- is the SUM of every section, while N functions called concurrently cost the
-- MAX. One slow signature aggregation on a large podcast must not be able to
-- stall the hero.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- SLUG IS THE IDENTITY. x_handle IS NEVER A KEY.
-- ─────────────────────────────────────────────────────────────────────────────
-- Both entities are addressed by slug: the podcast by podcasts.slug, the
-- nominee by profiles.slug. NOTHING here filters, joins, or falls back on
-- x_handle -- not the nomination, not the metadata row, not the sponsors, not
-- the stat counts, not the pledge stats. This is the data model CLAUDE.md
-- already describes ("every row has a unique slug (canonical URL identifier);
-- x_handle is optional"), applied without exception, and it is what makes an
-- X-less nominee a first-class citizen rather than a special case threaded
-- through every predicate.
--
-- x_handle still APPEARS in the output -- on the nominee, on each supporter --
-- because the UI renders it. It is a display attribute, never a lookup key.
-- Reviewers: a WHERE clause mentioning x_handle in this function is a bug.
--
-- Consequences, both intentional:
--   * An unknown nominee slug returns NULL -> the caller 404s. Legacy
--     handle-form URLs (/guests/elonmusk) are NOT resolved and NOT redirected;
--     that support was dropped deliberately.
--   * Sponsors are readable for X-less nominees for the first time, because
--     20260916110000 gave nomination_sponsors the nominee_profile_id FK that
--     its seven sibling tables got in 20260610100010. This function requires
--     that migration.
--
-- The ONE remaining handle lookup is the hero's host badge, and it is not a
-- nominee or fan identity: podcasts.host_x_handle (and
-- page_config.additional_hosts[].handle) are the only pointers that exist for
-- a podcast's hosts -- there is no host_profile_id column to read instead.
-- Giving hosts a profile FK is logged in docs/tech-debt.md; until then this is
-- the only way to render that badge at all.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- SECTION GATING WITHOUT A SECOND SOURCE OF TRUTH
-- ─────────────────────────────────────────────────────────────────────────────
-- The 17 nomination sections and their default visibility live in
-- lib/nomination/sections.ts (NOMINATION_SECTION_MANIFEST) -- the canonical
-- registry the layout editor, the page render and seeding all read. This
-- function does NOT restate them. The caller passes the registry's defaults in
-- as p_section_defaults ({"context": true, "stats": false, ...}); the function
-- iterates THAT object and applies the nomination page_config override on top.
-- SQL therefore never names a section id, so adding or renaming one stays a
-- one-file change in the TS manifest. get_podcast_page_bundle does the
-- opposite (hardcodes its five ids and defaults in plpgsql, free to drift from
-- DEFAULT_V3_SECTIONS); do not copy that here.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- EMAIL IS DELIBERATELY OMITTED FROM voter
-- ─────────────────────────────────────────────────────────────────────────────
-- get_podcast_votes -- which get_podcast_nomination_votes nests, and which this
-- replaces for the hero's recent-supporter strip -- puts voter.email in its
-- JSONB. That function is SECURITY INVOKER, so today the anon client's RLS on
-- `profiles` is what stands between those emails and the SSR HTML. THIS
-- function is SECURITY DEFINER (it has to be: custom_share_templates has no
-- anon grant), which bypasses RLS entirely -- nesting that RPC here would have
-- published every recent voter's email address into the page source. The votes
-- array below is therefore hand-built from an explicit, public-only field list.
-- ANY FIELD ADDED THERE MUST BE RE-CHECKED AGAINST THIS.
--
-- Otherwise the votes[] element shape is field-for-field what
-- get_podcast_votes returns (minus email, plus the voter's slug), and the
-- `nomination` object mirrors get_podcast_nomination_votes' row shape, because
-- the caller seeds them into the SAME Tanstack cache entries those RPCs serve
-- on refetch (guestPageKeys.nomination). A shape mismatch there means the first
-- client refetch silently reshapes the page.
--
-- NOT FOLDED IN, on purpose:
--   * the activity feed -- lib/podcast/assembleActivity.ts is the ONE shared
--     definition (this page's SSR and GET /api/v2/podcasts/[id]/activity both
--     call it) and it runs under the anon client's RLS, where only
--     is_public=true signatures are readable. A SECURITY DEFINER copy would
--     serve private signatures to anonymous visitors. Same call the podcast
--     page makes, for the same reason.
--   * viewer-scoped reads (the caller's own signature / profile / signer
--     stats) -- they depend on cookie identity, not on the slug pair, and must
--     never share a cache entry with this anonymous bundle.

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

  v_lim_voters   INTEGER;

  v_nomination      JSONB;
  v_votes           JSONB;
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
  -- Explicit column list, not to_jsonb(pod): the page only ever reads these,
  -- and podcasts carries admin/internal columns that have no business being
  -- serialized into public page props.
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

  -- NULL (not an empty object) is the caller's 404 signal.
  IF v_podcast_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- ── Nominee (by slug) ─────────────────────────────────────────────────────
  -- One unique-index hit. No handle branch and no redirect resolution: a slug
  -- that does not exist is a 404, full stop.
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

  -- Everything below can therefore assume a resolved profile id, which is why
  -- there is not a single COALESCE-onto-x_handle predicate in this function.

  -- ── Nomination metadata + section gating ──────────────────────────────────
  -- One row; carries custom_title (the SSR <title>) AND page_config (which
  -- gates this function's own optional reads and the sibling functions').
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

  -- Resolved visibility for EVERY section the caller's registry knows about.
  -- Iterating p_section_defaults (rather than a list of ids written here) is
  -- what keeps lib/nomination/sections.ts the single source of truth.
  --
  -- Both the override AND the default are type-checked before casting: an
  -- unexpected value must degrade to FALSE, never raise. A cast error here
  -- would 500 the whole page over one malformed page_config entry.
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

  v_lim_voters := COALESCE((p_limits->>'recent_voters')::integer, 10);

  -- ── Nomination + recent supporters ────────────────────────────────────────
  -- nomination_signatures is the source of truth for votes (podcast_nomination_votes
  -- is deprecated and deliberately untouched here), joined on nominee_profile_id.
  -- A nominee with zero signatures yields NULL, which is the caller's 404 --
  -- the same outcome get_podcast_nomination_votes returning no rows produces.
  SELECT COUNT(*)::BIGINT, MIN(ns.created_at)
    INTO v_votes_count, v_first_vote_at
  FROM public.nomination_signatures ns
  WHERE ns.podcast_id = v_podcast_id
    AND ns.nominee_profile_id = v_nominee_id;

  IF v_votes_count > 0 THEN
    -- Most recent supporters for the hero strip. Field-for-field
    -- get_podcast_votes' row shape MINUS voter.email (see header) PLUS
    -- voter.slug -- a fan is addressed by slug too, and without it the strip
    -- cannot link to a supporter's profile without reconstructing a handle URL.
    -- podcast/nominee are NULL because the page calls the real RPC with
    -- p_include_votes_podcast/nominee = false.
    SELECT jsonb_agg(
             jsonb_build_object(
               'id',                      s.id,
               'podcast_id',              s.podcast_id,
               'voter_id',                s.signer_id,
               'x_handle',                s.x_handle,
               'comment',                 s.comment,
               'field',                   s.field,
               'has_warm_connection',     s.has_warm_connection,
               'warm_connection_details', s.warm_connection_details,
               'source',                  s.source,
               'content_url',             s.content_url,
               'image_url',               s.image_url,
               'created_at',              s.created_at,
               'updated_at',              s.updated_at,
               'podcast',                 NULL,
               'nominee',                 NULL,
               'voter', CASE WHEN vp.id IS NOT NULL THEN jsonb_build_object(
                          'id',         vp.id,
                          'slug',       vp.slug,
                          'first_name', vp.first_name,
                          'last_name',  vp.last_name,
                          'x_handle',   vp.x_handle,
                          'bio',        vp.bio,
                          'image_url',  vp.image_url
                        ) ELSE NULL END
             ) ORDER BY s.created_at DESC
           )
      INTO v_votes
    FROM (
      SELECT ns.*
      FROM public.nomination_signatures ns
      WHERE ns.podcast_id = v_podcast_id
        AND ns.nominee_profile_id = v_nominee_id
      ORDER BY ns.created_at DESC
      LIMIT v_lim_voters
    ) s
    LEFT JOIN public.profiles vp ON vp.id = s.signer_id;

    -- Mirrors get_podcast_nomination_votes' RETURNS TABLE row as the page calls
    -- it (group_by_voter false, include_podcast false) so the seeded cache entry
    -- and that RPC's refetch agree. x_handle here is the nominee's display
    -- handle carried through from the profile, not a key anything matched on.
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
      'voter',         NULL,
      'votes',         COALESCE(v_votes, '[]'::jsonb)
    );
  END IF;

  -- ── Hero carousel share templates ─────────────────────────────────────────
  -- custom_share_templates has NO anon grant; reading it is the reason this
  -- function must be SECURITY DEFINER. Already profile-keyed. Resolved
  -- server-side so HeroSection knows on first paint whether to render the
  -- carousel or the default speaker/podcast block -- that swap was this page's
  -- largest CLS source.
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
  -- Profile-keyed via the FK added in 20260916110000. This is the read that was
  -- structurally impossible for an X-less nominee before that migration.
  -- sort_order is returned raw so the client's sortSponsorsByTier stays the one
  -- definition of tier order.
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
  -- The one handle-keyed lookup left, and not a nominee/fan identity: a
  -- podcast's hosts exist only as podcasts.host_x_handle and
  -- page_config.additional_hosts[].handle. See the header note + tech-debt.
  --
  -- ONLY profiles is read: the caller's current code queries reserved_profiles
  -- first, a table DROPPED in 20260610100016 -- a guaranteed-failing round trip
  -- per handle whose error was being discarded. dlogos.xyz values are URLs
  -- rather than handles and never resolve, so they are skipped rather than
  -- looked up (same rule the V3 podcast hero uses).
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
  -- Both delegate to the existing single-purpose RPCs rather than restating
  -- their predicates, so there is one definition of "a share" and "a view".
  -- p_x_handle is passed NULL: these resolve on the profile FK only.
  IF v_show_stats THEN
    v_shares_count := public.get_nomination_shares_count(
      v_podcast_id, NULL, NULL, NULL, NULL, v_nominee_id
    );
    v_page_views := public.get_nomination_page_views(
      v_podcast_id, NULL, v_nominee_id
    );
  END IF;

  -- ── Pledge stats (bot-only SEO sentence + the pledges section) ────────────
  -- Aggregate totals only, no PII. Gated on the PODCAST's pledge_enabled, which
  -- is what decides whether the surface exists at all.
  IF v_pledge_enabled THEN
    SELECT to_jsonb(ps) INTO v_pledge_stats
    FROM public.get_public_podcast_pledge_stats(v_podcast_id, v_nominee_id, NULL) ps
    LIMIT 1;
  END IF;

  -- ── Result ────────────────────────────────────────────────────────────────
  -- Every key is always present (unlike get_podcast_page_bundle, which omits
  -- hidden sections' keys). Gating here decides whether a key is POPULATED, not
  -- whether it exists: the caller seeds a Tanstack entry per key, and a missing
  -- key is indistinguishable from "not fetched yet", which would make the
  -- client fetch the very thing the admin turned off.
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
    'pledge_enabled',   v_pledge_enabled,
    'limits', jsonb_build_object(
      'recent_voters', v_lim_voters
    )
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
(nomination_sponsors.nominee_profile_id). See this migration''s header comment
for the email-omission invariant and what is deliberately NOT folded in.';
