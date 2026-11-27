-- ============================================================================
-- Pledging P4: the five facts the lifecycle needs and the row cannot express.
--
-- Each of these exists because a guard, a cap or a refusal has nowhere to read
-- its answer from today. None of them is a convenience column.
--
--   revocation_requested_at     the backer asked to stop while a charge was in
--                               flight (claim guard, and the only case where a
--                               revocation cannot simply take the row)
--   renewal_count               the half of D6's renewal rule the database can
--                               hold
--   beneficiary_assignment_id   the assignment a pledge was written against,
--                               reachable only through jsonb until now (M-d)
--   reaffirmation_required_at   R3: a card-brand change voided the mandate
--   reaffirmation_reason        which of the reasons it was
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The columns.
--
-- All nullable or defaulted, so this is a metadata-only change on a table that
-- holds financial records.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  ADD COLUMN IF NOT EXISTS revocation_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS renewal_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS beneficiary_assignment_id UUID,
  ADD COLUMN IF NOT EXISTS reaffirmation_required_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reaffirmation_reason TEXT;

-- ----------------------------------------------------------------------------
-- 2. The one-renewal cap, as far as a CHECK can reach.
--
-- D6 and R4 give renewal two limits, and only one of them is expressible here:
--
--   ONE RENEWAL          -- a count on this row, so the database holds it.
--   180 DAYS TOTAL       -- arithmetic against the EARLIEST
--                           podcast_pledge_consents.confirmed_at for the pledge,
--                           which a CHECK cannot reach. That half lives in the
--                           renewal RPC (Track C), which is the honest split
--                           rather than a weaker rule pretending to be the whole
--                           one.
--
-- The literal 1 duplicates PLEDGE_RENEWAL_LIMIT (lib/pledging/copy.ts::PLEDGE_RENEWAL_LIMIT),
-- exactly as podcast_pledges_total_amount_bounds_check duplicates
-- PLEDGE_MIN/MAX_AMOUNT_CENTS. THE TWO MUST AGREE. The DB is the copy that
-- cannot be bypassed, which is why it is here as well as there rather than only
-- there; if the product ever allows two renewals, this CHECK is the second edit
-- and forgetting it means the route quietly stops being enforced.
--
-- BETWEEN 0 AND 1 rather than <= 1, because a negative count is not a smaller
-- number of renewals, it is a corrupt row.
--
-- Added VALIDATED: the column arrives NOT NULL DEFAULT 0 in this same file, so
-- no existing row can violate it. A failure here would be news.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_renewal_count_check;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_renewal_count_check
  CHECK (renewal_count BETWEEN 0 AND 1);

-- ----------------------------------------------------------------------------
-- 3. R3's reason, enumerated at one value on purpose.
--
-- Today exactly one thing voids the cardholder agreement for a merchant-initiated
-- transaction in a way we can observe: a card BRAND change arriving on
-- payment_method.automatically_updated. The CHECK exists so that the second value
-- is a deliberate migration with a decision behind it rather than free text
-- drifting in from whichever handler needed a new string.
--
-- Nullable, and the two columns are deliberately NOT tied together by a CHECK
-- requiring both or neither. A reason with no timestamp is meaningless, but the
-- claim reads reaffirmation_required_at and only that, so a CHECK coupling them
-- would add a way for a write to fail without adding a property the claim relies
-- on.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_reaffirmation_reason_check;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_reaffirmation_reason_check
  CHECK (reaffirmation_reason IS NULL OR reaffirmation_reason IN ('card_brand_changed'));

