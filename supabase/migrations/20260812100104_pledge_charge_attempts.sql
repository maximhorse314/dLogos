-- ============================================================================
-- Pledging P0: idempotency for anything that talks to Stripe, and one draft
-- per (backer, nomination).
--
-- Two halves of the same problem -- the same user action arriving twice must
-- not become two Stripe objects or two pledge rows.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. podcast_pledge_charge_attempts -- the reservation a Stripe call is made
--    under.
--
-- The flow is: reserve an attempt_key, THEN call Stripe. Because attempt_key is
-- UNIQUE, a duplicate request loses the insert (23505) and can look up what the
-- first one did instead of creating a second SetupIntent or, worse, a second
-- charge. That is why the row is written BEFORE the Stripe call and why
-- `reserved` is the default status: a row with status='reserved' and a NULL
-- stripe_intent_id is the honest record of "we were about to call Stripe and do
-- not yet know what happened", which is exactly the state a retry needs to
-- distinguish from "nothing started".
--
-- purpose separates the two money-adjacent calls: 'setup' saves a card,
-- 'conditional_charge' moves money on an already-saved one. They have different
-- blast radii and must never share a key space by accident.
--
-- Service-role only, RLS on, matching nomination_boosts' posture: this table is
-- pure backend plumbing and no browser has any business reading it.
--
-- No updated_at touch trigger, deliberately: podcast_pledges and
-- podcast_pledge_transactions both leave updated_at to the writer, and this
-- table sits alongside them. Writers must set updated_at when they transition
-- an attempt out of 'reserved'.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.podcast_pledge_charge_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pledge_id UUID NOT NULL REFERENCES public.podcast_pledges(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL
      CHECK (purpose IN ('setup', 'conditional_charge')),
    attempt_key TEXT NOT NULL,
    stripe_intent_id TEXT,
    status TEXT NOT NULL DEFAULT 'reserved'
      CHECK (status IN ('reserved', 'succeeded', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT podcast_pledge_charge_attempts_attempt_key_key UNIQUE (attempt_key)
);

CREATE INDEX IF NOT EXISTS idx_podcast_pledge_charge_attempts_pledge_id
  ON public.podcast_pledge_charge_attempts (pledge_id);

REVOKE ALL ON TABLE public.podcast_pledge_charge_attempts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.podcast_pledge_charge_attempts TO service_role;

ALTER TABLE public.podcast_pledge_charge_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS podcast_pledge_charge_attempts_service_role_all
  ON public.podcast_pledge_charge_attempts;
CREATE POLICY podcast_pledge_charge_attempts_service_role_all
ON public.podcast_pledge_charge_attempts
FOR ALL
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

COMMENT ON TABLE public.podcast_pledge_charge_attempts IS
  'Idempotency reservations for Stripe calls made on behalf of a pledge. A row '
  'is inserted BEFORE the Stripe call; attempt_key is UNIQUE, so a duplicate '
  'request loses the insert and must read the winner rather than issue a second '
  'SetupIntent or a second charge. status=''reserved'' with a NULL '
  'stripe_intent_id means "call in flight, outcome unknown". Do not treat it '
  'as "nothing happened".';

COMMENT ON COLUMN public.podcast_pledge_charge_attempts.attempt_key IS
  'Caller-supplied idempotency key, unique across the whole table. Must be '
  'stable for a retry of the same user action and different for a genuinely new '
  'one.';

-- ----------------------------------------------------------------------------
-- 2. One pending draft per (backer, podcast, nominee).
--
-- Without this, every re-open of the pledge flow can leave another 'pending'
-- row behind, and the dashboard then shows a backer several drafts for one
-- nomination.
--
-- COALESCE(nominee_profile_id::text, 'general') keeps the index key identical to
-- the application's buildNominationKey -- `${podcast_id}::${nominee_profile_id ??
-- 'general'}` -- so a podcast-level pledge (no nominee) collapses onto one slot
-- instead of every NULL being distinct.
--
-- backer_id is nullable, and NULLs are distinct in a unique index, so anonymous
-- drafts are deliberately not deduped: there is no identity to dedupe them by.
--
-- The guard below turns a pre-existing duplicate into a sentence instead of a
-- bare unique_violation on CREATE INDEX. It only counts rows with a backer_id,
-- for the reason above.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_duplicate_groups INT;
BEGIN
  SELECT COUNT(*) INTO v_duplicate_groups
  FROM (
    SELECT 1
    FROM public.podcast_pledges
    WHERE status = 'pending'
      AND backer_id IS NOT NULL
    GROUP BY backer_id, podcast_id, COALESCE(nominee_profile_id::text, 'general')
    HAVING COUNT(*) > 1
  ) AS duplicates;

  IF v_duplicate_groups > 0 THEN
    RAISE EXCEPTION
      'podcast_pledges already holds % (backer, podcast, nominee) group(s) with more than one pending draft; retire the extras before podcast_pledges_pending_draft_key can be created',
      v_duplicate_groups;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS podcast_pledges_pending_draft_key
  ON public.podcast_pledges (
    backer_id,
    podcast_id,
    (COALESCE(nominee_profile_id::text, 'general'))
  )
  WHERE status = 'pending';
