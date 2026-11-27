-- ============================================================================
-- D9's beneficiary freeze becomes RECOVERABLE, and keeps its non-production
-- override.
--
-- TWO CHANGES, ONE FILE, because this migration has never run anywhere (it
-- exists only on fix/pledging-live-round) and a second migration correcting an
-- unshipped one would leave two files to read for one rule.
--
-- ── 1. WHAT THE FREEZE USED TO BE, AND WHY IT WAS TOO WIDE ──────────────────
-- 20260812100202 froze a nomination's beneficiary once ANY pledge for it had a
-- status outside ('pending','failed'). That set includes `canceled`, `expired`
-- and every retired shape, so a nomination whose pledges were ALL revoked by
-- P4's admin-close stayed frozen forever -- and admin-close is the one path the
-- design offers for changing course. The recovery route therefore ended in the
-- state it was supposed to escape: an admin could close pledging on a nomination
-- with the wrong charity, and still could not name the right one.
--
-- ── 2. THE NEW RULE, AND ITS LEGAL READING (ratified by Ankit) ──────────────
-- The assignment is FROZEN while either half holds:
--
--   (a) A LIVE PLEDGE EXISTS -- chargeable or in flight. A consent that is still
--       standing names this charity by legal name and EIN, and money can still
--       move under it. Moving the assignment would mean money committed under
--       one sentence being directed by another. This is D9 undiluted.
--
--   (b) ANY PLEDGE WAS EVER CHARGED. One captured donation freezes the
--       assignment FOREVER, whatever happened to the pledge afterwards
--       (revoked, refunded, expired). Money that actually moved was directed by
--       a donor to a NAMED organization; the record of where it went is not
--       editable after the fact, and a refund does not un-name the charity that
--       received it. This half never lifts.
--
-- The assignment is WRITABLE when every pledge for the nomination is
-- pending / failed / canceled / expired AND none was ever charged. THE
-- REASONING, stated so nobody widens or narrows it by accident: a CANCELED
-- CONSENT NO LONGER NAMES THE CHARITY, AND NOTHING WAS TAKEN UNDER IT. There is
-- no donor whose direction is being overridden, because the direction was
-- withdrawn (by the backer, or by an admin-close that revoked it and emailed
-- them saying so) and nothing was collected. A frozen-forever rule in that state
-- protects nobody and blocks the only correction path there is.
--
-- The earmark reasoning that made counsel's conditions work (Fred/Adam
-- 2026-08-05) is unchanged and is exactly what draws the line here: the
-- charitable portion is directed by the DONOR to a NAMED organization, with
-- dLogos as agent rather than chooser. dLogos may not re-point a live or
-- honoured direction. A direction that was withdrawn before any money moved is
-- not a direction at all.
--
-- WHY THE RECOVERY IS STILL NOT A SILENT EDIT: reaching the writable state
-- requires admin-close, which revokes every open pledge with a REASON and
-- MANDATORILY emails every pledger that reason. Nobody's charity is quietly
-- swapped -- every affected backer is told pledging closed, and re-pledging
-- afterwards is a fresh consent naming the new organization. The re-open route
-- (pages/api/v2/admin/pledges/nominations/[nominationKey]/reopen.ts) ends the
-- closure fact so pledging can resume; the revocations stay revoked.
--
-- ── 3. WHY AN OVERRIDE STILL EXISTS, and why it can never reach production ──
-- On testnet the pledges are ours, the cards are Stripe test cards, and nobody
-- consented to anything -- so a demo database accumulates rows that pin a
-- beneficiary an operator picked while testing, and (for the ever-charged half,
-- which no revocation lifts) the only way back would be a hand-written DELETE
-- against a table whose whole purpose is refusing hand-written DELETEs. The
-- override exists for exactly that: a database where no fan's consent is at
-- stake. It is an ADDITIONAL bypass on top of the new predicate, not a
-- replacement for it.
--
-- In production there is no override and no flag, only the P4 path: admin-close,
-- which revokes every open pledge and mandatorily emails every pledger with a
-- reason -- and which, under the rule above, now actually leads somewhere.
--
-- FAIL-SAFE, in the seeding-guardrails direction (constants/appConfigGuardrails.ts):
-- production is the assumed answer. A MISSING `environment` row, an
-- `environment` of 'production', a MISSING override row, a value that is not
-- exactly 'true', or ANY error reading app_configs all leave the freeze
-- ENFORCED. The bypass is opt-in, twice, and an anomaly can only ever produce
-- the strict behaviour.
--
-- NOT SEEDED. This migration writes no app_configs row, so the override is
-- absent -- and therefore off -- in every environment until an admin turns it on
-- through /admin -> Pledges -> Settings, which itself refuses to write the row
-- when environment='production'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The override resolver, as its own function.
--
-- Separate from the trigger so the two conditions can be read (and tested) as
-- one predicate, and so the mirror of it in the app
-- (constants/appConfigGuardrails.ts::resolveBeneficiaryFreezeOverride) has a
-- single SQL counterpart to agree with rather than an expression buried in a
-- trigger body.
--
-- The comparison is EXACT ('true', not trimmed, not lower-cased), matching
-- services/appConfig/pledgeGating.ts's rule for the money-path switches: a value
-- the toggle did not write is a value nobody chose, and guessing at 'TRUE' or
-- '1' would mean guessing at intent about a consent record.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pledge_beneficiary_freeze_override_active()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_environment TEXT;
  v_override TEXT;
