-- get_podcast_page_bundle: one JSONB round trip for the podcast detail page's
-- SSR first-page data (nominations, topics, media, top fans, episodes, hero
-- stats), each key present only when its section is visible in page_config.
--
-- Resolves the podcast BY SLUG (p_slug). Takes NO p_user_id: the response is
-- CDN-cached (public, s-maxage=300), so it must stay anonymous -- topics'
-- has_voted is always FALSE here for the same reason.
--
-- p_limits (e.g. {"nominations":10,"topics":5}) overrides the per-section
-- page sizes; each default is the number of rows that section actually
-- renders before "Show more", not an over-fetch. The limits used are echoed
-- back on 'limits' so the caller seeds its cache with the real page size
-- rather than a copy that can drift out of sync with the client's own
-- request limit -- a mismatch there makes "Show more" resume at the wrong
-- offset and silently skip rows.
--
-- 'media' merges podcast_embedded_media asset_type='media' and 'link' into
-- one array (each row keeps its own asset_type); 'top_fans' is a separate,
-- unrelated leaderboard section. Each 'media'/'signatures' row carries the
-- submitting profile so the section has real crawlable text -- rendering
-- these as bare embeds is what caused the earlier bug.
--
-- 'top_fans' groups ALL of the podcast's nomination_signatures by signer_id.
-- It must NOT be derived from nominations[].signatures (that array is capped
-- to 12 nominees x 4 recent signers, for the per-card "who voted" preview) --
-- doing so previously made engaged fans outside that window unable to ever
-- appear on the leaderboard.
--
-- activity_feed has no key here, on purpose: lib/podcast/assembleActivity.ts
-- is the one shared definition (this SSR path and GET .../activity both use
-- it), and it runs on the anon client under RLS -- nomination_signatures'
-- only anon-readable rows are is_public=true. This function is SECURITY
-- DEFINER, so folding that assembly in would serve private signatures to
-- anonymous visitors. The caller fetches it as one dependent call once it has
-- this bundle's podcast id.
--
-- TOPICS: 'topics' is ONE merged list (both types, not per-type) matching
-- ShapeDiscussionSection's "All" tab -- per-type tabs fetch lazily, client-
-- side, once opened. Ordered votes DESC, created_at DESC, non-AI preferred,
-- id (a total order, so pagination is stable). This exact ordering must match
-- get_topics_with_stats' p_sort='most_upvoted' (defined below), which serves
-- page 2 via GET /api/v2/topics -- a mismatch there silently poisons the
-- cache entry for the rest of its staleTime. 'total_topics' etc. count ALL of
-- the podcast's topics, not the returned slice (a slice count previously
-- pinned total_pages at 1 and made "Show more" unreachable).
--
-- 'hero_topics' is a separate top-3 user-sourced slice for the hero's preview
-- cards, gated on page_config.hero.show_topics_questions (default false) --
-- not a subset of 'topics' above.

