-- ============================================================================
-- Pledging P4 (I1): closing pledging for a nomination becomes a DURABLE FACT.
--
-- R1 ruled that an admin may close pledging for a nomination, revoking every open
-- pledge and emailing every backer. All of that shipped EXCEPT the part that makes
-- the close mean anything afterwards: nothing recorded that the nomination was
-- closed, so a new pledge on the same pairing still succeeded end to end and
-- landed (confirmed, active). The close was an action with no consequence.
--
-- THE ONLY EXISTING LEVER IS THE WRONG SHAPE. page_config.pledge_enabled is
-- PODCAST-WIDE, so using it to close one nomination switches pledging off for
-- every other nomination on that show. A closure is per (podcast, nominee), which
-- is the same key nomination_beneficiaries and nomination_episode_confirmations
-- already use.
--
-- A second consequence the fact table fixes on its own: a close on a nomination
-- with NO open pledges wrote nothing anywhere and answered "Pledging closed". With
-- this table the close is recorded whether or not it had pledges to revoke, which
-- is the case where the record matters most -- there is no revocation trail to
-- infer it from.
--
-- CONVENTIONS ARE nomination_episode_confirmations' (20260812100401), deliberately:
-- the same key, the same partial-unique treatment of the nullable nominee, the same
-- retract-rather-than-delete semantics, the same posture, and the same SQLSTATE.
-- One exception, and it is the important one -- see the predicate in section 5,
-- whose fallback rule is the OPPOSITE of the confirmation helper's, for a reason.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The table.
--
-- reason is NOT NULL. R1 requires the closure reason to travel into every revoked
-- pledge's event and into the mandatory email, and revoke_pledge already REFUSES an
-- admin revocation that carries no reason (20260812100404). A closure row without
-- one could not explain the revocations it caused, and it is the artifact that
-- explains a frozen beneficiary assignment afterwards.
--
-- reopened_at is the one legal mutation, exactly as revoked_at is on the
-- confirmations table: an admin who closed a nomination by mistake needs a path
-- that does not involve deleting a compliance-adjacent record.
--
-- FK actions follow 20260812100401's reasoning point for point: podcast_id and
-- nominee_profile_id RESTRICT (deleting the subject of a closure must not proceed
-- quietly, and SET NULL on the nominee would silently PROMOTE a per-nominee closure
-- into a show-wide one -- which here would close pledging for every other nominee
-- on the show); the actor columns SET NULL, the repo's convention for provenance.
--
-- No updated_at touch trigger, matching every other table in this family
-- (20260812100104:29-32): writers set it.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nomination_pledge_closures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE RESTRICT,
    nominee_profile_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
    reason TEXT NOT NULL,
    closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reopened_at TIMESTAMPTZ,
    reopened_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reopen_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. At most one ACTIVE closure per nomination, in two partial indexes.
--
-- The same trap as the confirmations table: nominee_profile_id is nullable for
-- podcast-level pledging and for X-less nominees, and NULLS ARE DISTINCT in a
-- unique index, so a single UNIQUE (podcast_id, nominee_profile_id) would let a
-- show accumulate any number of "the show-wide closure" rows. Two partial indexes
-- carry the active-only predicate directly and give the NULL-nominee shape its own
-- named index a test can assert on.
--
-- Reopened rows accumulate as history, so a nomination closed, reopened and closed
-- again is three rows readable in order.
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS nomination_pledge_closures_active_nominee_key
  ON public.nomination_pledge_closures (podcast_id, nominee_profile_id)
  WHERE reopened_at IS NULL AND nominee_profile_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS nomination_pledge_closures_active_podcast_key
  ON public.nomination_pledge_closures (podcast_id)
  WHERE reopened_at IS NULL AND nominee_profile_id IS NULL;

CREATE INDEX IF NOT EXISTS nomination_pledge_closures_podcast_idx
  ON public.nomination_pledge_closures (podcast_id, closed_at DESC);

-- ----------------------------------------------------------------------------
-- 3. The reopen columns move together, or not at all.
--
-- Applied here at the outset rather than after a review round, because it is the
-- same defect the confirmations table shipped and then fixed: the freeze trigger
-- can only seal these columns ONCE reopened_at is set, which leaves the window
-- before that, where a row could read "reopened by this admin, for that reason"
-- while reopened_at is NULL and the closure is still refusing new pledges. A CHECK
-- covers it because the rule is a property of the ROW, so it holds at INSERT too.
--
-- The converse is deliberately not required: a reopen carrying only its timestamp
-- is legal. reopened_at alone is the operative fact.
-- ----------------------------------------------------------------------------
ALTER TABLE public.nomination_pledge_closures
  DROP CONSTRAINT IF EXISTS nomination_pledge_closures_reopen_complete_check;

