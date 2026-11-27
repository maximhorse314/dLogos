-- ============================================================================
-- Pledging P4: episode confirmation becomes a FACT, not a pledge write.
--
-- Today the only way anyone declares that an episode shipped is
-- verifyReleaseForNomination, a set-based UPDATE that stamps
-- release_verified_at / release_verified_by / episode_url and
-- conditional_status = 'scheduled_for_charge' onto every matching pledge. So the
-- attestation has no home of its own: it is smeared across the rows it
-- authorizes, which produces two problems this table exists to end.
--
--   1. IT ARBITRATES THE REVOKE-VS-CONFIRM RACE INSTEAD OF DISSOLVING IT. With
--      the attestation living on the pledge, a revocation and a confirmation are
--      two writers of one column and the winner is whoever ran last. With the
--      attestation in its own row, both contenders re-read the SAME fact under
--      the pledge's own row lock, and D6's ruling (revocation wins) is a
--      property of the lock rather than of the ordering.
--   2. A CONFIRMATION FOR A NOMINATION WITH NO PLEDGES LEAVES NO TRACE AT ALL.
--      An admin who confirms an episode a day before the first pledge lands has
--      recorded nothing, and the pledge that arrives afterwards is not staged.
--      Here the fact stands on its own and the staging function derives from it.
--
-- WHAT THIS TABLE DOES NOT REPLACE. conditional_status = 'scheduled_for_charge'
-- survives as an operator-visible STAGING MARKER derived from the fact
-- (stage_pledges_for_confirmed_episode, 20260812100404), because
-- fetchReleaseQueue and the charge-later batch's eligible filter both read it
-- and the admin queue has to keep working. The claim
-- (claim_pledge_for_charge, 20260812100403) requires THE FACT and never the
-- marker, which is what makes the marker recomputable rather than authoritative.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The table.
--
-- THE FK ACTIONS ARE EACH A DIFFERENT ANSWER, following 20260812100202's
-- discipline of saying which and why rather than reaching for the house default:
--
--   podcast_id         RESTRICT -- S19's reading, third time: deleting a podcast
--                      must not silently retire the money arrangements attached
--                      to it, and an attestation that an episode shipped is one.
--   nominee_profile_id RESTRICT -- deliberately NOT the SET NULL this repo uses
--                      for most profile references. This row is an attestation
--                      ABOUT A SPECIFIC PERSON; SET NULL would silently promote
--                      it into the podcast-level confirmation and authorize
--                      charging every other nominee's pledges on that show.
--                      S19's lesson applied to a person rather than a show:
--                      erasing the target of an outstanding pledge must not
--                      proceed quietly.
--   episode_id         SET NULL -- optional provenance, see the column comment.
--   confirmed_by /
--   revoked_by         SET NULL -- the repo's convention for actor columns
--                      (release_verified_by, actor_id, reviewed_by). Losing who
--                      attested is survivable; losing the attestation is not.
--
-- episode_url is the attested fact and is NOT NULL. episode_id is the link to a
-- real episodes row and is nullable because there is nothing to populate it
-- from: episodes.campaign_guest_profile_id exists (20260610200000:23) and is
-- written by NOTHING, so no automatic linkage exists to inherit. The column is
-- here for the day something populates it rather than as a field anyone fills in
-- today.
--
-- No updated_at touch trigger, deliberately, and for the reason
-- 20260812100104:29-32 gives: podcast_pledges, podcast_pledge_transactions,
-- podcast_pledge_charge_attempts and podcast_pledge_communications all leave
-- updated_at to the writer, and this table sits alongside them.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nomination_episode_confirmations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    podcast_id UUID NOT NULL REFERENCES public.podcasts(id) ON DELETE RESTRICT,
    nominee_profile_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
    episode_url TEXT NOT NULL,
    episode_id UUID REFERENCES public.episodes(id) ON DELETE SET NULL,
    confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    revocation_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. At most one LIVE confirmation per nomination, in TWO partial indexes.