CREATE OR REPLACE FUNCTION public.get_podcast_page_bundle(
  p_slug   TEXT,
  p_limits JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast    JSONB;
  v_podcast_id UUID;
  v_page_config JSONB;
  v_sections    JSONB;
  v_hero        JSONB;

  v_show_nominations BOOLEAN;
  v_show_topics      BOOLEAN;
  v_show_media       BOOLEAN;
  v_show_top_fans    BOOLEAN;
  v_show_episodes    BOOLEAN;

  v_show_stats            BOOLEAN;
  v_show_stat_nominations BOOLEAN;
  v_show_stat_votes       BOOLEAN;
  v_show_stat_questions   BOOLEAN;
  v_show_activity_feed    BOOLEAN;
  v_show_hero_topics      BOOLEAN;
  v_show_hero_top_fans    BOOLEAN;
  v_compute_top_fans      BOOLEAN;

  v_lim_nominations INTEGER;
  v_lim_topics      INTEGER;
  v_lim_media       INTEGER;
  v_lim_episodes    INTEGER;
  v_lim_hero_topics INTEGER;

  v_nominations    JSONB;
  v_total_nominees BIGINT;
  v_topics         JSONB;
  v_hero_topics    JSONB;
  v_total_topics      BIGINT;
  v_total_statements  BIGINT;
  v_total_questions   BIGINT;
  v_media          JSONB;
  v_total_media    BIGINT;
  v_top_fans       JSONB;
  v_episodes       JSONB;
  v_total_episodes BIGINT;

  v_field_counts     JSONB;
  v_signatures_count BIGINT;

  v_trending_cutoff TIMESTAMPTZ;
  v_result          JSONB;
BEGIN
  SELECT to_jsonb(pod), pod.id, pod.page_config
    INTO v_podcast, v_podcast_id, v_page_config
  FROM public.podcasts pod
  WHERE pod.slug = p_slug;

  IF v_podcast_id IS NULL THEN
    RETURN NULL;
  END IF;

  v_sections := v_page_config->'sections';
  v_hero     := v_page_config->'hero';

  v_show_nominations := COALESCE(
    (SELECT (s->>'visible')::boolean
       FROM jsonb_array_elements(COALESCE(v_sections, '[]'::jsonb)) s
      WHERE s->>'id' = 'guest_suggestions'),
    TRUE
  );
  v_show_topics := COALESCE(
    (SELECT (s->>'visible')::boolean
       FROM jsonb_array_elements(COALESCE(v_sections, '[]'::jsonb)) s
      WHERE s->>'id' = 'topics_questions'),
    FALSE
  );
  v_show_media := COALESCE(
    (SELECT (s->>'visible')::boolean
       FROM jsonb_array_elements(COALESCE(v_sections, '[]'::jsonb)) s
      WHERE s->>'id' = 'community_highlights'),
    FALSE
  );
  v_show_top_fans := COALESCE(
    (SELECT (s->>'visible')::boolean
       FROM jsonb_array_elements(COALESCE(v_sections, '[]'::jsonb)) s
      WHERE s->>'id' = 'top_fans'),
    FALSE
  );
  v_show_episodes := COALESCE(
    (SELECT (s->>'visible')::boolean
       FROM jsonb_array_elements(COALESCE(v_sections, '[]'::jsonb)) s
      WHERE s->>'id' = 'latest_episodes'),
    TRUE
  );

  v_show_stats            := COALESCE((v_hero->>'show_stats')::boolean, TRUE);
  v_show_stat_nominations := COALESCE((v_hero->>'show_stat_nominations')::boolean, TRUE);
  v_show_stat_votes       := COALESCE((v_hero->>'show_stat_votes')::boolean, TRUE);
  v_show_stat_questions   := COALESCE((v_hero->>'show_stat_questions')::boolean, FALSE);
  v_show_activity_feed    := COALESCE((v_hero->>'show_activity_feed')::boolean, TRUE);
  -- DEFAULT_V3_HERO.show_topics_questions is false, and V3Hero itself tests
  -- `=== true`, so anything but an explicit true means "don't compute it".
  v_show_hero_topics      := COALESCE((v_hero->>'show_topics_questions')::boolean, FALSE);
  -- The hero's small "Featured Fans" preview card (DEFAULT_V3_HERO.show_top_fans
  -- is false) is a SEPARATE toggle from the body "top_fans" SECTION below, but
  -- both read the exact same leaderboard data. v_compute_top_fans ORs them so
  -- an admin who enables just the hero card (leaving the full section hidden)
  -- still gets a populated key to seed that card from on the server, instead of
  -- the flag rendering with no data because only the section flag was checked.
  v_show_hero_top_fans    := COALESCE((v_hero->>'show_top_fans')::boolean, FALSE);
  v_compute_top_fans      := v_show_top_fans OR v_show_hero_top_fans;

  v_lim_nominations := COALESCE((p_limits->>'nominations')::integer, 12);
  v_lim_topics      := COALESCE((p_limits->>'topics')::integer, 5);
  v_lim_media       := COALESCE((p_limits->>'media')::integer, 12);
  v_lim_episodes    := COALESCE((p_limits->>'episodes')::integer, 12);
  v_lim_hero_topics := COALESCE((p_limits->>'hero_topics')::integer, 3);

  -- ── Nominations (guest_suggestions) ──────────────────────────────────────
  IF v_show_nominations THEN
    SELECT COUNT(*) INTO v_total_nominees
    FROM (
      SELECT 1
      FROM public.nomination_signatures
      WHERE podcast_id = v_podcast_id
      GROUP BY nominee_profile_id
    ) x;

    SELECT jsonb_agg(row_json) INTO v_nominations
    FROM (
      SELECT jsonb_build_object(
        'nominee_profile_id', c.nominee_profile_id,
        'slug',               p2.slug,
        'x_handle',           p2.x_handle,
        'total_count',        c.total_count,
        'period_count',       c.total_count,
        'first_signed_at',    c.first_signed_at,
        'latest_signed_at',   c.latest_signed_at,
        -- Most recent signatures for this nominee, same field set + is_public
        -- gating as GET /api/v2/podcasts/[id]/nominations (limit_signatures
        -- default 4) -- this is what feeds "Featured Fans"
        -- (mapNominationsToV3Contributors reads nomination.votes[].voter), so
        -- the SSR bundle must carry real voter identities on page 1, not an
        -- empty array to be filled in by a later client fetch.
        'signatures',         COALESCE(sig.signatures, '[]'::jsonb)
      ) AS row_json
      FROM (
        SELECT
          ns.nominee_profile_id,
          COUNT(*)::BIGINT   AS total_count,
          MIN(ns.created_at) AS first_signed_at,
          MAX(ns.created_at) AS latest_signed_at
        FROM public.nomination_signatures ns
        WHERE ns.podcast_id = v_podcast_id
        GROUP BY ns.nominee_profile_id
      ) c
      JOIN public.profiles p2 ON p2.id = c.nominee_profile_id
      LEFT JOIN LATERAL (
        -- Plain aggregates can't LIMIT per group, so pull each nominee's most
        -- recent 4 signatures via a per-row correlated subquery, then jsonb_agg
        -- just those.
        SELECT jsonb_agg(
          jsonb_build_object(
            'id',           s.id,
            'signer_id',    s.signer_id,
            'first_name',   CASE WHEN s.is_public THEN s.first_name ELSE NULL END,
            'last_name',    CASE WHEN s.is_public THEN s.last_name ELSE NULL END,
            'is_public',    s.is_public,
            'created_at',   s.created_at,
            'source',       COALESCE(s.source, 'app'),
            'content_url',  s.content_url,
            'signer',       CASE WHEN s.is_public AND sp.id IS NOT NULL THEN jsonb_build_object(
                               'id',         sp.id,
                               'image_url',  sp.image_url,
                               'x_handle',   sp.x_handle,
                               'first_name', sp.first_name,
                               'last_name',  sp.last_name
                             ) ELSE NULL END
          ) ORDER BY s.created_at DESC
        ) AS signatures
        FROM (
          SELECT ns2.*
          FROM public.nomination_signatures ns2
          WHERE ns2.podcast_id = v_podcast_id
            AND ns2.nominee_profile_id = c.nominee_profile_id
          ORDER BY ns2.created_at DESC
          LIMIT 4
        ) s
        LEFT JOIN public.profiles sp ON sp.id = s.signer_id
      ) sig ON TRUE
      ORDER BY c.total_count DESC
      LIMIT v_lim_nominations
    ) t;
  END IF;

  -- ── Topics: per-type first pages + hero preview + totals ──────────────────
  -- ONE pass over this podcast's topics produces all five values. `enriched`
  -- does the vote/comment aggregation once; `ranked` numbers the rows twice --
  -- once across ALL types together in the merged "All" display order (the SSR
  -- page-1 slice) and, within the user-sourced partition, by votes (the hero
  -- preview). Partitioning on the boolean `source IS DISTINCT FROM 'ai'` is
  -- what confines the hero ranking to user-submitted topics without a second
  -- scan; only the TRUE partition is read back out.
  v_trending_cutoff := NOW() - INTERVAL '30 days';

  WITH enriched AS (
    SELECT
      t.id, t.type, t.title, t.description, t.nomination_id, t.podcast_id,
      t.speaker_x_handle, t.creator_id, t.created_at, t.updated_at, t.source,
      COUNT(DISTINCT tv.id) AS votes_count,
      COUNT(DISTINCT tv.id) FILTER (WHERE tv.created_at >= v_trending_cutoff) AS votes_count_period,
      (SELECT COUNT(*) FROM public.topic_comments tc WHERE tc.topic_id = t.id) AS comments_count,
      jsonb_build_object(
        'id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
        'x_handle', p.x_handle, 'image_url', p.image_url, 'username', p.username
      ) AS creator
    FROM public.topics t
    LEFT JOIN public.topic_votes tv ON t.id = tv.topic_id
    LEFT JOIN public.profiles p ON t.creator_id = p.id
    WHERE t.podcast_id = v_podcast_id
    GROUP BY t.id, t.type, t.title, t.description, t.nomination_id, t.podcast_id,
             t.speaker_x_handle, t.creator_id, t.created_at, t.updated_at, t.source,
             p.id, p.first_name, p.last_name, p.x_handle, p.image_url, p.username
  ),
  ranked AS (
    SELECT
      e.type,
      e.source,
      e.created_at,
      e.votes_count,
      e.id,
      jsonb_build_object(
        'id',                 e.id,
        'type',               e.type,
        'title',              e.title,
        'description',        e.description,
        'nomination_id',      e.nomination_id,
        'podcast_id',         e.podcast_id,
        'speaker_x_handle',   e.speaker_x_handle,
        'creator_id',         e.creator_id,
        'created_at',         e.created_at,
        'updated_at',         e.updated_at,
        'votes_count',        e.votes_count,
        'votes_count_period', e.votes_count_period,
        'comments_count',     e.comments_count,
        'has_voted',          FALSE,
        'creator',            e.creator,
        'source',             e.source
      ) AS topic_json,
      -- Same expression as get_topics_with_stats' most_upvoted ORDER BY, which
      -- serves page 2 -- see the ORDERING note at the top of this file. Both
      -- types together (no PARTITION BY type) -- this is the merged "All" list.
      ROW_NUMBER() OVER (
        ORDER BY e.votes_count DESC, e.created_at DESC,
                 (e.source IS DISTINCT FROM 'ai') DESC, e.id
      ) AS rn_all,
      ROW_NUMBER() OVER (
        PARTITION BY (e.source IS DISTINCT FROM 'ai')
        ORDER BY e.votes_count DESC, e.created_at DESC, e.id
      ) AS rn_hero
    FROM enriched e
  )
  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE type = 'statement'),
    COUNT(*) FILTER (WHERE type = 'question'),
    jsonb_agg(topic_json ORDER BY votes_count DESC, created_at DESC,
                                  (source IS DISTINCT FROM 'ai') DESC, id)
      FILTER (WHERE rn_all <= v_lim_topics),
    jsonb_agg(topic_json ORDER BY votes_count DESC, created_at DESC, id)
      FILTER (WHERE v_show_hero_topics
                AND source IS DISTINCT FROM 'ai'
                AND rn_hero <= v_lim_hero_topics)
  INTO
    v_total_topics, v_total_statements, v_total_questions,
    v_topics, v_hero_topics
  FROM ranked;

  -- ── Media (community_highlights) — both asset_type='media' and 'link' ────
  IF v_show_media THEN
    SELECT COUNT(*) INTO v_total_media
    FROM public.podcast_embedded_media
    WHERE podcast_id = v_podcast_id
      AND status = 'approved'
      AND show_on_podcast = true
      AND asset_type IN ('media', 'link');

    -- jsonb_build_object (not row_to_json(m)) so a "submitter" object can be
    -- nested onto each row: LEFT JOIN profiles on creator_id (nullable --
    -- admin/AI-seeded rows have none, same as topics' "creator") and, when
    -- resolved, shape it identically to nominations' signatures[].signer
    -- above (id/first_name/last_name/x_handle/image_url) plus `slug`, so the
    -- component and the /api/v2/embedded-media route (which serves "Show
    -- more" pages 2+) can render "submitted by <name>" without a client
    -- fetch. Every column row_to_json(*) used to return is still here.
    SELECT jsonb_agg(row_json) INTO v_media
    FROM (
      SELECT jsonb_build_object(
        'id',                 m.id,
        'podcast_id',         m.podcast_id,
        'x_handle',           m.x_handle,
        'asset_url',          m.asset_url,
        'asset_type',         m.asset_type,
        'description',        m.description,
        'status',             m.status,
        'order',              m."order",
        'show_on_podcast',    m.show_on_podcast,
        'show_on_speaker',    m.show_on_speaker,
        'show_on_nomination', m.show_on_nomination,
        'creator_id',         m.creator_id,
        'approver_id',        m.approver_id,
        'approved_at',        m.approved_at,
        'created_at',         m.created_at,
        'updated_at',         m.updated_at,
        'submitter', CASE WHEN mp.id IS NOT NULL THEN jsonb_build_object(
                       'id',         mp.id,
                       'first_name', mp.first_name,
                       'last_name',  mp.last_name,
                       'x_handle',   mp.x_handle,
                       'image_url',  mp.image_url,
                       'slug',       mp.slug
                     ) ELSE NULL END
      ) AS row_json
      FROM public.podcast_embedded_media m
      LEFT JOIN public.profiles mp ON mp.id = m.creator_id
      WHERE m.podcast_id = v_podcast_id
        AND m.status = 'approved'
        AND m.show_on_podcast = true
        AND m.asset_type IN ('media', 'link')
      ORDER BY m."order" ASC, m.created_at DESC
      LIMIT v_lim_media
    ) m;
  END IF;

  -- ── Top fans (top_fans leaderboard) ───────────────────────────────────────
  -- Podcast-wide: grouped directly over ALL of this podcast's
  -- nomination_signatures, not sampled from the 'nominations'/'signatures'
  -- data above (see the top-of-file comment on why that would undercount).
  -- signer_id IS NOT NULL excludes anonymous signatures, which have no
  -- identity to show on a named leaderboard (mirrors
  -- mapNominationsToV3Contributors' own "no voter id, skip" behavior).
  -- Computed when EITHER the body section OR the hero preview card wants it
  -- (v_compute_top_fans) — see that variable's own comment above.
  IF v_compute_top_fans THEN
    SELECT jsonb_agg(row_json) INTO v_top_fans
    FROM (
      SELECT jsonb_build_object(
        'signer_id',  f.signer_id,
        'points',     f.points,
        'first_name', p3.first_name,
        'last_name',  p3.last_name,
        'x_handle',   p3.x_handle,
        'image_url',  p3.image_url
      ) AS row_json
      FROM (
        SELECT ns3.signer_id, COUNT(*)::BIGINT AS points
        FROM public.nomination_signatures ns3
        WHERE ns3.podcast_id = v_podcast_id
          AND ns3.signer_id IS NOT NULL
        GROUP BY ns3.signer_id
        ORDER BY COUNT(*) DESC
        LIMIT 10
      ) f
      JOIN public.profiles p3 ON p3.id = f.signer_id
      ORDER BY f.points DESC
    ) t;
  END IF;

  -- ── Episodes (latest_episodes) — plain table-first read, no RSS sync ─────
  IF v_show_episodes THEN
    SELECT COUNT(*) INTO v_total_episodes
    FROM public.episodes
    WHERE podcast_id = v_podcast_id;

    SELECT jsonb_agg(row_to_json(ep)) INTO v_episodes
    FROM (
      SELECT id, guid, title, description, date_published, duration_seconds,
             audio_url, episode_url, image_url, slug, categories, tags, youtube_url
      FROM public.episodes
      WHERE podcast_id = v_podcast_id
      ORDER BY date_published DESC NULLS LAST
      LIMIT v_lim_episodes
    ) ep;
  END IF;

  -- ── Hero stat counts (always computed; display gating is hero_flags) ─────
  SELECT jsonb_agg(row_to_json(fc)) INTO v_field_counts
  FROM public.get_nomination_field_counts(v_podcast_id) fc;

  SELECT COUNT(*) INTO v_signatures_count
  FROM public.nomination_signatures
  WHERE podcast_id = v_podcast_id;

  v_result := jsonb_build_object(
    'podcast',                     v_podcast,
    'field_counts',                COALESCE(v_field_counts, '[]'::jsonb),
    'nomination_signatures_count', COALESCE(v_signatures_count, 0),
    -- Same number as total_topics below; kept as its own key because it is the
    -- "questions covered" HERO STAT, which is computed regardless of whether
    -- the topics_questions section is visible.
    'topics_count',                COALESCE(v_total_topics, 0),
    'limits', jsonb_build_object(
      'nominations', v_lim_nominations,
      'topics',      v_lim_topics,
      'media',       v_lim_media,
      'episodes',    v_lim_episodes,
      'hero_topics', v_lim_hero_topics
    ),
    'hero_flags', jsonb_build_object(
      'show_stats',            v_show_stats,
      'show_stat_nominations', v_show_stat_nominations,
      'show_stat_votes',       v_show_stat_votes,
      'show_stat_questions',   v_show_stat_questions,
      'show_activity_feed',    v_show_activity_feed,
      'show_topics_questions', v_show_hero_topics
    )
  );

  -- Present only when the hero actually renders these cards; see the
  -- 'hero_topics' note at the top of this file.
  IF v_show_hero_topics THEN
    v_result := v_result || jsonb_build_object(
      'hero_topics', COALESCE(v_hero_topics, '[]'::jsonb)
    );
  END IF;

  IF v_show_nominations THEN
    v_result := v_result || jsonb_build_object(
      'nominations',    COALESCE(v_nominations, '[]'::jsonb),
      'total_nominees', COALESCE(v_total_nominees, 0)
    );
  END IF;

  IF v_show_topics THEN
    v_result := v_result || jsonb_build_object(
      'topics',            COALESCE(v_topics, '[]'::jsonb),
      'total_topics',      COALESCE(v_total_topics, 0),
      'total_statements',  COALESCE(v_total_statements, 0),
      'total_questions',   COALESCE(v_total_questions, 0)
    );
  END IF;

  IF v_show_media THEN
    v_result := v_result || jsonb_build_object(
      'media',       COALESCE(v_media, '[]'::jsonb),
      'total_media', COALESCE(v_total_media, 0)
    );
  END IF;

  IF v_compute_top_fans THEN
    v_result := v_result || jsonb_build_object(
      'top_fans', COALESCE(v_top_fans, '[]'::jsonb)
    );
  END IF;

  IF v_show_episodes THEN
    v_result := v_result || jsonb_build_object(
      'episodes',       COALESCE(v_episodes, '[]'::jsonb),
      'total_episodes', COALESCE(v_total_episodes, 0)
    );
  END IF;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_podcast_page_bundle(TEXT, JSONB)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_podcast_page_bundle(TEXT, JSONB) IS
'Podcast detail page SSR bundle, resolved by slug. See this migration''s
header comment for the key list, gating, and ordering invariants.';

-- ═══════════════════════════════════════════════════════════════════════════
-- get_topics_with_stats: serves page 2+ of GET /api/v2/topics. Its
-- 'most_upvoted' ordering (votes_count DESC, created_at DESC, source IS
-- DISTINCT FROM 'ai' DESC, id) must stay identical to the bundle's merged
-- topics ORDER BY above -- otherwise page 2 offsets into a different
-- sequence and duplicates/skips rows. AI-ness is a late tiebreak (not
-- leading) per "first votes, then most recent, then non-ai-suggested
-- stuff"; id is a final tiebreak so the order is total. Body otherwise
-- verbatim from 20260702140000_nomination_read_rpcs_profile_keyed.sql.

CREATE OR REPLACE FUNCTION get_topics_with_stats(
  p_nomination_id UUID DEFAULT NULL,
  p_podcast_id UUID DEFAULT NULL,
  p_speaker_x_handle TEXT DEFAULT NULL,
  p_type TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'most_upvoted',
  p_trending_days INTEGER DEFAULT 7,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0,
  p_user_id UUID DEFAULT NULL,
  p_speaker_profile_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  type TEXT,
  title TEXT,
  description TEXT,
  nomination_id UUID,
  podcast_id UUID,
  speaker_x_handle TEXT,
  creator_id UUID,
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE,
  votes_count BIGINT,
  votes_count_period BIGINT,
  comments_count BIGINT,
  has_voted BOOLEAN,
  creator JSONB,
  source TEXT
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  trending_cutoff TIMESTAMP WITH TIME ZONE;
BEGIN
  trending_cutoff := NOW() - (p_trending_days || ' days')::INTERVAL;

  RETURN QUERY
  WITH topic_stats AS (
    SELECT
      t.id,
      t.type,
      t.title,
      t.description,
      t.nomination_id,
      t.podcast_id,
      t.speaker_x_handle,
      t.creator_id,
      t.created_at,
      t.updated_at,
      t.source,
      COALESCE(COUNT(DISTINCT tv.id), 0) AS votes_count,
      COALESCE(COUNT(DISTINCT tv.id) FILTER (WHERE tv.created_at >= trending_cutoff), 0) AS votes_count_period,
      COALESCE((SELECT COUNT(*) FROM public.topic_comments tc WHERE tc.topic_id = t.id), 0) AS comments_count,
      CASE
        WHEN p_user_id IS NOT NULL THEN
          EXISTS (SELECT 1 FROM public.topic_votes uv WHERE uv.topic_id = t.id AND uv.voter_id = p_user_id)
        ELSE FALSE
      END AS has_voted,
      jsonb_build_object(
        'id', p.id,
        'first_name', p.first_name,
        'last_name', p.last_name,
        'x_handle', p.x_handle,
        'image_url', p.image_url,
        'username', p.username
      ) AS creator
    FROM public.topics t
    LEFT JOIN public.topic_votes tv ON t.id = tv.topic_id
    LEFT JOIN public.profiles p ON t.creator_id = p.id
    WHERE
      (p_nomination_id IS NULL OR t.nomination_id = p_nomination_id)
      AND (p_podcast_id IS NULL OR t.podcast_id = p_podcast_id)
      AND (p_speaker_x_handle IS NULL OR LOWER(t.speaker_x_handle) = LOWER(p_speaker_x_handle))
      AND (p_speaker_profile_id IS NULL OR t.speaker_profile_id = p_speaker_profile_id)
      AND (p_type IS NULL OR t.type = p_type)
    GROUP BY t.id, t.type, t.title, t.description, t.nomination_id, t.podcast_id,
             t.speaker_x_handle, t.creator_id, t.created_at, t.updated_at, t.source,
             p.id, p.first_name, p.last_name, p.x_handle, p.image_url, p.username
  )
  SELECT
    ts.id,
    ts.type,
    ts.title,
    ts.description,
    ts.nomination_id,
    ts.podcast_id,
    ts.speaker_x_handle,
    ts.creator_id,
    ts.created_at,
    ts.updated_at,
    ts.votes_count,
    ts.votes_count_period,
    ts.comments_count,
    ts.has_voted,
    ts.creator,
    ts.source
  FROM topic_stats ts
  ORDER BY
    CASE p_sort
      WHEN 'most_upvoted' THEN ts.votes_count
      WHEN 'trending' THEN ts.votes_count_period
      ELSE 0
    END DESC,
    CASE p_sort
      WHEN 'most_recent' THEN EXTRACT(EPOCH FROM ts.created_at)
      ELSE 0
    END DESC,
    ts.created_at DESC,
    (ts.source IS DISTINCT FROM 'ai') DESC,
    ts.id
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

COMMENT ON FUNCTION get_topics_with_stats(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, UUID, UUID) IS
'Topics with vote/comment stats. See this migration''s header comment above
this function for the ordering agreement with get_podcast_page_bundle.';