-- ----------------------------------------------------------------------------
-- 4. beneficiary_assignment_id: the backfill, and the assertion that makes it
--    safe.
--
-- WHY THE COLUMN EXISTS AT ALL. The assignment a pledge was written against is
-- currently reachable only as consent_render_snapshot->>'beneficiary_assignment_id'
-- (docs/tech-debt.md, the M-d item), so nothing can foreign-key it, index it, or
-- join on it, and remittance work would have to dig through jsonb per row.
-- Claim guard 8 is the first thing that needs it as a COMPARABLE value: it
-- compares the pledge's live money and beneficiary columns against the consent
-- row's frozen snapshot, and a comparison where one side is jsonb text and the
-- other is nothing at all cannot be written.
--
-- WHICH SNAPSHOT THE BACKFILL READS, and it matters. Two tables carry a column
-- with this name and they mean different things:
--
--   podcast_pledges.consent_render_snapshot        the LIVE, mutable scratchpad.
--     Rewritten by every redraft, so it is the pledge's current terms.
--   podcast_pledge_consents.consent_render_snapshot the FROZEN artifact. Immutable
--     by trigger and REVOKE, so it is what the backer actually agreed to.
--
-- The new column is the MUTABLE side of guard 8's comparison, so it is backfilled
-- from the pledge's own scratchpad, falling back to the current consent row only
-- where the scratchpad has nothing. Backfilling it from the consent row would
-- make guard 8 tautologically true for every existing pledge, which is the
-- opposite of what the guard is for.
--
-- THE GUARD REFUSES THE MIGRATION rather than writing a NULL nobody notices,
-- following 20260812100203's earmark backfill. Two distinct failures are counted
-- separately because they need different fixes:
--
--   * an AFFIRMED pledge whose snapshots carry no assignment id at all. Its
--     consent named a charity by legal name and EIN but recorded no assignment,
--     so guard 8 could never pass for it and nobody would know why.
--   * an AFFIRMED pledge whose assignment id names a nomination_beneficiaries
--     row that does not exist. The FK in section 5 would abort on it with a
--     constraint name; a sentence with a count is more use.
--
-- AFFIRMED means current_consent_id IS NOT NULL. Drafts are deliberately outside
-- the guard: a draft has affirmed nothing, its scratchpad is provisional, and it
-- cannot be charged (guard 6 refuses a NULL pointer before guard 8 is reached).
--
-- THE ORDER IS BACKFILL-THEN-ASSERT rather than assert-then-backfill, and that is
-- a DRY choice with a consequence worth naming. Asserting first would mean
-- writing the resolution expression twice, in two statements that could drift
-- apart, and a guard that no longer describes the backfill it guards is worse
-- than no guard. Asserting afterwards keeps ONE copy, and it is safe because
-- supabase db push runs a migration file in a transaction: a RAISE below rolls
-- this UPDATE back with everything else in the file.
--
-- THE UUID SHAPE IS CHECKED BEFORE THE CAST, not after. A snapshot value that is
-- not a uuid would make `::uuid` raise 22P02 and abort the migration with
-- "invalid input syntax for type uuid" and no indication of which pledge or why.
-- Filtering on the shape first turns that row into a counted, named failure in
-- the assertion below instead.
-- ----------------------------------------------------------------------------
UPDATE public.podcast_pledges p
   SET beneficiary_assignment_id = resolved.assignment_id
  FROM (
    SELECT
      p2.id AS pledge_id,
      CASE
        WHEN snapshot.raw_id ~*
          '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN snapshot.raw_id::uuid
      END AS assignment_id
    FROM public.podcast_pledges p2
    LEFT JOIN public.podcast_pledge_consents k ON k.id = p2.current_consent_id
    CROSS JOIN LATERAL (
      SELECT COALESCE(
               NULLIF(p2.consent_render_snapshot->>'beneficiary_assignment_id', ''),
               NULLIF(k.consent_render_snapshot->>'beneficiary_assignment_id', '')
             ) AS raw_id
    ) AS snapshot
    WHERE p2.beneficiary_assignment_id IS NULL
  ) AS resolved
 WHERE p.id = resolved.pledge_id
   AND resolved.assignment_id IS NOT NULL
   -- Only ids that RESOLVE TO A REAL ROW are written, so the foreign key added
   -- in section 5 cannot abort on a row this statement created. A row whose id
   -- names nothing keeps its NULL and is reported by the assertion below.
   AND EXISTS (
     SELECT 1 FROM public.nomination_beneficiaries nb WHERE nb.id = resolved.assignment_id
   );

DO $$
DECLARE
  v_unresolved INT;
  v_had_a_value INT;
BEGIN
  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE COALESCE(
              NULLIF(p.consent_render_snapshot->>'beneficiary_assignment_id', ''),
              NULLIF(k.consent_render_snapshot->>'beneficiary_assignment_id', '')
            ) IS NOT NULL
    )
  INTO v_unresolved, v_had_a_value
  FROM public.podcast_pledges p
  LEFT JOIN public.podcast_pledge_consents k ON k.id = p.current_consent_id
  WHERE p.current_consent_id IS NOT NULL
    AND p.beneficiary_assignment_id IS NULL;

  -- The breakdown is what makes the sentence actionable: the two failures need
  -- different fixes. A pledge whose snapshot carried NO value affirmed a consent
  -- that named a charity without recording which assignment made that choice, so
  -- guard 8 could never pass for it. A pledge whose snapshot carried a value that
  -- did not resolve either names a nomination_beneficiaries row that has since
  -- gone, or holds something that is not a uuid at all.
  IF v_unresolved > 0 THEN
    RAISE EXCEPTION
      'podcast_pledges holds % affirmed pledge(s) with no usable beneficiary_assignment_id after the backfill (% of them carried a value in their consent snapshot that did not resolve to a nomination_beneficiaries row, the rest carried none at all); reconcile them before this migration can apply',
      v_unresolved, v_had_a_value;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. The foreign key, RESTRICT.