BEGIN
  SELECT ac.value INTO v_environment
  FROM public.app_configs ac
  WHERE ac.key = 'environment';

  -- (a) The environment row must be PRESENT and must not be production.
  -- Absent is treated as production on purpose: a database that has not said
  -- what it is does not get to be treated as a toy.
  IF v_environment IS NULL OR v_environment = 'production' THEN
    RETURN false;
  END IF;

  SELECT ac.value INTO v_override
  FROM public.app_configs ac
  WHERE ac.key = 'pledge_beneficiary_freeze_override';

  -- (b) The override row must be present and exactly 'true'.
  RETURN v_override = 'true';
EXCEPTION
  -- A read error (permissions, a missing table on a half-migrated database)
  -- resolves to "no override", i.e. the freeze stands. The failure mode of
  -- guessing wrong here is an admin having to use admin-close; the failure mode
  -- of the opposite default is a re-pointed earmark on a live pledge.
  WHEN OTHERS THEN
    RETURN false;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pledge_beneficiary_freeze_override_active()
  FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.pledge_beneficiary_freeze_override_active() IS
  'True only when BOTH app_configs.environment is present and not ''production'' '
  'AND app_configs.pledge_beneficiary_freeze_override = ''true''. Missing rows, a '
  'production environment, any other value, or a read error all return false, so '
  'the D9 beneficiary freeze stays enforced. Production can never bypass the '
  'freeze: a live or already-honoured earmark is not an admin''s to move, and the '
  'path there is P4''s admin-close (which now leads somewhere -- see '
  'pledge_freezes_beneficiary) with its mandatory pledger email.';