ALTER TABLE public.nomination_pledge_closures
  ADD CONSTRAINT nomination_pledge_closures_reopen_complete_check
  CHECK (
    reopened_at IS NOT NULL
    OR (reopened_by IS NULL AND reopen_reason IS NULL)
  );

-- ----------------------------------------------------------------------------
-- 4. Posture and immutability: 20260812100401's, including its SQLSTATE.
--
-- REVOKE-then-GRANT because this schema's default privileges grant ALL on a new
-- table to anon, authenticated and service_role (20250320224025). No DELETE: a
-- closure is retracted by reopening it.
--
-- PLD04 IS REUSED RATHER THAN A FIFTH CODE MINTED, and the reasoning matters
-- because the whole point of the ladder is that a code carries one meaning. PLD04's
-- meaning is stated as the general one it always described: AN ATTESTATION ROW IN A
-- PLEDGING FACT TABLE CANNOT BE REWRITTEN, ONLY RETRACTED. Both tables are
-- attestations with exactly one legal mutation, and a caller always knows which
-- table it just addressed, so nothing has to disambiguate them at runtime. The
-- phase contract is also explicit that P4 mints PLD04 and nothing else.
--
--   PLD01  the named organization is not an active, verified recipient
--   PLD02  the beneficiary assignment is frozen by a pledge that names it
--   PLD03  a communication's content cannot be rewritten after insert
--   PLD04  a pledging fact-table attestation cannot be rewritten, only retracted
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.nomination_pledge_closures FROM anon, authenticated;
REVOKE ALL ON TABLE public.nomination_pledge_closures FROM service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.nomination_pledge_closures TO service_role;

ALTER TABLE public.nomination_pledge_closures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nomination_pledge_closures_service_role_all
  ON public.nomination_pledge_closures;
CREATE POLICY nomination_pledge_closures_service_role_all
ON public.nomination_pledge_closures
FOR ALL
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

CREATE OR REPLACE FUNCTION public.tg_nomination_pledge_closures_frozen()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id                 IS DISTINCT FROM OLD.id
  OR NEW.podcast_id         IS DISTINCT FROM OLD.podcast_id
  OR NEW.nominee_profile_id IS DISTINCT FROM OLD.nominee_profile_id
  OR NEW.reason             IS DISTINCT FROM OLD.reason
  OR NEW.closed_at          IS DISTINCT FROM OLD.closed_at
  OR NEW.closed_by          IS DISTINCT FROM OLD.closed_by
  OR NEW.created_at         IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION
      'nomination_pledge_closures is immutable except for its reopening'
      USING ERRCODE = 'PLD04';
  END IF;

  -- Once reopened, the whole reopening is sealed. Same rule the confirmations
  -- table needed a round to learn: guarding only the timestamp would leave a
  -- retraction re-attributable and re-explainable forever.
  IF OLD.reopened_at IS NOT NULL
     AND (NEW.reopened_at    IS DISTINCT FROM OLD.reopened_at
       OR NEW.reopened_by    IS DISTINCT FROM OLD.reopened_by
       OR NEW.reopen_reason  IS DISTINCT FROM OLD.reopen_reason) THEN
    RAISE EXCEPTION
      'nomination_pledge_closures: a reopened closure cannot be un-reopened, re-dated, re-attributed or re-explained; close again with a new row'
      USING ERRCODE = 'PLD04';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_nomination_pledge_closures_frozen()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_nomination_pledge_closures_frozen
  ON public.nomination_pledge_closures;
CREATE TRIGGER tg_nomination_pledge_closures_frozen
  BEFORE UPDATE ON public.nomination_pledge_closures
  FOR EACH ROW EXECUTE FUNCTION public.tg_nomination_pledge_closures_frozen();

CREATE OR REPLACE FUNCTION public.tg_nomination_pledge_closures_no_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'nomination_pledge_closures rows cannot be deleted; reopen instead';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_nomination_pledge_closures_no_delete()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_nomination_pledge_closures_no_delete
  ON public.nomination_pledge_closures;
CREATE TRIGGER tg_nomination_pledge_closures_no_delete
  BEFORE DELETE ON public.nomination_pledge_closures
  FOR EACH ROW EXECUTE FUNCTION public.tg_nomination_pledge_closures_no_delete();

