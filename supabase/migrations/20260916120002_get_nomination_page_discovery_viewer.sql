-- The last two of the nomination page's four parallel SSR bundles, plus the
-- profile-keying that get_nomination_signer_stats never received.
--
--   1. get_nomination_signer_stats  -- append p_nominee_profile_id
--   2. get_nomination_page_discovery -- the footer (anonymous, slug-keyed)
--   3. get_nomination_page_viewer    -- the caller's own rows (identity-scoped)
--
-- Both bundles are fired in the same parallel wave as get_nomination_page_core
-- and get_nomination_page_sections. SLUG IS THE IDENTITY throughout: every
-- filter runs on podcast_id + nominee_profile_id, never x_handle. x_handle
-- appears only as a display attribute on returned rows.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. get_nomination_signer_stats -- profile-keyed
-- ═══════════════════════════════════════════════════════════════════════════
-- The last nomination read RPC still keyed on x_handle alone. 20260702140000
-- appended p_nominee_profile_id to get_podcast_votes,
-- get_podcast_nomination_votes, get_topics_with_stats,
-- get_nomination_shares_count and get_nomination_page_views and missed this
-- one, so an X-less nominee's signer could never get their signature number,
-- invite code or milestone progress -- the whole post-sign share panel.
--
-- Same shape as that migration's changes: the new parameter is APPENDED (so
-- every existing named-argument caller keeps working untouched), p_x_handle
-- becomes optional, and the FK is preferred when supplied. Body is otherwise
-- verbatim from 20260116000001_petition_style_nominations.sql.

DROP FUNCTION IF EXISTS get_nomination_signer_stats(UUID, TEXT, VARCHAR);

