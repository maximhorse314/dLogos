-- ============================================================================
-- Pledging P6a (U1): ONE batch read for every per-nomination pledge total.
--
-- WHY A NEW FUNCTION RATHER THAN A CALLER LOOP. P6a puts a "Pledged $X" chip on
-- discovery cards (explore, the signed-out landing, /podcasts, /speakers) and a
-- per-row total on two leaderboards. Every one of those surfaces renders a GRID:
-- twelve to sixty nominations from an SSR loader that already answers in one or
-- two queries. get_public_podcast_pledge_stats answers about ONE nomination, so
-- serving a grid from it is one round trip per card -- which is how a discovery
-- page acquires sixty sequential service-role reads and a loader that is slower
-- than the page it feeds. This function answers the whole grid at once.
--
-- WHY IT IS SAFE TO RETURN "EVERY NOMINATION ON THESE SHOWS" RATHER THAN AN
-- EXACT PAIR LIST. The aggregate is over `podcast_pledges`, not over nominations,
-- so a nomination with no countable pledge produces NO ROW. The result set is
-- therefore the size of the money that exists, not the size of the board -- and
-- during P6a, with saving off, it is empty. That is also what makes the P6a
-- display law structural rather than remembered: a caller indexes the rows by
-- (podcast_id, nominee_profile_id) and finds nothing for a nomination with no
-- pledges, so there is no zero to accidentally render.
--
-- BOTH ARGUMENTS ARE FILTERS, AND AT LEAST ONE IS REQUIRED.
--   * p_podcast_ids alone  -> every nomination with money on those shows. The
--     discovery grids and the podcast page's show-level aggregate.
--   * p_nominee_profile_ids alone -> every nomination with money behind those
--     people, across all shows. The speaker page's hero aggregate.
--   * both -> the intersection, which is a superset of the exact pairs asked
--     for and never a subset, so an indexing caller is always answered.
--   * neither -> ZERO ROWS. Deliberately not "the whole platform": an unbounded
--     scan of every pledge is not a thing a page should be able to ask for by
--     forgetting an argument, and get_recent_pledge_totals() already exists for
--     the platform-wide figure.
--
-- THE PREDICATE IS pledge_counts_publicly, NOT pledge_on_leaderboard, and the
-- choice is the whole point of the pair of them. These are TOTALS: a statement
-- about money, where a backer's is_public choice is correctly irrelevant and a
-- curable declined charge still counts (P4-R2). Nothing this function returns
-- names anybody. A surface that NAMES a backer reads
-- get_nomination_pledge_leaderboard / get_public_pledge_activity instead, which
-- call pledge_on_leaderboard. The two legitimately disagree by exactly the
-- private-and-failed set, and that is documented in
-- docs/architecture/pledging.md's predicate section.
--
-- backer_count IS `COUNT(DISTINCT backer_id)`, WHICH IS DELIBERATE AND EXACTLY
-- MATCHES get_public_podcast_pledge_stats.unique_backers. The chip and the
-- nomination page's Pledges section state the same pair of numbers about the
-- same nomination, so they must be computed the same way or a fan clicking
-- through from a card watches the backer count change. The known consequence,
-- inherited on purpose: `backer_id` is nullable ON DELETE SET NULL, so a pledge
-- whose account was deleted contributes its money to the total and nobody to the
-- count. A renderer that finds total > 0 with backer_count = 0 must render
-- NEITHER number (D7: an amount without its count reads as one whale), which is
-- pinned on the client side.
--
-- NULL nominee_profile_id IS RETURNED, NOT DROPPED. A podcast-level pledge
-- ("general", no nominee) is real money on that show. No discovery card matches
-- it -- a card is a (show, person) pair -- but the show-level aggregate must
-- include it or the podcast page's total silently omits money the section on
-- another page counts.
--
-- WHY nominee_slug IS RETURNED ALONGSIDE THE ID, which is the one thing here
-- that is not obvious. The nomination-read RPCs the discovery loaders already
-- call (get_podcast_nomination_votes, get_nomination_counts_v2) hand back a
-- nominee's SLUG and HANDLE and no profile id, and their card types are keyed
-- `${podcast_id}:${slug || x_handle}` for the stated reason that two X-less
-- nominees on one show both have an empty handle. So a loader holding a grid of
-- cards has slugs, not ids, and keying this read on the id alone would force
-- every one of them into an extra profiles lookup -- or, worse, into matching on
-- a handle an X-less nominee does not have. The slug comes from a LEFT JOIN, is
-- canonical per d10, and is NULL only for the podcast-level group.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_nomination_pledge_totals(
  p_podcast_ids UUID[] DEFAULT NULL,
  p_nominee_profile_ids UUID[] DEFAULT NULL
)
RETURNS TABLE(
  podcast_id UUID,
  nominee_profile_id UUID,
  nominee_slug TEXT,
  total_amount_cents BIGINT,
  backer_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    pp.podcast_id,
    pp.nominee_profile_id,
    MAX(nom.slug)                                   AS nominee_slug,
    COALESCE(SUM(pp.total_amount_cents), 0)::bigint AS total_amount_cents,
    COUNT(DISTINCT pp.backer_id)::bigint            AS backer_count
  FROM public.podcast_pledges pp
  -- MAX() over the group rather than adding the column to GROUP BY: the join is
  -- on the grouping key itself, so every row in a group has the same slug, and
  -- grouping by it as well would silently split a group if a slug were ever
  -- edited mid-read.
  LEFT JOIN public.profiles nom ON nom.id = pp.nominee_profile_id
  WHERE public.pledge_counts_publicly(pp.status, pp.conditional_status)
    -- An empty array is treated as "no filter given", the same as NULL, so a
    -- caller that maps an empty page of cards does not accidentally ask for the
    -- platform.
    AND (
      COALESCE(array_length(p_podcast_ids, 1), 0) = 0
      OR pp.podcast_id = ANY (p_podcast_ids)
    )
    AND (
      COALESCE(array_length(p_nominee_profile_ids, 1), 0) = 0
      OR pp.nominee_profile_id = ANY (p_nominee_profile_ids)
    )
    -- The both-absent refusal. Written as a WHERE clause rather than a RAISE so
    -- a loader with an empty grid gets an empty answer instead of an error.
    AND (
      COALESCE(array_length(p_podcast_ids, 1), 0) > 0
      OR COALESCE(array_length(p_nominee_profile_ids, 1), 0) > 0
    )
  GROUP BY pp.podcast_id, pp.nominee_profile_id;
$$;

COMMENT ON FUNCTION public.get_nomination_pledge_totals(UUID[], UUID[]) IS
  'Batch per-nomination public pledge totals, for grids: one call answers a '
  'whole discovery page instead of one call per card. Grouped by (podcast_id, '
  'nominee_profile_id), including the NULL-nominee podcast-level group, and a '
  'nomination with no countable pledge produces NO ROW -- which is what makes '
  'the "hidden at zero" display rule structural rather than remembered. '
  'Counting is delegated to pledge_counts_publicly(); do not add a status '
  'filter here. Deliberately NOT pledge_on_leaderboard(): these are totals, not '
  'names, so a private backer and a curable declined charge both count and '
  'nothing here identifies anyone. backer_count is COUNT(DISTINCT backer_id), '
  'the same definition as get_public_podcast_pledge_stats.unique_backers, so a '
  'card and the nomination page it links to cannot state different counts. '
  'With neither argument supplied it returns zero rows rather than scanning '
  'every pledge on the platform.';

REVOKE ALL ON FUNCTION public.get_nomination_pledge_totals(UUID[], UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_nomination_pledge_totals(UUID[], UUID[]) TO service_role;