--
-- nominee_profile_id is nullable, for podcast-level pledging and for X-less
-- nominees, and NULLS ARE DISTINCT IN A UNIQUE INDEX. So a plain
-- UNIQUE (podcast_id, nominee_profile_id) would let a show accumulate any number
-- of "the podcast-level confirmation" rows, and the predicate below would then
-- answer true off whichever one it happened to find. The repo has hit this shape
-- twice before (podcast_pledges_pending_draft_key 20260812100104,
-- nomination_beneficiaries_nomination_key 20260812100202) and solved it both
-- times with COALESCE(nominee_profile_id::text, 'general') inside ONE index.
--
-- TWO PARTIAL INDEXES ARE USED HERE INSTEAD, and the difference is deliberate
-- rather than inconsistent. Those two tables need uniqueness over ALL rows, so a
-- single expression index is the only option. This table needs uniqueness over
-- LIVE rows only -- revoked confirmations accumulate as history, which is the
-- whole point of expressing un-confirmation as a revocation rather than a delete
-- -- and a partial index carries that predicate directly. Written as two so the
-- NULL-nominee shape is a named index with its own predicate that a test can
-- assert on, rather than a COALESCE default nobody reads.
--
-- CONSEQUENCE WORTH KNOWING: re-confirming after a revocation INSERTS A NEW ROW.
-- The old row stays, revoked, with its reason. Nothing is ever un-revoked (see
-- section 4), so the history of an episode being confirmed, retracted and
-- confirmed again is three rows and is readable in order.
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS nomination_episode_confirmations_live_nominee_key
  ON public.nomination_episode_confirmations (podcast_id, nominee_profile_id)
  WHERE revoked_at IS NULL AND nominee_profile_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS nomination_episode_confirmations_live_podcast_key
  ON public.nomination_episode_confirmations (podcast_id)
  WHERE revoked_at IS NULL AND nominee_profile_id IS NULL;

-- History reads: every confirmation and retraction for one show, newest first.
CREATE INDEX IF NOT EXISTS nomination_episode_confirmations_podcast_idx
  ON public.nomination_episode_confirmations (podcast_id, confirmed_at DESC);

-- ----------------------------------------------------------------------------
-- 2b. The revocation columns move together, or not at all.
--
-- THE RESIDUAL OF THE FREEZE, AND A TRIGGER CANNOT CLOSE IT. The trigger in section
-- 4 seals revoked_by and revocation_reason once revoked_at is set, which leaves the
-- window BEFORE that: on a LIVE confirmation both are freely writable, so a row
-- could read "revoked by this admin, for that reason" while revoked_at is NULL and
-- the confirmation is still authorizing charges. Nothing would refuse it, and every
-- history read would show a retraction that never happened.
--
-- A CHECK is the right mechanism precisely because it is not about transitions: the
-- rule is a property of the ROW, so it holds at INSERT as well as UPDATE, and it
-- holds against the table owner and any future SECURITY DEFINER function without a
-- trigger having to be consulted.
--
-- The converse is deliberately NOT required. A revocation with no reason and no
-- named actor is permitted: revoked_at alone is the operative fact, and refusing a
-- retraction because its explanation was thin would block the one legal mutation
-- this table has.
--
-- Added VALIDATED: the table is created in this same file, so there is nothing to
-- scan.
-- ----------------------------------------------------------------------------
ALTER TABLE public.nomination_episode_confirmations
  DROP CONSTRAINT IF EXISTS nomination_episode_confirmations_revocation_complete_check;

ALTER TABLE public.nomination_episode_confirmations
  ADD CONSTRAINT nomination_episode_confirmations_revocation_complete_check
  CHECK (
    revoked_at IS NOT NULL
    OR (revoked_by IS NULL AND revocation_reason IS NULL)
  );

