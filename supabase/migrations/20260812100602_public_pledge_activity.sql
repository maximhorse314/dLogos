-- ============================================================================
-- Pledging P6a (U5): a pledge becomes an activity row, from ONE function.
--
-- Three surfaces want "who pledged, for whom, when": the public global feed
-- (pages/api/v2/activity.ts), the signed-out homepage's activity band
-- (lib/load-delphi-landing.ts::loadActivity), and the guest page's live-activity
-- injection. One function serves all three -- global when p_podcast_id is NULL,
-- nomination-scoped otherwise -- because the alternative is three queries that
-- can disagree about which pledges are publishable.
--
-- THE PREDICATE IS pledge_on_leaderboard, AND THAT IS THE WHOLE POINT.
-- An activity row NAMES A PERSON. So membership is
--
--     p_is_public AND confirmed x { active, scheduled_for_charge, charging, charged }
--
-- which is NOT the same set as pledge_counts_publicly. Two differences, both
-- deliberate:
--   * is_public = false is EXCLUDED. A backer who ticked "do not show my name"
--     must not be named in a feed. Building this off the counting predicate is
--     P5's C1 defect in a new place.
--   * (confirmed, failed) is EXCLUDED. A declined charge still counts toward a
--     public TOTAL -- the backer has not withdrawn -- but naming someone under a
--     charge that did not go through is a claim about them.
--
-- A PRIVATE PLEDGE'S ROW MUST NOT EXIST, not render as "Someone". An anonymised
-- row still discloses that a pledge happened at that moment on that nomination,
-- which re-identifies against a small backer set. There is no anonymous arm here
-- and there must never be one.
--
-- WHAT A ROW SAYS: the TOTAL and nothing else (D7). Never earmark_cents, never
-- fee_cents, never the beneficiary's name -- a beneficiary name beside a
-- person's name in a public feed is a disclosure the consent does not cover, and
-- it is a breakdown by implication: a reader sees "$100 -> Charity X" and infers
-- the whole amount is earmarked, which the fee makes false. Those columns are
-- absent from the return type, so a renderer cannot reach them.
--
-- WHY NOT WIDEN get_recent_public_pledges. It has a live caller and a different
-- job (the rotator's amount plus organisation name, no nomination dimension).
-- Two functions, two purposes, ONE predicate.
--
-- avatar_url IS RAW profiles.image_url, exactly as the leaderboard RPC returns
-- it. Every caller must resolve it through getAvatarImageUrl BEFORE
-- getProxiedImageUrl: the column frequently holds a bare filename, and proxying
-- that directly renders the podcast placeholder on a person's face (g66/g67).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_public_pledge_activity(
  p_limit INTEGER DEFAULT 10,
  p_podcast_id UUID DEFAULT NULL,
  p_nominee_profile_id UUID DEFAULT NULL,
  p_x_handle TEXT DEFAULT NULL
)
RETURNS TABLE(
  pledge_id UUID,
  backer_id UUID,
  display_name TEXT,
  avatar_url TEXT,
  total_amount_cents BIGINT,
  created_at TIMESTAMPTZ,
  podcast_id UUID,
  podcast_name TEXT,
  podcast_slug TEXT,
  nominee_profile_id UUID,
  nominee_name TEXT,
  nominee_slug TEXT,
  nominee_x_handle TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    pp.id AS pledge_id,
    pp.backer_id,
    COALESCE(
      NULLIF(TRIM(CONCAT_WS(' ', backer.first_name, backer.last_name)), ''),
      NULLIF(TRIM(backer.username), ''),
      -- The Stripe snapshot is usable as a name only when it is not an email
      -- address: customer_name has carried one before now, and publishing it
      -- would leak contact detail the backer never chose to show. Same guard as
      -- get_recent_public_pledges.
      CASE WHEN pp.customer_name IS NOT NULL AND POSITION('@' IN pp.customer_name) = 0
        THEN NULLIF(TRIM(pp.customer_name), '')
      END,
      -- backer_id is nullable ON DELETE SET NULL, so a deleted account leaves a
      -- pledge with no profile to name. The row still lists -- the pledge
      -- happened and the backer had chosen to be named -- under a generic label.
      'A backer'
    ) AS display_name,
    backer.image_url AS avatar_url,
    pp.total_amount_cents::bigint AS total_amount_cents,
    pp.created_at,
    pp.podcast_id,
    pod.name AS podcast_name,
    pod.slug AS podcast_slug,
    pp.nominee_profile_id,
    COALESCE(
      NULLIF(TRIM(CONCAT_WS(' ', nom.first_name, nom.last_name)), ''),
      NULLIF(TRIM(nom.username), ''),
      nom.x_handle
    ) AS nominee_name,
    nom.slug AS nominee_slug,
    nom.x_handle AS nominee_x_handle
  FROM public.podcast_pledges pp
  LEFT JOIN public.profiles backer ON backer.id = pp.backer_id
  LEFT JOIN public.profiles nom    ON nom.id = pp.nominee_profile_id
  LEFT JOIN public.podcasts pod    ON pod.id = pp.podcast_id
  WHERE public.pledge_on_leaderboard(pp.status, pp.conditional_status, pp.is_public)
    AND (p_podcast_id IS NULL OR pp.podcast_id = p_podcast_id)
    AND (
      CASE
        -- Identity wins whenever we have it; p_x_handle is the compat arm,
        -- mirroring get_public_podcast_pledge_stats's profile-first 3-arg shape.
        -- The direct x_handle comparison is defensive only:
        -- tg_sync_pledge_nominee_profile keeps the two columns in lockstep.
        WHEN p_nominee_profile_id IS NOT NULL THEN
          pp.nominee_profile_id = p_nominee_profile_id
        WHEN p_x_handle IS NOT NULL THEN (
          pp.nominee_profile_id IN (
            SELECT pr.id FROM public.profiles pr WHERE pr.x_handle = p_x_handle
          )
          OR pp.x_handle = p_x_handle
        )
        -- Neither: every nominee in scope. Correct for the GLOBAL feed, which is
        -- this function's main caller.
        ELSE TRUE
      END
    )
  ORDER BY pp.created_at DESC
  -- The same clamp get_recent_public_pledges uses, so no caller can ask a public
  -- feed for an unbounded page.
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50);
$$;

COMMENT ON FUNCTION public.get_public_pledge_activity(INTEGER, UUID, UUID, TEXT) IS
  'Publishable pledge activity rows, newest first: global when p_podcast_id is '
  'NULL, nomination-scoped otherwise. ONE function for the global feed, the '
  'signed-out homepage band and the guest page injection, so the three cannot '
  'disagree about which pledges may be named. Membership is '
  'pledge_on_leaderboard() -- do not re-implement it as a status filter here, '
  'and do NOT switch it to pledge_counts_publicly(): a row NAMES A PERSON, so a '
  'private backer and a declined charge must both be absent. A private pledge '
  'has NO ROW rather than an anonymised one, because an anonymous row still '
  'discloses that a pledge happened at that moment on that nomination. Returns '
  'the TOTAL only (D7): earmark_cents, fee_cents and the beneficiary name are '
  'deliberately absent from the return type so no renderer can reach them. '
  'avatar_url is RAW profiles.image_url -- resolve it through getAvatarImageUrl '
  'BEFORE getProxiedImageUrl or a bare filename renders the podcast placeholder '
  'on a person''s face (g66/g67).';

REVOKE ALL ON FUNCTION public.get_public_pledge_activity(INTEGER, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_pledge_activity(INTEGER, UUID, UUID, TEXT) TO service_role;