CREATE OR REPLACE FUNCTION get_nomination_signer_stats(
  p_podcast_id UUID,
  p_x_handle TEXT DEFAULT NULL,
  p_email VARCHAR(255) DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL
)
RETURNS TABLE (
  signature_id UUID,
  signature_number INTEGER,
  total_signatures INTEGER,
  signatures_since_you INTEGER,
  invite_code VARCHAR(10),
  share_views INTEGER,
  signed_at TIMESTAMPTZ,
  next_milestone INTEGER,
  signatures_to_milestone INTEGER
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_signature RECORD;
  v_total INTEGER;
  v_since_you INTEGER;
  v_share_views INTEGER;
  v_next_milestone INTEGER;
  v_milestones INTEGER[] := ARRAY[100, 250, 500, 1000, 2500, 5000, 10000];
BEGIN
  -- Nominee scoping: the FK when the caller has it, the handle otherwise. Both
  -- branches are spelled out rather than OR-ed into one predicate so each stays
  -- index-sargable.
  SELECT * INTO v_signature
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.email = p_email
    AND (
      (p_nominee_profile_id IS NOT NULL AND ns.nominee_profile_id = p_nominee_profile_id)
      OR (p_nominee_profile_id IS NULL AND p_x_handle IS NOT NULL AND ns.x_handle = p_x_handle)
    )
  ORDER BY ns.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_total
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND (
      (p_nominee_profile_id IS NOT NULL AND ns.nominee_profile_id = p_nominee_profile_id)
      OR (p_nominee_profile_id IS NULL AND p_x_handle IS NOT NULL AND ns.x_handle = p_x_handle)
    );

  SELECT COUNT(*) INTO v_since_you
  FROM nomination_signatures ns
  WHERE ns.podcast_id = p_podcast_id
    AND ns.created_at > v_signature.created_at
    AND (
      (p_nominee_profile_id IS NOT NULL AND ns.nominee_profile_id = p_nominee_profile_id)
      OR (p_nominee_profile_id IS NULL AND p_x_handle IS NOT NULL AND ns.x_handle = p_x_handle)
    );

  SELECT COUNT(*) INTO v_share_views
  FROM nomination_shares nsh
  WHERE nsh.invite_code = v_signature.invite_code;

  SELECT m INTO v_next_milestone
  FROM unnest(v_milestones) m
  WHERE m > v_total
  ORDER BY m ASC
  LIMIT 1;

  RETURN QUERY SELECT
    v_signature.id,
    v_signature.signature_number,
    v_total,
    v_since_you,
    v_signature.invite_code,
    COALESCE(v_share_views, 0),
    v_signature.created_at,
    v_next_milestone,
    CASE WHEN v_next_milestone IS NULL THEN NULL
         ELSE v_next_milestone - v_total END;
END;
$$;

GRANT EXECUTE ON FUNCTION get_nomination_signer_stats(UUID, TEXT, VARCHAR, UUID)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION get_nomination_signer_stats(UUID, TEXT, VARCHAR, UUID) IS
'A signer''s own signature number, invite code, share views and milestone
progress. Prefer p_nominee_profile_id: it is the nominee identity and it works
for an X-less nominee, which p_x_handle cannot. Appended in 20260916120002 to
match the profile-keying the other nomination read RPCs got in 20260702140000.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. get_nomination_page_discovery -- the "where else / who else" footer
-- ═══════════════════════════════════════════════════════════════════════════
-- Two ranked lists, both grouped directly over nomination_signatures (the
-- source of truth; podcast_nomination_votes is deprecated and untouched):
--   other_nominees       -- who else is nominated on THIS podcast
--   cross_podcast_votes  -- which OTHER podcasts want THIS nominee
--
-- The heaviest scans on the page and the least important content, which is
-- exactly why they are their own function: a slow footer must not delay the
-- hero, and if this one call fails the page still renders without it.
--
-- THIS KILLS AN N+1. The footer's vote counts were fetched by
-- usePodcastNominationVotesCount, once per card per distinct-flag variant --
-- roughly ten client requests after hydration, every one of them against the
-- DEPRECATED podcast_nomination_votes table that CLAUDE.md forbids reading in
-- new code. Both lists below carry votes_count inline, so the footer renders
-- from SSR with no client fetch at all.
--
-- Row shape mirrors get_podcast_nomination_votes' RETURNS TABLE, because these
-- seed the Tanstack entries that RPC serves on refetch.

CREATE OR REPLACE FUNCTION public.get_nomination_page_discovery(
  p_podcast_slug TEXT,
  p_nominee_slug TEXT,
  p_limits       JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id UUID;
  v_nominee_id UUID;
  v_lim_others INTEGER;
  v_lim_cross  INTEGER;
  v_others     JSONB;
  v_cross      JSONB;
BEGIN
  SELECT pod.id INTO v_podcast_id
  FROM public.podcasts pod WHERE pod.slug = p_podcast_slug LIMIT 1;
  IF v_podcast_id IS NULL THEN RETURN NULL; END IF;

  SELECT p.id INTO v_nominee_id
  FROM public.profiles p WHERE p.slug = p_nominee_slug LIMIT 1;
  IF v_nominee_id IS NULL THEN RETURN NULL; END IF;

  v_lim_others := COALESCE((p_limits->>'other_nominees')::integer, 10);
  -- 100 matches what the page requests today. A guest is rarely nominated on
  -- more than a handful of shows, so this is a ceiling, not a page size.
  v_lim_cross  := COALESCE((p_limits->>'cross_podcast')::integer, 100);

  -- Other nominees on this podcast. The self-exclusion happens HERE, in the
  -- WHERE clause, so the limit applies to the rows the page will actually
  -- render -- the old path fetched 15, filtered self out in JS and sliced to
  -- 10, which quietly returned 9 cards whenever this nominee was in the top 15.
  SELECT jsonb_agg(row_json ORDER BY votes_count DESC) INTO v_others
  FROM (
    SELECT
      c.votes_count,
      jsonb_build_object(
        'podcast_id',    v_podcast_id,
        'x_handle',      p2.x_handle,
        'voter_id',      NULL,
        'votes_count',   c.votes_count,
        'first_vote_at', c.first_vote_at,
        'podcast',       NULL,
        'nominee', jsonb_build_object(
          'id',         p2.id,
          'slug',       p2.slug,
          'first_name', p2.first_name,
          'last_name',  p2.last_name,
          'x_handle',   p2.x_handle,
          'bio',        p2.bio,
          'image_url',  p2.image_url
        ),
        'voter',         NULL,
        'votes',         NULL
      ) AS row_json
    FROM (
      SELECT
        ns.nominee_profile_id,
        COUNT(*)::BIGINT   AS votes_count,
        MIN(ns.created_at) AS first_vote_at
      FROM public.nomination_signatures ns
      WHERE ns.podcast_id = v_podcast_id
        AND ns.nominee_profile_id IS DISTINCT FROM v_nominee_id
      GROUP BY ns.nominee_profile_id
      ORDER BY COUNT(*) DESC
      LIMIT v_lim_others
    ) c
    JOIN public.profiles p2 ON p2.id = c.nominee_profile_id
  ) t;

  -- Where else this nominee is wanted. Grouped by podcast only, so each row is
  -- one show's total signatures for this nominee, with the podcast embedded so
  -- the cards render without a second lookup.
  SELECT jsonb_agg(row_json ORDER BY votes_count DESC) INTO v_cross
  FROM (
    SELECT
      c.votes_count,
      jsonb_build_object(
        'podcast_id',    c.podcast_id,
        'x_handle',      NULL,
        'voter_id',      NULL,
        'votes_count',   c.votes_count,
        'first_vote_at', c.first_vote_at,
        'podcast', jsonb_build_object(
          'id',          pod.id,
          'name',        pod.name,
          'slug',        pod.slug,
          'image_url',   pod.image_url,
          'description', pod.description
        ),
        'nominee',       NULL,
        'voter',         NULL,
        'votes',         NULL
      ) AS row_json
    FROM (
      SELECT
        ns.podcast_id,
        COUNT(*)::BIGINT   AS votes_count,
        MIN(ns.created_at) AS first_vote_at
      FROM public.nomination_signatures ns
      WHERE ns.nominee_profile_id = v_nominee_id
      GROUP BY ns.podcast_id
      ORDER BY COUNT(*) DESC
      LIMIT v_lim_cross
    ) c
    JOIN public.podcasts pod ON pod.id = c.podcast_id
  ) t;

  RETURN jsonb_build_object(
    'other_nominees',      COALESCE(v_others, '[]'::jsonb),
    'cross_podcast_votes', COALESCE(v_cross, '[]'::jsonb),
    'limits', jsonb_build_object(
      'other_nominees', v_lim_others,
      'cross_podcast',  v_lim_cross
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_discovery(TEXT, TEXT, JSONB)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_page_discovery(TEXT, TEXT, JSONB) IS
'Nomination page footer: other nominees on this podcast, and the other podcasts
this nominee is nominated on. Both carry votes_count inline, which is what
retires the ~10-request usePodcastNominationVotesCount N+1 against the
deprecated podcast_nomination_votes table. Slug-keyed, anonymous.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. get_nomination_page_viewer -- the signed-in caller's own rows
-- ═══════════════════════════════════════════════════════════════════════════
-- Separate from the other three bundles because it is the only one that is NOT
-- a function of the slug pair alone. Its answer differs per viewer, so it must
-- never share a cache entry with the anonymous bundles, and it is only called
-- at all when the request carried an identity.
--
-- p_profile_id and p_email are SERVER-VERIFIED values (read from the signed
-- dlogos_user cookie by readServerIdentity), never client input. This function
-- is SECURITY DEFINER and will happily return whatever identity it is given --
-- passing an unverified id here would be an account-disclosure bug.
--
-- Collapses four sequential round trips into one: the signature lookup by
-- signer_id, its fallback lookup by email, the profile row, and the
-- name-backfill query.

CREATE OR REPLACE FUNCTION public.get_nomination_page_viewer(
  p_podcast_slug TEXT,
  p_nominee_slug TEXT,
  p_profile_id   UUID,
  p_email        TEXT
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_podcast_id UUID;
  v_nominee_id UUID;
  v_email      TEXT;

  v_signature  JSONB;
  v_invite     TEXT;
  v_profile    JSONB;
  v_stats      JSONB;

  v_first_name TEXT;
  v_last_name  TEXT;
  v_name_fill  JSONB;
BEGIN
  IF p_profile_id IS NULL AND p_email IS NULL THEN
    RETURN NULL;
  END IF;

  v_email := LOWER(p_email);

  SELECT pod.id INTO v_podcast_id
  FROM public.podcasts pod WHERE pod.slug = p_podcast_slug LIMIT 1;
  IF v_podcast_id IS NULL THEN RETURN NULL; END IF;

  SELECT p.id INTO v_nominee_id
  FROM public.profiles p WHERE p.slug = p_nominee_slug LIMIT 1;
  IF v_nominee_id IS NULL THEN RETURN NULL; END IF;

  -- The viewer's signature on THIS nomination. signer_id first (most reliable
  -- for a linked account), then email -- which catches signatures created
  -- before the profile was linked. One statement, not the page's two
  -- sequential queries: ordering by a signer_id match puts the preferred row
  -- first and the LIMIT takes it.
  SELECT to_jsonb(s), s.invite_code
    INTO v_signature, v_invite
  FROM public.nomination_signatures s
  WHERE s.podcast_id = v_podcast_id
    AND s.nominee_profile_id = v_nominee_id
    AND (
      (p_profile_id IS NOT NULL AND s.signer_id = p_profile_id)
      OR (v_email IS NOT NULL AND LOWER(s.email) = v_email)
    )
  ORDER BY
    (p_profile_id IS NOT NULL AND s.signer_id = p_profile_id) DESC,
    s.created_at ASC
  LIMIT 1;

  -- The viewer's profile row, used to prefill the sticky sign form before
  -- client-side auth state hydrates from localStorage.
  IF p_profile_id IS NOT NULL THEN
    SELECT
      jsonb_build_object(
        'id',         p.id,
        'email',      p.email,
        'slug',       p.slug,
        'first_name', p.first_name,
        'last_name',  p.last_name,
        'image_url',  p.image_url,
        'x_handle',   p.x_handle
      ),
      p.first_name, p.last_name
    INTO v_profile, v_first_name, v_last_name
    FROM public.profiles p
    WHERE p.id = p_profile_id;
  END IF;

  -- Name backfill. profiles.first_name is frequently NULL for accounts created
  -- by email-only signup that never edited their profile, while a signature
  -- always carries a name -- so fall back to the most recent one. Folded in
  -- here rather than run as the page's separate follow-up query.
  IF v_profile IS NOT NULL
     AND v_email IS NOT NULL
     AND (v_first_name IS NULL OR v_last_name IS NULL) THEN
    SELECT jsonb_build_object(
             'first_name', COALESCE(v_first_name, ls.first_name),
             'last_name',  COALESCE(v_last_name,  ls.last_name)
           )
      INTO v_name_fill
    FROM public.nomination_signatures ls
    WHERE LOWER(ls.email) = v_email
      AND (ls.first_name IS NOT NULL OR ls.last_name IS NOT NULL)
    ORDER BY ls.created_at DESC
    LIMIT 1;

    IF v_name_fill IS NOT NULL THEN
      v_profile := v_profile || v_name_fill;
    END IF;
  END IF;

  -- Signer stats, only when the viewer actually has a signature with an invite
  -- code -- that code is what the post-sign share panel is built around.
  -- Profile-keyed via the parameter appended at the top of this migration.
  IF v_invite IS NOT NULL THEN
    SELECT to_jsonb(st) INTO v_stats
    FROM public.get_nomination_signer_stats(
      v_podcast_id, NULL, v_email::VARCHAR, v_nominee_id
    ) st
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'signature',    v_signature,
    'profile',      v_profile,
    'signer_stats', v_stats,
    'invite_code',  v_invite
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_nomination_page_viewer(TEXT, TEXT, UUID, TEXT)
  TO authenticated, anon, service_role;

COMMENT ON FUNCTION public.get_nomination_page_viewer(TEXT, TEXT, UUID, TEXT) IS
'The signed-in viewer''s own signature, profile (with name backfilled from their
most recent signature) and signer stats for one nomination, in one round trip.
p_profile_id/p_email MUST be server-verified identity (readServerIdentity), never
client input: this is SECURITY DEFINER and returns whatever identity it is given.
Kept out of the anonymous bundles because its answer is per-viewer.';