-- ----------------------------------------------------------------------------
-- 3. Posture: service-role only, RLS on.
--
-- The RLS + service_role FOR ALL policy shape is
-- podcast_pledge_charge_attempts' (20260812100104:54-62).
--
-- NOTE ON THE DEFAULT GRANTS, the trap 20260812100201:59-64 documents:
-- 20250320224025 sets ALTER DEFAULT PRIVILEGES ... GRANT ALL ON TABLES TO anon,
-- authenticated, service_role in this schema, so a newly created table arrives
-- fully granted to all three. Every grant below is therefore REVOKE-then-GRANT
-- rather than GRANT alone. A bare GRANT would leave the inherited DELETE in
-- place and this attestation would be erasable by the API.
--
-- DELETE IS WITHHELD. Un-confirmation is a revocation, and section 4 refuses the
-- delete for the owner too.
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.nomination_episode_confirmations FROM anon, authenticated;
REVOKE ALL ON TABLE public.nomination_episode_confirmations FROM service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.nomination_episode_confirmations TO service_role;

ALTER TABLE public.nomination_episode_confirmations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nomination_episode_confirmations_service_role_all
  ON public.nomination_episode_confirmations;
CREATE POLICY nomination_episode_confirmations_service_role_all
ON public.nomination_episode_confirmations
FOR ALL
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

-- ----------------------------------------------------------------------------
-- 4. Immutability in its GUARDED-TRANSITION form, refusing with PLD04.
--
-- This is podcast_pledge_communications' column-scoped freeze
-- (20260812100301:332-345), not podcast_pledge_consents' flat always-raise, and
-- the difference is the point: this table has EXACTLY ONE legal mutation. A
-- confirmation can be retracted, and nothing else about it can ever move.
--
-- So the trigger permits a change only when every other column is untouched AND
-- revoked_at moves NULL -> value. A revocation cannot be un-revoked, re-dated,
-- re-attributed, or re-explained. Re-confirming inserts a new row instead, which
-- is what keeps the history additive.
--
-- episode_id IS FROZEN TOO, and that is a real cost stated rather than
-- discovered: the day something starts populating episodes.campaign_guest_profile_id,
-- linking existing confirmations to their episode rows will need a migration
-- that relaxes this trigger for that one column. That is the right price. An
-- attestation whose subject can be re-pointed after the fact is not an
-- attestation, and a backfill of a compliance-adjacent row should be a
-- deliberate, reviewed change rather than an UPDATE any route can issue.
--
-- ERRCODE 'PLD04' continues the ladder P2 and P3 built. Two triggers sharing the
-- default P0001 is how an API route ends up telling an admin a false story about
-- why a change did not land, and P0001 is already raised by at least four
-- triggers reachable from a pledge write:
--
--   PLD01  the named organization is not an active, verified recipient
--   PLD02  the beneficiary assignment is frozen by a pledge that names it
--   PLD03  a communication's content cannot be rewritten after insert
--   PLD04  a pledging fact-table attestation cannot be rewritten, only retracted
--
-- PLD04'S MEANING IS THE GENERAL ONE, and it covers TWO tables: this one and
-- nomination_pledge_closures (20260812100408). Both are attestations with exactly
-- one legal mutation, and a caller always knows which table it just addressed, so
-- nothing has to disambiguate them at runtime. Sharing one code keeps the phase
-- contract -- P4 mints PLD04 and nothing else -- without giving a SQLSTATE two
-- UNRELATED meanings, which is the failure PLD01 and PLD02 exist to prevent.
--
-- The claim and the revocation RPC RETURN refusal codes rather than raising, so
-- they need no SQLSTATE of their own.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_nomination_episode_confirmations_frozen()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id                 IS DISTINCT FROM OLD.id
  OR NEW.podcast_id         IS DISTINCT FROM OLD.podcast_id
  OR NEW.nominee_profile_id IS DISTINCT FROM OLD.nominee_profile_id
  OR NEW.episode_url        IS DISTINCT FROM OLD.episode_url
  OR NEW.episode_id         IS DISTINCT FROM OLD.episode_id
  OR NEW.confirmed_at       IS DISTINCT FROM OLD.confirmed_at
  OR NEW.confirmed_by       IS DISTINCT FROM OLD.confirmed_by
  OR NEW.created_at         IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION
      'nomination_episode_confirmations is immutable except for its revocation'
      USING ERRCODE = 'PLD04';
  END IF;

  -- The one legal transition, and only in one direction. A revoked_at that could
  -- return to NULL would make "at most one live confirmation" a claim about the
  -- present rather than a fact about the record.
  --
  -- ONCE REVOKED, THE WHOLE REVOCATION IS SEALED, not just its timestamp. An
  -- earlier revision of this trigger guarded revoked_at alone, which left
  -- revoked_by and revocation_reason editable forever on a revoked row: the
  -- retraction could be re-attributed to a different admin, or its stated reason
  -- rewritten, long after the fact -- while this file's comments, the table comment
  -- and the phase contract all said it could not be. On a compliance-adjacent
  -- attestation that gap IS the thing the trigger exists for, so it is closed here
  -- rather than described more carefully.
  --
  -- updated_at stays movable on a revoked row: it is bookkeeping rather than part of
  -- the attestation, and refusing a no-op touch would buy nothing.
  IF OLD.revoked_at IS NOT NULL
     AND (NEW.revoked_at        IS DISTINCT FROM OLD.revoked_at
       OR NEW.revoked_by        IS DISTINCT FROM OLD.revoked_by
       OR NEW.revocation_reason IS DISTINCT FROM OLD.revocation_reason) THEN
    RAISE EXCEPTION
      'nomination_episode_confirmations: a revoked confirmation cannot be un-revoked, re-dated, re-attributed or re-explained; confirm again with a new row'
      USING ERRCODE = 'PLD04';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_nomination_episode_confirmations_frozen()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_nomination_episode_confirmations_frozen
  ON public.nomination_episode_confirmations;
