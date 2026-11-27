-- ============================================================================
-- Pledging P2: the earmark becomes a stored, checked column, and a pledge
-- amount acquires bounds.
--
--   D3  The charitable portion is total_amount_cents - fee_cents. It is the
--       figure counsel's conditions attach to (the EARMARKED portion the backer
--       directs to a named charity), and it appears in the consent sentence, on
--       receipts, and in the remittance ledger. A figure that important must not
--       be re-derived independently by each caller: derive it once, store it,
--       and let the database refuse a row where the three numbers disagree.
--   O1  Bounds: $1 to $250,000 (100 to 25,000,000 cents), provisional. The
--       floor is $1 rather than $10 with a matching decision on the client: the
--       fee is displayed as the computed dollar figure, never as a flat "5%",
--       because below $10 the 50c floor makes the effective rate higher than 5%
--       and a "5%" label there would be a false statement about the fee.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. earmark_cents.
--
-- Nullable, and it stays nullable after the backfill below fills every existing
-- row. Two reasons, neither of them "legacy rows keep a NULL": the column can
-- carry no sensible DEFAULT (its value is a function of two other columns on the
-- same row), and a future import of rows whose fee is not reconcilable must be
-- able to say "no earmark computed" rather than invent one. Every new write sets
-- it (Track B), and P4's charge claim can require it non-null.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  ADD COLUMN IF NOT EXISTS earmark_cents INTEGER;

-- ----------------------------------------------------------------------------
-- 2. The backfill, and the assertion that makes it safe.
--
-- total_amount_cents - fee_cents is only a sane earmark if no row's fee exceeds
-- its total. fee_cents is NOT NULL DEFAULT 0 (20260407000002) and its backfill
-- there wrote GREATEST(50, ROUND(amount * 0.05)), so a row whose amount was
-- under 50 cents would have come out with a fee larger than its total. That is
-- exactly the row that would make this UPDATE write a NEGATIVE earmark, and a
-- negative earmark is a money figure nobody can act on.
--
-- So the DO block refuses the migration rather than writing one. A failure here
-- IS the finding: it names how many rows need reconciling before the earmark
-- model can be applied to them, instead of quietly encoding nonsense.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_bad_rows INT;
BEGIN
  SELECT COUNT(*) INTO v_bad_rows
  FROM public.podcast_pledges
  WHERE earmark_cents IS NULL
    AND fee_cents > total_amount_cents;

  IF v_bad_rows > 0 THEN
    RAISE EXCEPTION
      'podcast_pledges holds % row(s) whose fee_cents exceeds total_amount_cents; the earmark backfill would write a negative earmark. Reconcile those rows before this migration can apply.',
      v_bad_rows;
  END IF;
END $$;

UPDATE public.podcast_pledges
SET earmark_cents = total_amount_cents - fee_cents
WHERE earmark_cents IS NULL;

-- ----------------------------------------------------------------------------
-- 3. The CHECK.
--
-- Added VALIDATED, not NOT VALID: the backfill above just wrote exactly this
-- arithmetic into every row, so nothing can violate it. If this ALTER ever fails
-- on an environment, that failure is news -- a row exists whose three money
-- columns disagree after a backfill that made them agree.
--
-- The >= 0 clause is a small addition to the contract's shape. A row could
-- otherwise satisfy earmark + fee = total with a negative earmark (a negative
-- fee), and while nothing in the code produces one, the whole point of storing
-- the earmark is that it is the figure a remittance is built from.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_earmark_cents_check;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_earmark_cents_check
  CHECK (
    earmark_cents IS NULL
    OR (earmark_cents >= 0 AND earmark_cents + fee_cents = total_amount_cents)
  );

COMMENT ON COLUMN public.podcast_pledges.earmark_cents IS
  'The charitable portion: total_amount_cents - fee_cents (D3). Stored rather '
  'than derived per caller, and CHECK-enforced against the other two columns, '
  'because this is the figure the consent sentence names and the remittance '
  'ledger pays out. NULL is tolerated (the column can have no sensible default) '
  'but no row should carry it: 20260812100203 backfilled every existing row and '
  'every write since sets it.';

-- ----------------------------------------------------------------------------
-- 4. Bounds on the amount (O1, provisional).
--
-- 100 to 25,000,000 cents. The upper bound is a business limit, not a Stripe
-- one: decline risk and unrecognized-dispute risk both scale with amount times
-- elapsed time, and a conditional pledge can sit for the whole expiry window
-- before it is charged. Above it, the path is a conversation, not a form.
--
-- Added NOT VALID. Legacy rows may sit below the floor (the pre-split
-- generation had no minimum at all), and an unaudited environment must not
-- block the deploy over a row nobody is going to charge. New writes ARE
-- enforced from this moment. Once the sub-floor rows in an environment are
-- reconciled, VALIDATE CONSTRAINT should succeed and is worth doing -- an
-- unvalidated constraint is a statement about the future only.
--
-- The client and the zod schema carry the same numbers (Track B). Three places
-- is two too many, and the DB is the one that cannot be bypassed, which is why
-- it is here as well as there rather than only there.
-- ----------------------------------------------------------------------------
ALTER TABLE public.podcast_pledges
  DROP CONSTRAINT IF EXISTS podcast_pledges_total_amount_bounds_check;

ALTER TABLE public.podcast_pledges
  ADD CONSTRAINT podcast_pledges_total_amount_bounds_check
  CHECK (total_amount_cents BETWEEN 100 AND 25000000) NOT VALID;
