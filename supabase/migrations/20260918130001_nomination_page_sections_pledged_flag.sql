-- get_nomination_page_sections: add a per-row `pledged`/`pledge_amount_cents`
-- flag to `signatures` and `featured_signatures`, sourced from
-- get_nomination_pledged_profile_ids (20260918130000) -- the pledge-side
-- twin of 20260918100001's boosted flag, same bug, same fix, applied to
-- pledges. See that migration's header for the full incident writeup; not
-- repeated here.
--
-- This is what lets the sticky supporters rail (built client-side over this
-- page's signatures) attach a correct pledge amount to a visible supporter
-- WITHOUT scanning a separately-capped, amount-ranked pledge board: the flag
-- now travels with the signature row itself, computed against exactly this
-- page's signer ids. The pledge board fetch (get_nomination_page_pledging /
-- useNominationPledgeData) still exists and still runs -- it feeds the
-- Pledging tab's podium view and the Pledges section's hexagon stack, which
-- are legitimately "top N" surfaces -- it simply stops being asked to also
-- answer "did this specific visible person pledge", which was never a
-- top-N question.
--
-- Everything else in this function is byte-for-byte the same as
-- 20260918100001 -- only the two signature-list blocks change.
CREATE OR REPLACE FUNCTION public.get_nomination_page_sections(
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
  v_podcast_id  UUID;
  v_nominee_id  UUID;
  v_page_config JSONB;
  v_sections    JSONB;

  v_show_shape   BOOLEAN;
  v_show_context BOOLEAN;
  v_show_deep    BOOLEAN;
  v_show_catal   BOOLEAN;
  v_show_updates BOOLEAN;
  v_show_videos  BOOLEAN;

  v_lim_topics              INTEGER;
  v_lim_signatures          INTEGER;
  v_lim_featured_signatures INTEGER;
  v_lim_videos              INTEGER;
  v_lim_media               INTEGER;
  v_lim_links               INTEGER;
  v_lim_catalysts           INTEGER;
  v_lim_updates             INTEGER;

  v_topics          JSONB;
  v_questions       JSONB;
  v_total_topics    BIGINT;
  v_total_questions BIGINT;

  v_media       JSONB;
  v_total_media BIGINT;
  v_links       JSONB;
  v_total_links BIGINT;

  v_signatures       JSONB;
  v_total_signatures BIGINT;

  v_featured_signatures       JSONB;
  v_total_featured_signatures BIGINT;

  v_catalysts       JSONB;
  v_total_catalysts BIGINT;
  v_updates         JSONB;
  v_total_updates   BIGINT;

  v_videos       JSONB;
  v_total_videos BIGINT;
BEGIN
  SELECT pod.id INTO v_podcast_id
  FROM public.podcasts pod WHERE pod.slug = p_podcast_slug LIMIT 1;
  IF v_podcast_id IS NULL THEN RETURN NULL; END IF;

  SELECT p.id INTO v_nominee_id
  FROM public.profiles p WHERE p.slug = p_nominee_slug LIMIT 1;
  IF v_nominee_id IS NULL THEN RETURN NULL; END IF;

  SELECT m.page_config INTO v_page_config
  FROM public.podcast_nomination_metadata m
  WHERE m.podcast_id = v_podcast_id
    AND m.nominee_profile_id = v_nominee_id
  LIMIT 1;

  -- Identical resolution to core's, deliberately: the two functions must agree
  -- on what is visible or one will seed a cache entry the other's gate hid.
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

  v_show_shape   := COALESCE((v_sections->>'shape')::boolean, FALSE);
  v_show_context := COALESCE((v_sections->>'context')::boolean, FALSE);
  v_show_deep    := COALESCE((v_sections->>'deep_dive')::boolean, FALSE);
  v_show_catal   := COALESCE((v_sections->>'catalysts')::boolean, FALSE);
  v_show_updates := COALESCE((v_sections->>'updates')::boolean, FALSE);
  v_show_videos  := COALESCE((v_sections->>'featured_videos')::boolean, FALSE);

  v_lim_topics              := COALESCE((p_limits->>'topics')::integer, 5);
  -- Was 20. The Supporters section now paginates every tab (All/Featured/
  -- Comments) at 6 per page, and this is that page size for "All" and page 1
  -- of "Comments" alike.
  v_lim_signatures          := COALESCE((p_limits->>'signatures')::integer, 6);
  v_lim_featured_signatures := COALESCE((p_limits->>'featured_signatures')::integer, 6);
  v_lim_videos              := COALESCE((p_limits->>'videos')::integer, 12);
  -- Six embeds is a full first screen of "What People Are Saying" -- two rows
  -- of the desktop grid, six cards on mobile -- with a "show more" underneath,
  -- not a teaser. Catalysts get eight because they are rows of text rather than
  -- third-party iframes, so the marginal one is nearly free.
  v_lim_media      := COALESCE((p_limits->>'media')::integer, 6);
  v_lim_links      := COALESCE((p_limits->>'links')::integer, 6);
  v_lim_catalysts  := COALESCE((p_limits->>'catalysts')::integer, 8);
  v_lim_updates    := COALESCE((p_limits->>'updates')::integer, 5);

  -- Topics + questions (shape)
  IF v_show_shape THEN
    SELECT jsonb_agg(to_jsonb(t)) INTO v_topics
    FROM public.get_topics_with_stats(
      NULL, v_podcast_id, NULL, 'statement', 'most_upvoted', 30,
      v_lim_topics, 0, NULL, v_nominee_id
    ) t;

    SELECT jsonb_agg(to_jsonb(q)) INTO v_questions
    FROM public.get_topics_with_stats(
      NULL, v_podcast_id, NULL, 'question', 'most_upvoted', 30,
      v_lim_topics, 0, NULL, v_nominee_id
    ) q;

    -- One pass for both totals. FILTER, not two scans.
    SELECT
      COUNT(*) FILTER (WHERE tp.type = 'statement'),
      COUNT(*) FILTER (WHERE tp.type = 'question')
    INTO v_total_topics, v_total_questions
    FROM public.topics tp
    WHERE tp.podcast_id = v_podcast_id
      AND tp.speaker_profile_id = v_nominee_id;
  END IF;

  -- Embedded media (context) and deep-dive links (deep_dive): two asset types
  -- off one table gated by two different sections, which is why they are
  -- separate keys here rather than one merged list like the podcast bundle's.
  IF v_show_context THEN
    SELECT COUNT(*)::BIGINT INTO v_total_media
    FROM public.podcast_embedded_media em
    WHERE em.podcast_id = v_podcast_id
      AND em.nominee_profile_id = v_nominee_id
      AND em.status = 'approved'
      AND em.show_on_nomination = TRUE
      AND em.asset_type = 'media';

    -- The slice is taken in a subquery and re-ordered by the aggregate. jsonb_agg
    -- has no LIMIT of its own, and an ORDER BY inside the aggregate is applied to
    -- whatever rows reach it -- so the LIMIT has to sit on an already-ordered
    -- subselect or the six rows kept would not be the six rows meant.
    SELECT jsonb_agg(m.row_json ORDER BY m.ord_key ASC, m.created_at DESC)
      INTO v_media
    FROM (
      SELECT to_jsonb(em) AS row_json, em."order" AS ord_key, em.created_at AS created_at
      FROM public.podcast_embedded_media em
      WHERE em.podcast_id = v_podcast_id
        AND em.nominee_profile_id = v_nominee_id
        AND em.status = 'approved'
        AND em.show_on_nomination = TRUE
        AND em.asset_type = 'media'
      ORDER BY em."order" ASC, em.created_at DESC
      LIMIT v_lim_media
    ) m;
  END IF;

  IF v_show_deep THEN
    SELECT COUNT(*)::BIGINT INTO v_total_links
    FROM public.podcast_embedded_media el
    WHERE el.podcast_id = v_podcast_id
      AND el.nominee_profile_id = v_nominee_id
      AND el.status = 'approved'
      AND el.show_on_nomination = TRUE
      AND el.asset_type = 'link';

    SELECT jsonb_agg(l.row_json ORDER BY l.ord_key ASC, l.created_at DESC)
      INTO v_links
    FROM (
      SELECT to_jsonb(el) AS row_json, el."order" AS ord_key, el.created_at AS created_at
      FROM public.podcast_embedded_media el
      WHERE el.podcast_id = v_podcast_id
        AND el.nominee_profile_id = v_nominee_id
        AND el.status = 'approved'
        AND el.show_on_nomination = TRUE
        AND el.asset_type = 'link'
      ORDER BY el."order" ASC, el.created_at DESC
      LIMIT v_lim_links
    ) l;
  END IF;

  -- Signatures page 1 ("What People Are Saying" / Supporters "All" tab).
  -- PRIVACY IS APPLIED IN THE PROJECTION, not left to the client: a non-public
  -- row's name fields are nulled and display_name becomes 'Anonymous' before
  -- the row ever leaves the database, mirroring GET /api/v2/.../signatures. The
  -- old SSR path selected the real names and redacted them in JS afterwards,
  -- which meant every future caller of that query had to remember to redact.
  --
  -- boosted/boost_amount_cents come from get_nomination_boosted_profile_ids and
  -- pledged/pledge_amount_cents from get_nomination_pledged_profile_ids, both
  -- called with exactly this page's signer ids (sig_page), never a separate
  -- capped list -- see this migration's and 20260918100001's header comments.
  SELECT COUNT(*)::BIGINT INTO v_total_signatures
  FROM public.nomination_signatures ns
  WHERE ns.podcast_id = v_podcast_id
    AND ns.nominee_profile_id = v_nominee_id;

  WITH sig_page AS (
    SELECT ns.*
    FROM public.nomination_signatures ns
    WHERE ns.podcast_id = v_podcast_id
      AND ns.nominee_profile_id = v_nominee_id
    ORDER BY ns.created_at DESC
    LIMIT v_lim_signatures
  ),
  boosted AS (
    SELECT *
    FROM public.get_nomination_boosted_profile_ids(
      v_podcast_id,
      v_nominee_id,
      (SELECT array_agg(DISTINCT signer_id) FROM sig_page WHERE signer_id IS NOT NULL)
    )
  ),
  pledged AS (
    SELECT *
    FROM public.get_nomination_pledged_profile_ids(
      v_podcast_id,
      v_nominee_id,
      (SELECT array_agg(DISTINCT signer_id) FROM sig_page WHERE signer_id IS NOT NULL)
    )
  )
  SELECT jsonb_agg(
           jsonb_build_object(
             'id',                 s.id,
             'podcast_id',         s.podcast_id,
             'x_handle',           s.x_handle,
             'signer_id',          s.signer_id,
             'first_name',         CASE WHEN s.is_public THEN s.first_name END,
             'last_name',          CASE WHEN s.is_public THEN s.last_name END,
             'display_name',       CASE WHEN s.is_public THEN s.display_name
                                        ELSE 'Anonymous' END,
             'comment',            s.comment,
             'is_public',          s.is_public,
             'is_featured',        s.is_featured,
             'signature_number',   s.signature_number,
             'created_at',         s.created_at,
             'invite_code',        s.invite_code,
             'source',             s.source,
             'content_url',        s.content_url,
             'boosted',            bo.profile_id IS NOT NULL,
             'boost_amount_cents', bo.amount_cents,
             'pledged',            pl.profile_id IS NOT NULL,
             'pledge_amount_cents', pl.amount_cents,
             'signer', CASE WHEN s.is_public AND sp.id IS NOT NULL
                            THEN jsonb_build_object(
                              'id',         sp.id,
                              'slug',       sp.slug,
                              'avatar_url', sp.image_url,
                              'x_handle',   sp.x_handle
                            ) END
           ) ORDER BY s.created_at DESC
         )
    INTO v_signatures
  FROM sig_page s
  LEFT JOIN public.profiles sp ON sp.id = s.signer_id
  LEFT JOIN boosted bo ON bo.profile_id = s.signer_id
  LEFT JOIN pledged pl ON pl.profile_id = s.signer_id;

  -- Featured signatures -- its OWN slice, independent of recency, mirroring
  -- how the videos query below already orders `is_featured DESC`. Without
  -- this, an old featured comment that fell outside `v_lim_signatures` had no
  -- representation anywhere in the SSR HTML and the Featured tab did not exist
  -- for a JS-less visitor (or before hydration).
  SELECT COUNT(*)::BIGINT INTO v_total_featured_signatures
  FROM public.nomination_signatures ns
  WHERE ns.podcast_id = v_podcast_id
    AND ns.nominee_profile_id = v_nominee_id
    AND ns.is_featured = TRUE;

  WITH featured_page AS (
    SELECT ns.*
    FROM public.nomination_signatures ns
    WHERE ns.podcast_id = v_podcast_id
      AND ns.nominee_profile_id = v_nominee_id
      AND ns.is_featured = TRUE
    ORDER BY ns.created_at DESC
    LIMIT v_lim_featured_signatures
  ),
  boosted AS (
    SELECT *
    FROM public.get_nomination_boosted_profile_ids(
      v_podcast_id,
      v_nominee_id,
      (SELECT array_agg(DISTINCT signer_id) FROM featured_page WHERE signer_id IS NOT NULL)
    )
  ),
  pledged AS (
    SELECT *
    FROM public.get_nomination_pledged_profile_ids(
      v_podcast_id,
      v_nominee_id,
      (SELECT array_agg(DISTINCT signer_id) FROM featured_page WHERE signer_id IS NOT NULL)
    )
  )
  SELECT jsonb_agg(
           jsonb_build_object(
             'id',                 s.id,
             'podcast_id',         s.podcast_id,
             'x_handle',           s.x_handle,
             'signer_id',          s.signer_id,
             'first_name',         CASE WHEN s.is_public THEN s.first_name END,
             'last_name',          CASE WHEN s.is_public THEN s.last_name END,
             'display_name',       CASE WHEN s.is_public THEN s.display_name
                                        ELSE 'Anonymous' END,
             'comment',            s.comment,
             'is_public',          s.is_public,
             'is_featured',        s.is_featured,
             'signature_number',   s.signature_number,
             'created_at',         s.created_at,
             'invite_code',        s.invite_code,
             'source',             s.source,
             'content_url',        s.content_url,
             'boosted',            bo.profile_id IS NOT NULL,
             'boost_amount_cents', bo.amount_cents,
             'pledged',            pl.profile_id IS NOT NULL,
             'pledge_amount_cents', pl.amount_cents,
             'signer', CASE WHEN s.is_public AND sp.id IS NOT NULL
                            THEN jsonb_build_object(
                              'id',         sp.id,
                              'slug',       sp.slug,
                              'avatar_url', sp.image_url,
                              'x_handle',   sp.x_handle
                            ) END
           ) ORDER BY s.created_at DESC
         )
    INTO v_featured_signatures
  FROM featured_page s
  LEFT JOIN public.profiles sp ON sp.id = s.signer_id
  LEFT JOIN boosted bo ON bo.profile_id = s.signer_id
  LEFT JOIN pledged pl ON pl.profile_id = s.signer_id;

  -- Catalysts. rally_count is aggregated here rather than by the N+1 the API
  -- route does (fetch catalysts, then a second .in() over
  -- nomination_catalyst_rallies, then count in JS). social_links is returned
  -- RAW: the route's fallback -- synthesize one link from social_url, inferring
  -- the platform from the URL -- is presentation logic that already exists in
  -- TS, and a plpgsql copy of inferPlatform would be a second definition to
  -- keep in step.
  IF v_show_catal THEN
    SELECT COUNT(*)::BIGINT INTO v_total_catalysts
    FROM public.nomination_catalysts c
    WHERE c.podcast_id = v_podcast_id
      AND c.nominee_profile_id = v_nominee_id;

    SELECT jsonb_agg(k.row_json ORDER BY k.supported_sort DESC,
                                        k.display_order ASC,
                                        k.created_at ASC)
      INTO v_catalysts
    FROM (
      SELECT jsonb_build_object(
               'id',                c.id,
               'podcast_id',        c.podcast_id,
               'x_handle',          c.x_handle,
               'name',              c.name,
               'image_url',         c.image_url,
               'social_url',        c.social_url,
               'social_links',      COALESCE(c.social_links, '[]'::jsonb),
               'descriptor',        c.descriptor,
               'comment',           c.comment,
               'supported',         COALESCE(c.supported, FALSE),
               'support_proof_url', c.support_proof_url,
               'rally_count',       COALESCE(r.rally_count, 0),
               'display_order',     c.display_order,
               'created_at',        c.created_at
             ) AS row_json,
             COALESCE(c.supported, FALSE) AS supported_sort,
             c.display_order              AS display_order,
             c.created_at                 AS created_at
      FROM public.nomination_catalysts c
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::BIGINT AS rally_count
        FROM public.nomination_catalyst_rallies cr
        WHERE cr.catalyst_id = c.id
      ) r ON TRUE
      WHERE c.podcast_id = v_podcast_id
        AND c.nominee_profile_id = v_nominee_id
      ORDER BY COALESCE(c.supported, FALSE) DESC,
               c.display_order ASC,
               c.created_at ASC
      LIMIT v_lim_catalysts
    ) k;
  END IF;

  -- Updates
  IF v_show_updates THEN
    SELECT COUNT(*)::BIGINT INTO v_total_updates
    FROM public.nomination_updates u
    WHERE u.podcast_id = v_podcast_id
      AND u.nominee_profile_id = v_nominee_id;

    SELECT jsonb_agg(p.row_json ORDER BY p.created_at DESC)
      INTO v_updates
    FROM (
      SELECT jsonb_build_object(
               'id',         u.id,
               'podcast_id', u.podcast_id,
               'x_handle',   u.x_handle,
               'title',      u.title,
               'content',    u.content,
               'is_pinned',  FALSE,
               'created_at', u.created_at,
               'updated_at', u.updated_at
             ) AS row_json,
             u.created_at AS created_at
      FROM public.nomination_updates u
      WHERE u.podcast_id = v_podcast_id
        AND u.nominee_profile_id = v_nominee_id
      ORDER BY u.created_at DESC
      LIMIT v_lim_updates
    ) p;
  END IF;

  -- Featured videos. Same is_public redaction as signatures on the joined
  -- submitter row.
  IF v_show_videos THEN
    SELECT COUNT(*)::BIGINT INTO v_total_videos
    FROM public.nomination_videos nv
    WHERE nv.podcast_id = v_podcast_id
      AND nv.nominee_profile_id = v_nominee_id
      AND nv.moderation_status = 'approved'
      AND nv.status = 'ready';

    SELECT jsonb_agg(
             jsonb_build_object(
               'id',               v.id,
               'podcast_id',       v.podcast_id,
               'x_handle',         v.x_handle,
               'signature_id',     v.signature_id,
               'media_type',       v.media_type,
               'mux_playback_id',  v.mux_playback_id,
               'status',           v.status,
               'duration_seconds', v.duration_seconds,
               'thumbnail_url',    v.thumbnail_url,
               'is_featured',      v.is_featured,
               'created_at',       v.created_at,
               'nomination_signatures', CASE WHEN sig.id IS NOT NULL
                 THEN jsonb_build_object(
                   'display_name', CASE WHEN sig.is_public THEN sig.display_name
                                        ELSE 'Anonymous' END,
                   'is_public',    sig.is_public,
                   'first_name',   CASE WHEN sig.is_public THEN sig.first_name END,
                   'last_name',    CASE WHEN sig.is_public THEN sig.last_name END,
                   'signer', CASE WHEN sig.is_public AND vsp.id IS NOT NULL
                                  THEN jsonb_build_object(
                                    'id',        vsp.id,
                                    'image_url', vsp.image_url
                                  ) END
                 ) END
             )
             ORDER BY v.is_featured DESC, v.created_at DESC
           )
      INTO v_videos
    FROM (
      SELECT nv.*
      FROM public.nomination_videos nv
      WHERE nv.podcast_id = v_podcast_id
        AND nv.nominee_profile_id = v_nominee_id
        AND nv.moderation_status = 'approved'
        AND nv.status = 'ready'
      ORDER BY nv.is_featured DESC, nv.created_at DESC
      LIMIT v_lim_videos
    ) v
    LEFT JOIN public.nomination_signatures sig ON sig.id = v.signature_id
    LEFT JOIN public.profiles vsp ON vsp.id = sig.signer_id;
  END IF;

  -- Every key always present; gating decides whether it is POPULATED. A
  -- missing key is indistinguishable from "not fetched yet" and would send the
  -- client to fetch exactly what the admin turned off.
  RETURN jsonb_build_object(
    'topics',                     COALESCE(v_topics, '[]'::jsonb),
    'questions',                  COALESCE(v_questions, '[]'::jsonb),
    'total_topics',               COALESCE(v_total_topics, 0),
    'total_questions',            COALESCE(v_total_questions, 0),
    'media',                      COALESCE(v_media, '[]'::jsonb),
    'total_media',                COALESCE(v_total_media, 0),
    'links',                      COALESCE(v_links, '[]'::jsonb),
    'total_links',                COALESCE(v_total_links, 0),
    'signatures',                 COALESCE(v_signatures, '[]'::jsonb),
    'total_signatures',           COALESCE(v_total_signatures, 0),
    'featured_signatures',        COALESCE(v_featured_signatures, '[]'::jsonb),
    'total_featured_signatures',  COALESCE(v_total_featured_signatures, 0),
    'catalysts',                  COALESCE(v_catalysts, '[]'::jsonb),
    'total_catalysts',            COALESCE(v_total_catalysts, 0),
    'updates',                    COALESCE(v_updates, '[]'::jsonb),
    'total_updates',              COALESCE(v_total_updates, 0),
    'videos',                     COALESCE(v_videos, '[]'::jsonb),
    'total_videos',               COALESCE(v_total_videos, 0),
    'sections',                   v_sections,
    'limits', jsonb_build_object(
      'topics',               v_lim_topics,
      'signatures',           v_lim_signatures,
      'featured_signatures',  v_lim_featured_signatures,
      'videos',               v_lim_videos,
      'media',                v_lim_media,
      'links',                v_lim_links,
      'catalysts',            v_lim_catalysts,
      'updates',              v_lim_updates
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_sections(TEXT, TEXT, JSONB, JSONB)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_page_sections(TEXT, TEXT, JSONB, JSONB) IS
'Nomination page body sections, FIRST PAGE EACH, addressed entirely by slug.
Every list is limited and every list reports a true total: media 6, links 6,
catalysts 8, updates 5, topics 5, signatures 6, featured_signatures 6, videos
12, all overridable through p_limits. Sibling of get_nomination_page_core,
fired in parallel with it. Signature and video submitter names are
is_public-redacted in the projection. Topic slices delegate to
get_topics_with_stats so SSR page 1 and client page 2 stay one sequence.
Counts are true totals, never slice lengths. featured_signatures is its own
recency-ordered slice of is_featured=true rows (not derived from the
signatures slice above), so a featured signature outside the recent page still
reaches the SSR HTML -- mirrors how videos already order is_featured DESC.
signatures/featured_signatures rows also carry boosted/boost_amount_cents via
get_nomination_boosted_profile_ids (20260918100000) and
pledged/pledge_amount_cents via get_nomination_pledged_profile_ids
(20260918130000), both computed against exactly this page''s signer ids --
correct regardless of pagination window, and a no-op (no table scan) when
boosting/pledging is off for this show.';