CREATE TRIGGER tg_nomination_episode_confirmations_frozen
  BEFORE UPDATE ON public.nomination_episode_confirmations
  FOR EACH ROW EXECUTE FUNCTION public.tg_nomination_episode_confirmations_frozen();

-- DELETE is refused outright, by everyone. The grant already withholds it from
-- service_role; this stops the owner and any future SECURITY DEFINER function.
--
-- It raises the DEFAULT P0001 rather than PLD04, for the reason
-- 20260812100301:371-376 gives about its own delete guard: PLD04 means "you
-- tried to rewrite a frozen confirmation", a refused DELETE is a different
-- refusal, and no route can even issue one, so nothing needs to branch on it.
CREATE OR REPLACE FUNCTION public.tg_nomination_episode_confirmations_no_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'nomination_episode_confirmations rows cannot be deleted; revoke instead';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_nomination_episode_confirmations_no_delete()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tg_nomination_episode_confirmations_no_delete
  ON public.nomination_episode_confirmations;
CREATE TRIGGER tg_nomination_episode_confirmations_no_delete
  BEFORE DELETE ON public.nomination_episode_confirmations
  FOR EACH ROW EXECUTE FUNCTION public.tg_nomination_episode_confirmations_no_delete();

-- ----------------------------------------------------------------------------
-- 5. The predicate. ONE definition of "the episode shipped", called by the
--    claim and by the staging function, re-implemented by nobody.
--
-- THE MATCH IS EXACT ON THE NOMINEE, WITH NO PODCAST-LEVEL FALLBACK, and this is
-- the most consequential line in the file. nomination_beneficiaries DOES fall
-- back (a nominee with no assignment inherits the show's default), the two
-- tables are keyed identically, and they sit one migration apart, so the
-- temptation to make this read the same way is real. It must not:
--
--   A beneficiary default answers "where should this money go", and inheriting a
--   sensible answer is a convenience. A confirmation answers "did the episode
--   with THIS PERSON on it ship", and inheriting that answer would let one
--   attestation about one episode authorize charging every backer of every other
--   guest on the show. That is not a convenience, it is a false statement that
--   moves money.
--
-- So a podcast-level confirmation (NULL nominee) authorizes only podcast-level
-- pledges, and a nominee's pledge needs that nominee's own confirmation.
--
-- Written as two explicit NULL branches rather than
-- COALESCE(nominee_profile_id::text, 'general'), for two reasons: it matches the
-- two partial indexes above exactly, so the lookup can use them, and it makes
-- the no-fallback rule visible in the code instead of hidden in a default
-- string.
--
-- STABLE rather than IMMUTABLE because it reads a table. COALESCE(..., false)
-- makes it total: no live row returns false rather than NULL, so a caller
-- cannot forget to COALESCE and get a NULL that silently drops a WHERE clause.
-- SET search_path = public because it is SECURITY DEFINER-adjacent by use (the
-- claim calls it from inside a definer function) and it resolves a table name.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.nomination_episode_confirmed(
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
      FROM public.nomination_episode_confirmations c
      WHERE c.podcast_id = p_podcast_id
        AND c.revoked_at IS NULL
        AND (
          (p_nominee_profile_id IS NULL AND c.nominee_profile_id IS NULL)
          OR c.nominee_profile_id = p_nominee_profile_id
        )
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.nomination_episode_confirmed(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nomination_episode_confirmed(UUID, UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Comments.
-- ----------------------------------------------------------------------------
COMMENT ON TABLE public.nomination_episode_confirmations IS
  'THE attestation that a nomination''s episode shipped, and the claim''s only '
  'authority for moving money. One live row per nomination, enforced by two '
  'partial unique indexes because nominee_profile_id is nullable and NULLs are '
  'distinct in a unique index. Rows are immutable except for a one-way '
  'revocation (tg_nomination_episode_confirmations_frozen, SQLSTATE PLD04); '
  'DELETE is refused by trigger and ungranted, so retraction is a revoked row '
  'and re-confirmation is a new one. conditional_status = '
  '''scheduled_for_charge'' is NOT this: it is an operator-visible staging '
  'marker DERIVED from these rows by stage_pledges_for_confirmed_episode, and '
  'claim_pledge_for_charge requires the fact rather than the marker.';

COMMENT ON COLUMN public.nomination_episode_confirmations.nominee_profile_id IS
  'The person the episode was confirmed for. NULL means the PODCAST-LEVEL '
  'confirmation, which authorizes podcast-level pledges only: '
  'nomination_episode_confirmed matches this column exactly and never falls back '
  'from a nominee to the show, because inheriting a confirmation would let one '
  'attestation charge backers of guests who never appeared. ON DELETE RESTRICT '
  'rather than SET NULL for the same reason: SET NULL would silently promote a '
  'nominee-specific row into that podcast-level one.';

COMMENT ON COLUMN public.nomination_episode_confirmations.episode_url IS
  'The attested fact: where the episode can be found. NOT NULL, because an '
  'attestation with nothing to point at authorizes a charge on somebody''s word '
  'alone.';

COMMENT ON COLUMN public.nomination_episode_confirmations.episode_id IS
  'Optional link to a real episodes row, and UNPOPULATED today: '
  'episodes.campaign_guest_profile_id exists but is written by nothing, so there '
  'is no automatic linkage to inherit. Frozen by the immutability trigger like '
  'every other non-revocation column, so a future backfill needs a migration '
  'that relaxes the trigger for this column. That price is deliberate.';

COMMENT ON COLUMN public.nomination_episode_confirmations.revoked_at IS
  'The ONE mutable fact on this row, and it moves only NULL -> value. A revoked '
  'confirmation stops authorizing charges and stays as history. Once it is set, the '
  'whole revocation is sealed: the trigger refuses to un-revoke, re-date, '
  're-attribute (revoked_by) or re-explain (revocation_reason) it, so re-confirming '
  'is a new row and a retraction cannot be quietly rewritten afterwards.';

COMMENT ON FUNCTION public.nomination_episode_confirmed(UUID, UUID) IS
  'THE ONLY definition of whether a nomination''s episode has shipped: a live '
  '(unrevoked) row in nomination_episode_confirmations for exactly this '
  '(podcast, nominee) pair. Matches the nominee EXACTLY -- a podcast-level '
  'confirmation does not cover a named nominee, and vice versa -- because an '
  'inherited confirmation would authorize charging backers of a guest who never '
  'appeared. Called by claim_pledge_for_charge and by '
  'stage_pledges_for_confirmed_episode. Do not re-implement it as a filter in a '
  'query; call it.';
