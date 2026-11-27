-- get_public_nomination_pledge_totals_by_cause: what each cause on a nomination has been pledged.
--
-- The Pledges section lists up to 3 causes per nomination (20261008100000), each with its own
-- pledged total (docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md). The headline
-- total comes from get_public_podcast_pledge_stats; this is the same money split by the cause each
-- pledge names, counted through the same predicate, so a cause's figure can never count a pledge
-- the headline does not.
--
-- A pledge with no recipient_organization_id counts in the headline total but belongs to no
-- cause, so it is left out here rather than credited to a guess. unique_backers has the same
-- COUNT(DISTINCT backer_id) shape as the headline's: a private backer counts.
--
-- Service role only, like every pledge read; the page reads it through its service-role loader.
CREATE OR REPLACE FUNCTION public.get_public_nomination_pledge_totals_by_cause(
  p_podcast_id UUID,
  p_nominee_profile_id UUID
)
RETURNS TABLE(
  organization_id UUID,
  total_amount_cents BIGINT,
  unique_backers BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    pp.recipient_organization_id AS organization_id,
    COALESCE(SUM(pp.total_amount_cents), 0)::bigint AS total_amount_cents,
    COUNT(DISTINCT pp.backer_id)::bigint AS unique_backers
  FROM public.podcast_pledges pp
  WHERE pp.podcast_id = p_podcast_id
    AND pp.nominee_profile_id = p_nominee_profile_id
    AND pp.recipient_organization_id IS NOT NULL
    AND public.pledge_counts_publicly(pp.status, pp.conditional_status)
  GROUP BY pp.recipient_organization_id;
$$;

COMMENT ON FUNCTION public.get_public_nomination_pledge_totals_by_cause(UUID, UUID) IS
  'Public pledge totals for one nomination, one row per cause (recipient_organization_id). '
  'Counted through pledge_counts_publicly, the predicate behind the headline total. Pledges '
  'that name no cause are left out. Service role only.';

REVOKE ALL ON FUNCTION public.get_public_nomination_pledge_totals_by_cause(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_nomination_pledge_totals_by_cause(UUID, UUID)
  TO service_role;