-- ----------------------------------------------------------------------------
-- 5. The predicate the draft path reads, AND ITS FALLBACK RULE IS THE OPPOSITE OF
--    nomination_episode_confirmed's. This is the one place these two fact tables
--    deliberately disagree, so it is written out rather than left to be noticed.
--
-- nomination_episode_confirmed matches the nominee EXACTLY and never falls back
-- from a show-wide row to a named nominee, because it AUTHORIZES money movement: an
-- inherited confirmation would charge the backers of a guest who never appeared.
--
-- This predicate WITHHOLDS money movement, so inheritance runs the safe way. A
-- show-wide closure means pledging is closed for that show, and a new pledge for
-- any nominee under it must be refused. Reading only the exact pairing would let a
-- show-wide closure be walked straight around by pledging for a named guest.
--
-- The rule in one sentence: an authorization must never be inherited, and a
-- prohibition must always be. Both helpers follow it; that is why they look
-- different.
--
-- STABLE (it reads a table), COALESCE(..., false) so it is total, and
-- SET search_path = public because the claim-side helpers are called from inside
-- SECURITY DEFINER bodies and this one will be too.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.nomination_pledging_closed(
  p_podcast_id UUID,
  p_nominee_profile_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    EXISTS (
      SELECT 1
      FROM public.nomination_pledge_closures c
      WHERE c.podcast_id = p_podcast_id
        AND c.reopened_at IS NULL
        AND (
          -- the show-wide closure, which covers every nomination on the show
          c.nominee_profile_id IS NULL
          -- or this nomination's own
          OR c.nominee_profile_id IS NOT DISTINCT FROM p_nominee_profile_id
        )
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.nomination_pledging_closed(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nomination_pledging_closed(UUID, UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Comments.
-- ----------------------------------------------------------------------------
COMMENT ON TABLE public.nomination_pledge_closures IS
  'THE record that an admin closed pledging for a nomination (R1), and the thing '
  'that makes a close mean something after the revocations are done. Keyed '
  '(podcast_id, nominee_profile_id) with a NULL nominee meaning the whole show; one '
  'ACTIVE closure per pairing, enforced by two partial unique indexes because NULLs '
  'are distinct in a unique index. Rows are immutable except for a one-way '
  'reopening (tg_nomination_pledge_closures_frozen, SQLSTATE PLD04) and DELETE is '
  'refused, so retraction is a reopened row and re-closing is a new one. Written by '
  'the admin close route; read through nomination_pledging_closed by the draft and '
  'beneficiary paths, which refuse a new pledge while a closure is active. A close '
  'on a nomination with no open pledges writes a row here and nothing else, which '
  'is the case where this record matters most.';

COMMENT ON COLUMN public.nomination_pledge_closures.nominee_profile_id IS
  'The nomination closed. NULL means the WHOLE SHOW, and nomination_pledging_closed '
  'treats a NULL row as covering every nominee on that podcast -- the opposite of '
  'nomination_episode_confirmed''s exact match, because that helper authorizes a '
  'charge and this one withholds one: an authorization must never be inherited and a '
  'prohibition must always be. ON DELETE RESTRICT rather than SET NULL, since SET '
  'NULL would silently promote a per-nominee closure into a show-wide one.';

COMMENT ON COLUMN public.nomination_pledge_closures.reason IS
  'Why pledging was closed. NOT NULL because R1 carries this sentence into every '
  'revoked pledge''s event and into the mandatory email, and because it is what '
  'explains a frozen beneficiary assignment to whoever reads the nomination later.';

COMMENT ON COLUMN public.nomination_pledge_closures.reopened_at IS
  'The ONE mutable fact on this row, and it moves only NULL -> value. Once set, the '
  'whole reopening is sealed: the trigger refuses to un-reopen, re-date, '
  're-attribute or re-explain it, so re-closing is a new row.';

COMMENT ON FUNCTION public.nomination_pledging_closed(UUID, UUID) IS
  'THE ONLY definition of whether pledging is closed for a nomination: an active '
  '(unreopened) row for this exact pairing, OR a show-wide row (NULL nominee) for '
  'this podcast. INHERITS from the show DOWN to the nominee, deliberately unlike '
  'nomination_episode_confirmed -- this predicate withholds money movement rather '
  'than authorizing it, so a show-wide closure must not be walked around by '
  'pledging for a named guest. Read by the draft path and the beneficiary resolver; '
  'do not re-implement it as a filter in a query.';