-- ----------------------------------------------------------------------------
-- 2. THE PREDICATE. One definition of "does this pledge freeze the charity its
--    nomination names", and everything else calls it.
--
-- THIS FUNCTION IS THE SINGLE SOURCE. The trigger below calls it; so does
-- nomination_beneficiary_freeze_counts (section 3), which is what the admin
-- beneficiaries route reads to decide what its UI SAYS. Before this, the route
-- carried its own PostgREST spelling of the rule -- two copies of one predicate,
-- which is how a pane and a database end up disagreeing about the same lock.
-- The one remaining TypeScript copy is close.ts's revoke-out-of set, and
-- lib/pledging/__tests__/beneficiaryFreezeAgreement.test.ts parses THIS BODY and
-- fails if the two drift.
--
-- (a) LIVE. `confirmed` paired with a conditional leg that can still be charged
--     or is being charged. The membership is the same set admin-close revokes
--     OUT of (close.ts's OPEN_CONDITIONAL_STATUSES), and that is not a
--     coincidence -- "a pledge close has to deal with" and "a pledge that pins
--     the charity" are the same question asked twice.
--
--       active               card saved, waiting on the episode
--       scheduled_for_charge episode confirmed, charge queued
--       charging             the mutex: claimed, Stripe has not answered
--       failed               a DECLINED charge, which is CURABLE (P4-R2)
--
--     `failed` IS INCLUDED AND IT IS THE ONE ARGUABLE MEMBER. The backer has not
--     withdrawn anything -- only the card declined -- and they have a grace
--     window in which the same consent, naming this charity, can still be
--     charged. pledge_counts_publicly counts it and pledgeStandsNow stands it
--     for exactly that reason. An admin who wants it out of the way closes
--     pledging, which revokes it like any other open pledge.
--
--     NOT live: (pending,'none') is a draft nobody affirmed; (failed,'failed')
--     never got a card; ('confirmed','canceled'|'expired'), ('canceled',...) and
--     ('expired',...) are retired consents that name nothing any more.
--
-- (b) EVER CHARGED, read two ways because either alone has a hole:
--
--     THE PAIR. conditional_status 'charged' or 'refunded', or status
--     'refunded'. Every refunded shape in the pair CHECK (20260812100406) exists
--     BECAUSE money moved and came back, so all of them are ever-charged.
--
--     THE MONEY'S OWN RECORD. A succeeded row in podcast_pledge_transactions.
--     This is the half that catches the case the pair cannot: a send-now charge
--     that captured against a pledge whose conditional leg was later canceled or
--     expired, leaving a pair that looks retired on a nomination where a real
--     donation was made to a named charity. Any succeeded transaction counts,
--     including a refund, since a refund can only exist behind a capture.
--
-- STABLE, not IMMUTABLE: it reads podcast_pledge_transactions. SET search_path
-- because it is called from a trigger body and from a SECURITY-adjacent RPC.
-- COALESCE makes it total, so a NULL column answers false rather than NULL and
-- no caller has to remember to.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pledge_freezes_beneficiary(
  p_pledge_id UUID,
  p_status TEXT,
  p_conditional_status TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    -- (a) live: chargeable or in flight
    (
      p_status = 'confirmed'
      AND p_conditional_status IN (
        'active',
        'scheduled_for_charge',
        'charging',
        'failed'
      )
    )
    -- (b) ever charged, from the pledge's own pair
    OR p_conditional_status IN ('charged', 'refunded')
    OR p_status = 'refunded'
    -- (b) ever charged, from the money's own record
    OR EXISTS (
      SELECT 1
      FROM public.podcast_pledge_transactions t
      WHERE t.pledge_id = p_pledge_id
        AND t.status = 'succeeded'
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.pledge_freezes_beneficiary(UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pledge_freezes_beneficiary(UUID, TEXT, TEXT) TO service_role;

COMMENT ON FUNCTION public.pledge_freezes_beneficiary(UUID, TEXT, TEXT) IS
  'THE ONLY definition of whether one pledge pins its nomination''s beneficiary '
  '(D9). True while the pledge is LIVE -- confirmed and chargeable or in flight '
  '(active, scheduled_for_charge, charging, failed) -- and true forever once it '
  'was EVER CHARGED, read both from the pair (conditional_status charged or '
  'refunded, or status refunded) and from a succeeded podcast_pledge_transactions '
  'row, which is the half that catches a captured send-now charge on a pledge '
  'whose conditional leg was later canceled. FALSE for pending drafts, failed '
  'never-carded pledges, and canceled or expired consents that were never '
  'charged: a withdrawn consent names no charity and nothing was taken under it, '
  'which is what makes P4''s admin-close a real recovery path rather than a dead '
  'end. Called by tg_nomination_beneficiaries_freeze and by '
  'nomination_beneficiary_freeze_counts; do not re-implement it as a status '
  'filter in a query.';

-- ----------------------------------------------------------------------------
-- 3. The same predicate, aggregated, for the admin route.
--
-- The beneficiaries route has to answer "is this assignment frozen, and by how
-- many pledges" for a whole list at once. It used to do that with its own
-- PostgREST filter plus a 1000-row scan cap, which was both a second copy of the
-- rule and unable to see the transaction half at all. One RPC replaces both.
--
-- The key it returns is the TRIGGER'S OWN nomination key,
-- COALESCE(nominee_profile_id::text,'general'), so a pledge with no nominee
-- groups onto the SHOW-LEVEL assignment exactly as the freeze does. Keying those
-- apart would report a frozen show default as editable.
--
-- Output columns are named apart from the table's own (out_*) so nothing inside
-- the body can resolve to an output parameter instead of a column.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.nomination_beneficiary_freeze_counts(
  p_podcast_ids UUID[]
)
RETURNS TABLE (
  out_podcast_id UUID,
  out_nominee_key TEXT,
  out_freezing_pledge_count BIGINT
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    pp.podcast_id,
    COALESCE(pp.nominee_profile_id::text, 'general'),
    COUNT(*)
  FROM public.podcast_pledges pp
  WHERE pp.podcast_id = ANY(p_podcast_ids)
    AND public.pledge_freezes_beneficiary(pp.id, pp.status, pp.conditional_status)
  GROUP BY pp.podcast_id, COALESCE(pp.nominee_profile_id::text, 'general');
$$;

REVOKE ALL ON FUNCTION public.nomination_beneficiary_freeze_counts(UUID[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nomination_beneficiary_freeze_counts(UUID[]) TO service_role;

COMMENT ON FUNCTION public.nomination_beneficiary_freeze_counts(UUID[]) IS
  'Per-nomination count of pledges that FREEZE the beneficiary, for the admin '
  'beneficiaries route''s freeze_active / committed_pledge_count fields. Keyed on '
  'the freeze trigger''s own COALESCE(nominee_profile_id::text,''general''), and '
  'defined entirely by pledge_freezes_beneficiary so the pane and the trigger '
  'cannot disagree. A nomination absent from the result has no freezing pledge; '
  'the route still applies pledge_beneficiary_freeze_override_active on top, '
  'because the override lifts the trigger without changing the counts.';

-- ----------------------------------------------------------------------------
-- 4. The freeze itself, recreated.
--
-- 20260812100202's body with TWO changes: the committed-pledge lookup is now
-- pledge_freezes_beneficiary (section 2), and the override check (section 1)
-- sits after it. The check sits AFTER rather than before so the enforced path is
-- unchanged in shape and the bypass reads as what it is: "there IS a freezing
-- pledge, and this database is one where that does not have to mean a real one".
--
-- The trigger itself is not re-created (BEFORE UPDATE OR DELETE, same name, same
-- alphabetical firing order ahead of require_verified_org), so nothing about
-- when it runs changes.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_nomination_beneficiaries_freeze()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_has_freezing_pledge BOOLEAN;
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
      AND public.pledge_freezes_beneficiary(pp.id, pp.status, pp.conditional_status)
  ) INTO v_has_freezing_pledge;

  IF v_has_freezing_pledge
     AND NOT public.pledge_beneficiary_freeze_override_active() THEN
    RAISE EXCEPTION
      'nomination_beneficiaries: the beneficiary for podcast % / nominee % is frozen because a pledge naming it is still live or was charged',
      OLD.podcast_id, COALESCE(OLD.nominee_profile_id::text, 'general')
      USING ERRCODE = 'PLD02';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_nomination_beneficiaries_freeze()
  FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.nomination_beneficiaries IS
  'The charity a nomination''s earmarked portion is directed to. One row per '
  '(podcast_id, nominee key), where a NULL nominee_profile_id is the '
  'podcast-level default the resolver falls back to. Set by a dLogos admin '
  'today and by the podcaster later (set_by_role), per D4 -- the server resolver '
  'overrides anything a client sends. Frozen by '
  'tg_nomination_beneficiaries_freeze (SQLSTATE PLD02) while any pledge for the '
  'nomination is LIVE, and forever once any pledge was EVER CHARGED; see '
  'pledge_freezes_beneficiary for the exact membership. It is WRITABLE again '
  'once every pledge is pending, failed, canceled or expired and none was ever '
  'charged -- a canceled consent no longer names the charity and nothing was '
  'taken under it -- which is what makes P4''s admin-close (revoke every pledge, '
  'email every backer the reason) a real recovery path: close, re-assign, '
  're-open. In NON-PRODUCTION databases only, the freeze can additionally be '
  'bypassed by setting app_configs.pledge_beneficiary_freeze_override = ''true'' '
  '(see pledge_beneficiary_freeze_override_active) -- production ignores the row '
  'entirely. A refusal naming an org that is not active and 501(c)(3)-verified '
  'is SQLSTATE PLD01, a different refusal.';
