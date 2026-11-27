-- get_podcast_activity_feed: one round trip for the podcast/guest activity
-- feed, replacing what assemblePodcastActivity() (lib/podcast/assembleActivity.ts)
-- did as SIX PostgREST round trips in two sequential waves -- three source
-- reads (signatures, topics, videos), then three profiles lookups that
-- DEPENDED on the ids the first three collected, so the second wave could not
-- start until the first one finished.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY THIS CAN BE ONE FUNCTION WHEN THE ARCHITECTURE DOC SAID IT COULDN'T
-- ─────────────────────────────────────────────────────────────────────────────
-- docs/architecture/nomination-page-ssr.md previously refused to fold the
-- activity feed into any bundle RPC because every other bundle is SECURITY
-- DEFINER (custom_share_templates and similar have no anon grant), and a
-- DEFINER copy of the activity feed would bypass nomination_signatures' RLS
-- and serve a non-public signer's name to an anonymous visitor.
--
-- This function is SECURITY INVOKER (the default -- stated explicitly so a
-- future edit doesn't "fix" it to DEFINER by habit). It runs as whatever role
-- called it, so nomination_signatures' existing RLS
-- ("Public read access for public signatures" USING (is_public = true), see
-- 20260116000001_petition_style_nominations.sql) still applies exactly as it
-- does to the three .from() calls this replaces. Anonymous callers see the
-- identical row set they always did; the privacy boundary is unchanged
-- because it was never re-implemented here, only inherited.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- IDS, SLUGS, AND x_handle ALL ACCEPTED -- NOT SLUG-ONLY
-- ─────────────────────────────────────────────────────────────────────────────
-- Every sibling nomination-page bundle is slug-only (CLAUDE.md's "slug is the
-- identity" rule). This function is deliberately NOT slug-only, because it has
-- a second caller that only ever has ids: GET /api/v2/podcasts/[id]/activity
-- (pages/api/v2/podcasts/[id]/activity.ts) is a public, already-shipped route
-- addressed by UUID, and lib/load-podcast-detail.ts calls the same TS wrapper
-- with a podcast id it already resolved. Forcing a slug round trip onto
-- callers that already hold the id would be the DUPLICATE-IDENTITY-RESOLUTION
-- pattern CLAUDE.md's "single canonical source per concept" rule elsewhere
-- calls out as tech debt, not something to introduce fresh.
--
-- Precedence mirrors what assembleActivity.ts already did, unchanged:
--   podcast:  p_podcast_id wins; else resolved from p_podcast_slug.
--   nominee:  p_nominee_profile_id wins; else p_nominee_slug resolves to an
--             id; else p_nominee_x_handle is used as the legacy ILIKE filter
--             (assembleActivity.ts:68-72). All three nominee params NULL means
--             the whole-podcast feed (used by the podcast detail page).
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHAT IS PRESERVED EXACTLY, AND WHY IT HAS TO BE
-- ─────────────────────────────────────────────────────────────────────────────
-- This is a projection of assembleActivity.ts's TS logic into SQL, not a
-- redesign -- CLAUDE.md requires one definition of the feed, and the TS
-- wrapper (lib/podcast/assembleActivity.ts) keeps its exact signature and
-- return type so its three call sites (this page's gSSP, the podcast detail
-- page's loader, and the /activity API route) are untouched. That means this
-- function must reproduce, not approximate:
--   * the actor-name fallback ladder (is_public display_name -> is_public
--     first/last -> signer's profile name -> signer's @handle -> "A supporter")
--   * the canonical-id-first nominee lookup (nominee_profile_id before the
--     legacy x_handle join, so X-less nominees resolve)
--   * the round-robin interleave across vote/topic/question/video_testimonial
--     so the feed doesn't cluster by type
--   * the LIMIT applying to the INTERLEAVED result, not to any one source

CREATE OR REPLACE FUNCTION public.get_podcast_activity_feed(
  p_podcast_id         UUID DEFAULT NULL,
  p_podcast_slug       TEXT DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL,
  p_nominee_slug       TEXT DEFAULT NULL,
  p_nominee_x_handle   TEXT DEFAULT NULL,
  p_limit              INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id UUID;
  v_nominee_id UUID;
  v_nominee_handle TEXT;
  v_limit INTEGER;
  v_per_source_limit INTEGER;

  v_activities JSONB;
BEGIN
  -- ── Resolve identity: ids win, slugs/handle are the fallback ──────────────
  v_podcast_id := p_podcast_id;
  IF v_podcast_id IS NULL AND p_podcast_slug IS NOT NULL THEN
    SELECT id INTO v_podcast_id FROM public.podcasts WHERE slug = p_podcast_slug;
  END IF;
  IF v_podcast_id IS NULL THEN
    RETURN jsonb_build_object('activities', '[]'::jsonb);
  END IF;

  v_nominee_id := p_nominee_profile_id;
  IF v_nominee_id IS NULL AND p_nominee_slug IS NOT NULL THEN
    SELECT id INTO v_nominee_id FROM public.profiles WHERE slug = p_nominee_slug;
  END IF;

  -- Legacy handle filter, only reached when no id resolved -- same precedence
  -- as assembleActivity.ts's `opts.speakerProfileId ?? speakerXHandle` chain.
  -- Normalized to exactly one leading '@', lowercase -- the same form
  -- formatTwitterHandle()/normalizeHandle() produce in the TS version, which
  -- this function's ILIKE comparisons below must match byte-for-byte (the raw
  -- x_handle columns on nomination_signatures/topics/nomination_videos are
  -- compared as-is, unmodified, exactly as `.ilike(col, value)` did).
  v_nominee_handle := CASE
    WHEN v_nominee_id IS NULL AND p_nominee_x_handle IS NOT NULL AND trim(p_nominee_x_handle) <> ''
      THEN '@' || lower(regexp_replace(trim(p_nominee_x_handle), '^@+', ''))
    ELSE NULL
  END;

  v_limit := LEAST(COALESCE(p_limit, 30), 100);
  -- Each source is fetched up to the full limit (matching assembleActivity.ts,
  -- which applies `.limit(limit)` to each of the three source queries
  -- independently, then interleaves and slices the combined result).
  v_per_source_limit := v_limit;

  WITH
  sig_src AS (
    SELECT
      ns.id, ns.x_handle, ns.nominee_profile_id, ns.comment, ns.created_at,
      ns.signer_id, ns.first_name, ns.last_name, ns.display_name, ns.is_public
    FROM public.nomination_signatures ns
    WHERE ns.podcast_id = v_podcast_id
      AND (v_nominee_id IS NULL AND v_nominee_handle IS NULL
           OR (v_nominee_id IS NOT NULL AND ns.nominee_profile_id = v_nominee_id)
           OR (v_nominee_id IS NULL AND v_nominee_handle IS NOT NULL
               AND lower(ns.x_handle) ILIKE v_nominee_handle))
    ORDER BY ns.created_at DESC
    LIMIT v_per_source_limit
  ),
  topic_src AS (
    SELECT
      t.id, t.type, t.title, t.speaker_x_handle, t.speaker_profile_id,
      t.created_at, t.creator_id
    FROM public.topics t
    WHERE t.podcast_id = v_podcast_id
      AND t.source IS DISTINCT FROM 'ai'
      AND (v_nominee_id IS NULL AND v_nominee_handle IS NULL
           OR (v_nominee_id IS NOT NULL AND t.speaker_profile_id = v_nominee_id)
           OR (v_nominee_id IS NULL AND v_nominee_handle IS NOT NULL
               AND lower(t.speaker_x_handle) ILIKE ('%' || v_nominee_handle || '%')))
    ORDER BY t.created_at DESC
    LIMIT v_per_source_limit
  ),
  video_src AS (
    SELECT
      nv.id, nv.x_handle, nv.nominee_profile_id, nv.media_type,
      nv.signature_id, nv.created_at,
      sig.signer_id AS sig_signer_id, sig.first_name AS sig_first_name,
      sig.last_name AS sig_last_name, sig.display_name AS sig_display_name,
      sig.is_public AS sig_is_public
    FROM public.nomination_videos nv
    LEFT JOIN public.nomination_signatures sig ON sig.id = nv.signature_id
    WHERE nv.podcast_id = v_podcast_id
      AND nv.status = 'ready'
      AND nv.moderation_status = 'approved'
      AND (v_nominee_id IS NULL AND v_nominee_handle IS NULL
           OR (v_nominee_id IS NOT NULL AND nv.nominee_profile_id = v_nominee_id)
           OR (v_nominee_id IS NULL AND v_nominee_handle IS NOT NULL
               AND lower(nv.x_handle) ILIKE v_nominee_handle))
    ORDER BY nv.created_at DESC
    LIMIT v_per_source_limit
  ),
  -- ── Name resolution, exactly the three lookups assembleActivity.ts made ───
  wanted_user_ids AS (
    SELECT signer_id AS id FROM sig_src WHERE signer_id IS NOT NULL
    UNION
    SELECT creator_id FROM topic_src WHERE creator_id IS NOT NULL
    UNION
    SELECT sig_signer_id FROM video_src WHERE sig_signer_id IS NOT NULL
  ),
  -- These name-resolution handles are the ACTIVITY's target (the nominee the
  -- vote/topic/video is about), never the actor -- same scope as
  -- assembleActivity.ts's `xHandles` set, which only ever collects
  -- sig.x_handle / topic.speaker_x_handle / video.x_handle, not a creator's.
  -- Normalized the same way as v_nominee_handle above (exactly one leading
  -- '@', lowercase) to match `.in("x_handle", Array.from(xHandles))` against
  -- profiles.x_handle, which CLAUDE.md documents as canonically stored in
  -- that same '@lowercase' form.
  wanted_handles AS (
    SELECT '@' || lower(regexp_replace(x_handle, '^@+', '')) AS handle FROM sig_src WHERE x_handle IS NOT NULL
    UNION
    SELECT '@' || lower(regexp_replace(speaker_x_handle, '^@+', '')) FROM topic_src WHERE speaker_x_handle IS NOT NULL
    UNION
    SELECT '@' || lower(regexp_replace(x_handle, '^@+', '')) FROM video_src WHERE x_handle IS NOT NULL
  ),
  wanted_nominee_ids AS (
    SELECT nominee_profile_id AS id FROM sig_src WHERE nominee_profile_id IS NOT NULL
    UNION
    SELECT speaker_profile_id FROM topic_src WHERE speaker_profile_id IS NOT NULL
    UNION
    SELECT nominee_profile_id FROM video_src WHERE nominee_profile_id IS NOT NULL
  ),
  profiles_by_id AS (
    SELECT p.id, p.first_name, p.last_name, p.username, p.image_url, p.x_handle
    FROM public.profiles p
    JOIN wanted_user_ids w ON w.id = p.id
  ),
  -- Exact match against the RAW profiles.x_handle column, unmodified -- the
  -- same as `.in("x_handle", Array.from(xHandles))`, which does a plain `=
  -- ANY(...)` with no case-folding on the profiles side.
  profiles_by_handle AS (
    SELECT p.x_handle AS handle_key,
           p.first_name, p.last_name, p.image_url, p.x_handle
    FROM public.profiles p
    JOIN wanted_handles w ON w.handle = p.x_handle
  ),
  nominees_by_id AS (
    SELECT p.id, p.first_name, p.last_name, p.image_url, p.x_handle
    FROM public.profiles p
    JOIN wanted_nominee_ids w ON w.id = p.id
  ),
  -- ── Assemble each source into the shared PodcastActivity shape ────────────
  vote_activities AS (
    SELECT
      s.id::text AS id,
      'vote'::text AS type,
      s.created_at,
      jsonb_build_object(
        'name', CASE
          WHEN s.is_public AND s.display_name IS NOT NULL THEN s.display_name
          WHEN s.is_public AND s.first_name IS NOT NULL
            THEN CASE WHEN s.last_name IS NOT NULL THEN s.first_name || ' ' || s.last_name ELSE s.first_name END
          WHEN signer.id IS NOT NULL AND COALESCE(signer.first_name, signer.username, signer.x_handle) IS NOT NULL
            THEN COALESCE(
              CASE WHEN signer.first_name IS NOT NULL AND signer.last_name IS NOT NULL
                   THEN signer.first_name || ' ' || signer.last_name
                   ELSE signer.first_name END,
              signer.username,
              '@' || regexp_replace(signer.x_handle, '^@', '')
            )
          WHEN signer.x_handle IS NOT NULL THEN '@' || regexp_replace(signer.x_handle, '^@', '')
          ELSE 'A supporter'
        END,
        'image_url', signer.image_url,
        'x_handle', signer.x_handle
      ) AS actor,
      jsonb_build_object(
        'name', COALESCE(
          nominee.first_name || CASE WHEN nominee.last_name IS NOT NULL THEN ' ' || nominee.last_name ELSE '' END,
          CASE WHEN nominee.x_handle IS NOT NULL THEN '@' || regexp_replace(nominee.x_handle, '^@', '') END,
          nominee_h.first_name || CASE WHEN nominee_h.last_name IS NOT NULL THEN ' ' || nominee_h.last_name ELSE '' END,
          CASE WHEN nominee_h.x_handle IS NOT NULL THEN '@' || regexp_replace(nominee_h.x_handle, '^@', '') END,
          CASE WHEN s.x_handle IS NOT NULL THEN '@' || regexp_replace(s.x_handle, '^@', '') END,
          'A guest'
        ),
        'image_url', COALESCE(nominee.image_url, nominee_h.image_url),
        'x_handle', s.x_handle
      ) AS target,
      s.comment AS detail
    FROM sig_src s
    LEFT JOIN profiles_by_id signer ON signer.id = s.signer_id
    LEFT JOIN nominees_by_id nominee ON nominee.id = s.nominee_profile_id
    LEFT JOIN profiles_by_handle nominee_h
      ON s.nominee_profile_id IS NULL
         AND nominee_h.handle_key = '@' || lower(regexp_replace(s.x_handle, '^@+', ''))
  ),
  topic_activities AS (
    SELECT
      t.id::text AS id,
      CASE WHEN t.type = 'question' THEN 'question' ELSE 'topic' END AS type,
      t.created_at,
      jsonb_build_object(
        'name', COALESCE(
          CASE WHEN creator.first_name IS NOT NULL AND creator.last_name IS NOT NULL
               THEN creator.first_name || ' ' || creator.last_name
               ELSE creator.first_name END,
          CASE WHEN creator.x_handle IS NOT NULL THEN '@' || regexp_replace(creator.x_handle, '^@', '') END,
          'A supporter'
        ),
        'image_url', creator.image_url,
        'x_handle', creator.x_handle
      ) AS actor,
      jsonb_build_object(
        'name', COALESCE(
          speaker.first_name || CASE WHEN speaker.last_name IS NOT NULL THEN ' ' || speaker.last_name ELSE '' END,
          CASE WHEN speaker.x_handle IS NOT NULL THEN '@' || regexp_replace(speaker.x_handle, '^@', '') END,
          speaker_h.first_name || CASE WHEN speaker_h.last_name IS NOT NULL THEN ' ' || speaker_h.last_name ELSE '' END,
          CASE WHEN speaker_h.x_handle IS NOT NULL THEN '@' || regexp_replace(speaker_h.x_handle, '^@', '') END,
          CASE WHEN t.speaker_x_handle IS NOT NULL THEN '@' || regexp_replace(t.speaker_x_handle, '^@', '') END,
          'A guest'
        ),
        'image_url', COALESCE(speaker.image_url, speaker_h.image_url),
        'x_handle', t.speaker_x_handle
      ) AS target,
      t.title AS detail
    FROM topic_src t
    LEFT JOIN profiles_by_id creator ON creator.id = t.creator_id
    LEFT JOIN nominees_by_id speaker ON speaker.id = t.speaker_profile_id
    LEFT JOIN profiles_by_handle speaker_h
      ON t.speaker_profile_id IS NULL
         AND speaker_h.handle_key = '@' || lower(regexp_replace(t.speaker_x_handle, '^@+', ''))
  ),
  video_activities AS (
    SELECT
      ('video-' || v.id::text) AS id,
      'video_testimonial'::text AS type,
      v.created_at,
      jsonb_build_object(
        'name', CASE
          WHEN v.sig_is_public AND v.sig_display_name IS NOT NULL THEN v.sig_display_name
          WHEN v.sig_is_public AND v.sig_first_name IS NOT NULL
            THEN CASE WHEN v.sig_last_name IS NOT NULL THEN v.sig_first_name || ' ' || v.sig_last_name ELSE v.sig_first_name END
          WHEN signer.id IS NOT NULL AND COALESCE(signer.first_name, signer.username, signer.x_handle) IS NOT NULL
            THEN COALESCE(
              CASE WHEN signer.first_name IS NOT NULL AND signer.last_name IS NOT NULL
                   THEN signer.first_name || ' ' || signer.last_name
                   ELSE signer.first_name END,
              signer.username,
              '@' || regexp_replace(signer.x_handle, '^@', '')
            )
          ELSE 'A supporter'
        END,
        'image_url', signer.image_url,
        'x_handle', signer.x_handle
      ) AS actor,
      jsonb_build_object(
        'name', COALESCE(
          nominee.first_name || CASE WHEN nominee.last_name IS NOT NULL THEN ' ' || nominee.last_name ELSE '' END,
          CASE WHEN nominee.x_handle IS NOT NULL THEN '@' || regexp_replace(nominee.x_handle, '^@', '') END,
          nominee_h.first_name || CASE WHEN nominee_h.last_name IS NOT NULL THEN ' ' || nominee_h.last_name ELSE '' END,
          CASE WHEN nominee_h.x_handle IS NOT NULL THEN '@' || regexp_replace(nominee_h.x_handle, '^@', '') END,
          CASE WHEN v.x_handle IS NOT NULL THEN '@' || regexp_replace(v.x_handle, '^@', '') END,
          'A guest'
        ),
        'image_url', COALESCE(nominee.image_url, nominee_h.image_url),
        'x_handle', v.x_handle
      ) AS target,
      ('Shared a ' || CASE WHEN v.media_type = 'audio' THEN 'audio' ELSE 'video' END || ' testimonial') AS detail
    FROM video_src v
    LEFT JOIN profiles_by_id signer ON signer.id = v.sig_signer_id
    LEFT JOIN nominees_by_id nominee ON nominee.id = v.nominee_profile_id
    LEFT JOIN profiles_by_handle nominee_h
      ON v.nominee_profile_id IS NULL
         AND nominee_h.handle_key = '@' || lower(regexp_replace(v.x_handle, '^@+', ''))
  ),
  -- ── Round-robin interleave, same as assembleActivity.ts's byType grouping ─
  ranked AS (
    SELECT *, row_number() OVER (PARTITION BY type ORDER BY created_at DESC) AS rn,
           row_number() OVER (ORDER BY created_at DESC) AS tiebreak
    FROM (
      SELECT * FROM vote_activities
      UNION ALL
      SELECT * FROM topic_activities
      UNION ALL
      SELECT * FROM video_activities
    ) all_activities
  )
  SELECT jsonb_build_object(
    'activities',
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', id, 'type', type, 'actor', actor, 'target', target,
          'detail', detail, 'created_at', created_at
        )
        ORDER BY rn ASC, tiebreak ASC
      ),
      '[]'::jsonb
    )
  )
  INTO v_activities
  FROM (
    SELECT * FROM ranked WHERE rn <= v_limit ORDER BY rn ASC, tiebreak ASC LIMIT v_limit
  ) limited;

  RETURN COALESCE(v_activities, jsonb_build_object('activities', '[]'::jsonb));
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_podcast_activity_feed(UUID, TEXT, UUID, TEXT, TEXT, INTEGER)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_podcast_activity_feed(UUID, TEXT, UUID, TEXT, TEXT, INTEGER) IS
'One-round-trip replacement for assemblePodcastActivity()''s six sequential
PostgREST calls. SECURITY INVOKER (not DEFINER) so nomination_signatures'' own
RLS (is_public = true for anon) still applies -- unlike the other nomination-page
bundles, which must be DEFINER and therefore cannot read this table safely.
Accepts EITHER ids or slugs/x_handle (ids win) because it has two call shapes:
the nomination page''s gSSP (slug-addressed) and the podcast detail page /
GET /api/v2/podcasts/[id]/activity (id-addressed). See
lib/podcast/assembleActivity.ts for the thin TS wrapper every caller uses.';
