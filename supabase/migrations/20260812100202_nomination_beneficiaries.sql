-- ============================================================================
-- Pledging P2: the beneficiary is a property of the NOMINATION, set by us, and
-- frozen once money is committed against it.
--
-- Today the FAN picks the charity in the pledge flow and the client sends
-- recipient_organization_id. Counsel's conditions do not survive that: the
-- charitable portion has to be earmarked to a NAMED organization that the
-- backer affirmatively directs funds to, and dLogos has to be the agent rather
-- than the chooser-on-the-backer's-behalf. A per-nomination assignment is what
-- makes the consent sentence able to name one charity, one legal name, one EIN,
-- and one assignment id.
--
--   D4  The beneficiary is set by a dLogos ADMIN today and by the podcaster
--       later. Keyed (podcast_id, nominee_profile_id), carrying a set_by
--       discriminator from day one so the later podcaster path is a value in a
--       column rather than a second table. The server-side resolver OVERRIDES
--       anything the client sends; recipient_organization_id comes out of the
--       client schema entirely (Track B).
--   D9  The beneficiary FREEZES once a pledge exists whose status is neither
--       'pending' nor 'failed' -- a draft affirmed nothing, and a failed pledge
--       never saved a card, so neither may fix a charity choice for good (the
--       exact predicate and its reasoning are in section 3). An admin who needs
--       to change course closes pledging for the nomination instead, which
--       mandatorily emails every pledger -- that path is P4. This migration only
--       supplies the refusal.
--   S21 is_501c3_verified was never enforced on any pledge path (the resolver
--       filtered is_active only), so an earmark could point at an unverified
--       org. Enforced here at assignment time as well as in the resolver.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The table.
--
-- nominee_profile_id NULL means "the podcast-level default": the assignment that
-- applies to a nominee with no row of its own. It is nominee_profile_id and not
-- x_handle because a nominee with no X account has no handle (see the column
-- comment in 20260610100008), and a beneficiary that cannot be assigned to an
-- X-less nominee is a beneficiary that cannot be assigned at all for some
-- nominations.
--
-- THE FK ACTIONS ARE EACH A DIFFERENT ANSWER, on purpose:
--   podcast_id       RESTRICT -- same reading as P0 gave podcast_pledges (S19):
--                    deleting a podcast must not silently retire the money
--                    arrangements attached to it.
--   nominee_profile_id NO ACTION (no clause) -- deliberately NOT the SET NULL
--                    that the repo uses for most profile references. SET NULL
--                    here would silently PROMOTE a nominee-specific assignment
--                    into the show-wide default, quietly re-pointing every other
--                    nominee's earmark. Refusing the profile delete is the
--                    smaller harm and the louder one.
--   organization_id  RESTRICT -- an org that a nomination names cannot be
--                    deleted out from under it. Note podcast_pledges'
--                    recipient_organization_id is ON DELETE SET NULL (from
--                    20260407000002), which is a pre-existing weakness on a
--                    different table and not this migration's to change.
--   set_by           SET NULL -- provenance, and the repo's convention for
--                    actor columns (release_verified_by, actor_id, reviewed_by).
--                    Losing who set it is survivable; losing the assignment is
--                    not.
--
-- The snapshots are stored even though organization_id can resolve them: the
-- consent sentence has to name the legal name and EIN AS THEY READ WHEN THE
-- ASSIGNMENT WAS MADE, and a verified_organizations row is editable. Snapshot
-- columns are what make an assignment id sufficient to reconstruct the sentence.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nomination_beneficiaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE RESTRICT,
    nominee_profile_id UUID REFERENCES public.profiles(id),
    organization_id UUID NOT NULL REFERENCES public.verified_organizations(id) ON DELETE RESTRICT,
    organization_name_snapshot TEXT NOT NULL,
    organization_ein_snapshot TEXT,
    set_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    set_by_role TEXT NOT NULL DEFAULT 'admin'
      CHECK (set_by_role IN ('admin', 'podcaster')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One assignment per (podcast, nominee), and ONE podcast-level default.
--
-- COALESCE(nominee_profile_id::text, 'general') is the same key spelling the
-- application's buildNominationKey uses and the same one P0's pending-draft
-- index uses (20260812100104). A plain UNIQUE (podcast_id, nominee_profile_id)
-- would NOT do the job: NULLs are distinct in a unique index, so a show could
-- accumulate any number of "the default" rows and the resolver's fallback would
-- pick one arbitrarily.
CREATE UNIQUE INDEX IF NOT EXISTS nomination_beneficiaries_nomination_key
  ON public.nomination_beneficiaries (
    podcast_id,
    (COALESCE(nominee_profile_id::text, 'general'))
  );

CREATE INDEX IF NOT EXISTS idx_nomination_beneficiaries_organization_id
  ON public.nomination_beneficiaries (organization_id);

-- Same REVOKE-then-GRANT discipline as the consents table above: this schema's
-- default privileges grant ALL on a new table to anon, authenticated and
-- service_role (20250320224025), so the revoke is what makes the posture real.
-- service_role keeps DELETE here, unlike the consents table: replacing an
-- assignment before any pledge exists is a legitimate admin action, and the
-- freeze trigger below is what stops it once money is committed.
REVOKE ALL ON TABLE public.nomination_beneficiaries FROM anon, authenticated;
REVOKE ALL ON TABLE public.nomination_beneficiaries FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.nomination_beneficiaries TO service_role;

ALTER TABLE public.nomination_beneficiaries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nomination_beneficiaries_service_role_all
  ON public.nomination_beneficiaries;
CREATE POLICY nomination_beneficiaries_service_role_all
ON public.nomination_beneficiaries
FOR ALL
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

DROP TRIGGER IF EXISTS update_nomination_beneficiaries_updated_at
  ON public.nomination_beneficiaries;
CREATE TRIGGER update_nomination_beneficiaries_updated_at
  BEFORE UPDATE ON public.nomination_beneficiaries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ----------------------------------------------------------------------------
-- 2. S21 -- an assignment may only name an active, 501(c)(3)-verified org.
--
-- The resolver enforces this on the READ side (Track B), which is the load-
-- bearing half: an org can be de-verified after an assignment is made, and only
-- a read-time check catches that. This trigger closes the other half -- an admin
-- cannot CREATE the bad assignment in the first place -- so the two together
-- mean a wrong earmark needs a state change after the fact rather than a typo.
--
-- A CHECK constraint cannot do this: the flags live on another table.
--
-- ERRCODE 'PLD01', not a bare P0001. The freeze trigger below raises 'PLD02',
-- because the server maps a refusal to an explanation for the admin and two
-- different refusals sharing P0001 would mean an unverified-org refusal being
-- reported as "this beneficiary is frozen" -- a false story about why the change
-- did not land. P0001 is also raised by at least two other triggers reachable
-- from a pledge write (the nominee-profile sync on podcast_pledges, and
-- podcast_pledge_consents' immutability guard), so it cannot carry a specific
-- meaning. These two codes are this migration's contract with the server:
--
--   PLD01  the named organization is not an active, 501(c)(3)-verified recipient
--   PLD02  the assignment is frozen by a pledge that already names it
--
-- WHEN THIS FIRES, stated precisely because the obvious reading is wrong:
-- `BEFORE UPDATE OF organization_id` fires when organization_id is PRESENT IN
-- THE SET LIST, not when its value changes. The admin writer always includes it,
-- so in practice EVERY admin edit of an assignment re-evaluates S21. The
-- consequence worth knowing: an assignment whose org has since been de-verified
-- cannot be edited through that writer at all, not even to correct a snapshot,
-- until the org is re-verified or the row is replaced. Only an UPDATE that omits
-- organization_id from its SET list skips this trigger.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_nomination_beneficiaries_require_verified_org()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_is_active BOOLEAN;
  v_is_verified BOOLEAN;
BEGIN
  -- A NULL organization_id is the NOT NULL constraint's business, not this
  -- trigger's. Short-circuiting keeps the error the honest one (23502) instead
  -- of a "does not exist" sentence about an id nobody supplied.
  IF NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT vo.is_active, vo.is_501c3_verified
    INTO v_is_active, v_is_verified
  FROM public.verified_organizations vo
  WHERE vo.id = NEW.organization_id;

  IF NOT FOUND THEN
    -- The FK would catch this too; reaching it first gives the honest sentence
    -- rather than a constraint name.
    RAISE EXCEPTION
      'nomination_beneficiaries: organization % does not exist', NEW.organization_id
      USING ERRCODE = 'PLD01';
  END IF;

  IF NOT COALESCE(v_is_active, false) OR NOT COALESCE(v_is_verified, false) THEN
    RAISE EXCEPTION
      'nomination_beneficiaries: organization % is not an active, 501(c)(3)-verified recipient',
      NEW.organization_id
      USING ERRCODE = 'PLD01';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_nomination_beneficiaries_require_verified_org() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_nomination_beneficiaries_require_verified_org
  ON public.nomination_beneficiaries;
CREATE TRIGGER tg_nomination_beneficiaries_require_verified_org
  BEFORE INSERT OR UPDATE OF organization_id ON public.nomination_beneficiaries
  FOR EACH ROW EXECUTE FUNCTION public.tg_nomination_beneficiaries_require_verified_org();

-- ----------------------------------------------------------------------------
-- 3. D9 -- the freeze. Refuses with ERRCODE 'PLD02' (see the code contract in
--    section 2; PLD01 is the unverified-org refusal and the two must stay
--    distinct so the server can tell an admin which one happened).
--
-- Once a committed pledge for this nomination exists, the organization it names
-- is fixed. The backer's consent sentence names that charity by legal name and
-- EIN, and moving the assignment afterwards would mean money committed under one
-- sentence being directed by another.
--
-- WHAT COUNTS AS COMMITTED: status NOT IN ('pending', 'failed').
--
-- 'pending' is a draft: nothing was affirmed and no consent names the charity.
-- 'failed' is the pledge that NEVER GOT A CARD -- that is P0's own description of
-- the (failed, failed) pair in podcast_pledges_status_pair_check, which that
-- constraint admits with NO CURRENT WRITER ("No writer yet",
-- 20260812100103:281). Nothing in the repo sets podcast_pledges.status =
-- 'failed' today; the only 'failed' writer is lib/pledging/attempts.ts on
-- podcast_pledge_charge_attempts, a different table. So the exclusion is
-- DEFENSIVE: it settles now what a future writer of that pair means here, rather
-- than leaving the first one to discover that a card that was never saved froze a
-- charity choice for good. An earlier revision of this migration used
-- `status <> 'pending'` and would have done exactly that.
--
-- Everything else counts, deliberately, including canceled, expired and
-- refunded: those rows DID affirm a consent that named the org, and their
-- history has to stay explicable afterwards. The way to change course once a
-- real commitment exists is P4's admin-close, which mandatorily emails every
-- pledger, not an UPDATE here.
--
-- THREE OPERATIONS ARE REFUSED, NOT ONE. The contract names the organization_id
-- change; refusing only that leaves two trivial bypasses that reach the same
-- end state:
--   * DELETE the row, INSERT a new one with a different org. The unique key is
--     (podcast_id, nominee key), so the slot is free the moment the row is gone.
--   * UPDATE podcast_id or nominee_profile_id to re-key the frozen row out of
--     the way, then INSERT a fresh assignment at the old key.
-- So the rule is "a frozen assignment cannot be moved, re-keyed, or removed",
-- and everything else about the row (snapshot corrections, set_by, set_by_role)
-- stays editable.
--
-- KNOWN NARROWING, stated rather than silently fixed: the check matches pledges
-- on the SAME nominee key. A podcast-level default therefore is NOT frozen by a
-- pledge for a nominee that merely INHERITED it. That is the contract's reading
-- and it is defensible -- the pledge row snapshots its own recipient columns and
-- its consent names the assignment id, so an inherited change cannot rewrite
-- what an existing backer agreed to; it only redirects FUTURE pledges for that
-- nominee, which is what changing a default means. If that ever needs widening
-- (the podcast-level row frozen by any inheriting nominee's pledge), it is a
-- deliberate change with a test to match, not a silent one. The pgTAP suite pins
-- the current behaviour so a future widening cannot happen by accident.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_nomination_beneficiaries_freeze()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_has_committed_pledge BOOLEAN;
BEGIN
  -- An UPDATE that moves neither the org nor the key is not a move.
  --
  -- NESTED rather than one AND chain on purpose: NEW is not assigned in a DELETE
  -- trigger, and SQL's AND carries no guarantee of left-to-right short-circuit,
  -- so a flat `TG_OP = 'UPDATE' AND NEW.organization_id ...` may evaluate the
  -- NEW reference on a DELETE and fail with a tuple-structure error instead of
  -- the freeze refusal.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
       AND NEW.podcast_id IS NOT DISTINCT FROM OLD.podcast_id
       AND NEW.nominee_profile_id IS NOT DISTINCT FROM OLD.nominee_profile_id THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.podcast_pledges pp
    WHERE pp.podcast_id = OLD.podcast_id
      AND COALESCE(pp.nominee_profile_id::text, 'general')
          = COALESCE(OLD.nominee_profile_id::text, 'general')
      AND pp.status NOT IN ('pending', 'failed')
  ) INTO v_has_committed_pledge;

  IF v_has_committed_pledge THEN
    RAISE EXCEPTION
      'nomination_beneficiaries: the beneficiary for podcast % / nominee % is frozen because a committed pledge already names it',
      OLD.podcast_id, COALESCE(OLD.nominee_profile_id::text, 'general')
      USING ERRCODE = 'PLD02';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_nomination_beneficiaries_freeze() FROM PUBLIC, anon, authenticated;

-- Trigger names decide firing order among BEFORE ROW triggers (alphabetical), so
-- freeze < require_verified_org < update_..._updated_at. That is the order we
-- want: on a frozen row the refusal a reader needs to see is the freeze, not a
-- complaint about the org they were trying to move to.
DROP TRIGGER IF EXISTS tg_nomination_beneficiaries_freeze
  ON public.nomination_beneficiaries;
CREATE TRIGGER tg_nomination_beneficiaries_freeze
  BEFORE UPDATE OR DELETE ON public.nomination_beneficiaries
  FOR EACH ROW EXECUTE FUNCTION public.tg_nomination_beneficiaries_freeze();

COMMENT ON TABLE public.nomination_beneficiaries IS
  'The charity a nomination''s earmarked portion is directed to. One row per '
  '(podcast_id, nominee key), where a NULL nominee_profile_id is the '
  'podcast-level default the resolver falls back to. Set by a dLogos admin '
  'today and by the podcaster later (set_by_role), per D4 -- the server resolver '
  'overrides anything a client sends. Frozen by '
  'tg_nomination_beneficiaries_freeze (SQLSTATE PLD02) once a pledge for the '
  'same nomination has a status outside (pending, failed), i.e. one that '
  'affirmed a consent naming the org (D9); changing course after that is P4''s '
  'admin-close, which emails every pledger. A refusal naming an org that is not '
  'active and 501(c)(3)-verified is SQLSTATE PLD01, a different refusal.';

COMMENT ON COLUMN public.nomination_beneficiaries.nominee_profile_id IS
  'NULL means the podcast-level default. Keyed on the profile id, not x_handle, '
  'so an X-less nominee can be assigned a beneficiary at all.';

COMMENT ON COLUMN public.nomination_beneficiaries.organization_name_snapshot IS
  'The org''s legal name as it read when the assignment was made. Stored rather '
  'than joined because the consent sentence must name what the backer saw, and '
  'verified_organizations rows are editable.';

COMMENT ON COLUMN public.nomination_beneficiaries.set_by_role IS
  'Who chose: admin today, podcaster once that path exists (D4). A chip that '
  'says "chosen by the show" must only render for ''podcaster'' -- an admin '
  'choice presented as the host''s is a claim about the host we cannot stand '
  'behind.';