--
-- Added after the backfill and as a named constraint of its own, rather than
-- inline with the column, for two reasons: a dangling id in an unaudited
-- environment reports through the DO block's sentence above instead of a bare
-- constraint name, and ADD CONSTRAINT has no IF NOT EXISTS, so the drop-then-add
-- pairing is what makes this file re-runnable.
--
-- ON DELETE RESTRICT, deliberately unlike podcast_pledges.recipient_organization_id
-- (ON DELETE SET NULL since 20260407000002, a pre-existing weakness on the same
-- table). An assignment that a pledge was written against cannot be deleted out
-- from under it: the pledge's consent names that assignment, and losing the row
-- would make the sentence the backer agreed to unreconstructable. It is also a
-- second lock beside nomination_beneficiaries' own PLD02 freeze, which only
-- refuses a delete when a COMMITTED pledge names the (podcast, nominee) key --
-- this refuses it whenever any pledge row points at the assignment itself.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_beneficiary_assignment_id_fkey;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_beneficiary_assignment_id_fkey
  FOREIGN KEY (beneficiary_assignment_id)
  REFERENCES public.nomination_beneficiaries (id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_podcast_pledges_beneficiary_assignment_id
  ON public.podcast_pledges (beneficiary_assignment_id)
  WHERE beneficiary_assignment_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 6. Comments. Each states WHY the column exists, not what shape it is.
-- ----------------------------------------------------------------------------
COMMENT ON COLUMN public.podcast_pledges.revocation_requested_at IS
  'The backer asked to stop. LOAD-BEARING IN EXACTLY ONE CASE, and decorative in '
  'the rest: revoke_pledge and claim_pledge_for_charge both take the row FOR '
  'UPDATE, so before a claim they simply serialize and the first writer wins with '
  'no flag needed. Its purpose is the window AFTER a successful claim, when the '
  'row is (confirmed, charging) and Stripe is in flight: a revocation cannot '
  'assert (canceled, canceled) then, because money may already have moved. So the '
  'RPC sets this and refuses the terminal transition, and the charge-outcome '
  'handler honours it (a decline goes straight to canceled, nothing moved; a '
  'success records an anomaly for a human, with the refund itself deferred to '
  'P7).';

COMMENT ON COLUMN public.podcast_pledges.renewal_count IS
  'How many times D6''s 90-day window has been renewed. CHECK-capped at 1, which '
  'is the half of R4''s rule a CHECK can hold; the 180-day total ceiling anchors '
  'on the EARLIEST podcast_pledge_consents.confirmed_at and is arithmetic the '
  'renewal RPC does, because a CHECK cannot reach another table. The literal 1 '
  'duplicates PLEDGE_RENEWAL_LIMIT in lib/pledging/copy.ts and the two must '
  'agree.';

COMMENT ON COLUMN public.podcast_pledges.beneficiary_assignment_id IS
  'The nomination_beneficiaries assignment this pledge was written against, '
  'promoted out of consent_render_snapshot''s jsonb (the M-d tech-debt item) so '
  'it can be compared, indexed and foreign-keyed. This is the MUTABLE side of '
  'claim guard 8: the claim compares it against the frozen '
  'consent_render_snapshot on the pledge''s current consent row, and a mismatch '
  'means the pledge''s beneficiary moved after the backer agreed to it. '
  'Backfilled from the pledge''s own scratchpad snapshot rather than from the '
  'consent row, because backfilling from the frozen side would make that '
  'comparison tautologically true for every existing pledge.';

COMMENT ON COLUMN public.podcast_pledges.reaffirmation_required_at IS
  'R3. Set when a card-brand change arrives on payment_method.automatically_updated, '
  'which voids the cardholder agreement for merchant-initiated transactions. The '
  'claim refuses with reaffirmation_required until the backer affirms again '
  'through the consent machinery (a new consent row at the SAME expires_at, which '
  'does not consume the renewal). THE COPY MUST NOT CLAIM THE CARD STOPPED '
  'WORKING: no pre-flight check exists (Stripe''s 50c minimum bars a probe charge '
  'and a SetupIntent exposes no off_session flag), so a claim that it failed '
  'would be unfounded.';

COMMENT ON COLUMN public.podcast_pledges.reaffirmation_reason IS
  'Which observable event voided the mandate. Enumerated at one value '
  '(card_brand_changed) so a second value is a deliberate migration rather than '
  'free text drifting in from a handler.';
