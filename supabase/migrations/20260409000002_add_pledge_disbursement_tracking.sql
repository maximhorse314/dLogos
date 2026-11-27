-- ============================================================================
-- Phase 3: pledge disbursement tracking.
--
-- After a pledge's send_now is captured (at confirmation time) and its
-- send_later is captured (after release verification + admin charge), the
-- money sits in dLogos's Stripe balance waiting to be disbursed to the
-- beneficiary via ACH / check.
--
-- This migration adds per-portion timestamps + reference columns so admins
-- can record *"I sent $X to NAMI on Apr 10, ACH ref 1234567"* against a batch
-- of pledges. Two indexed partial views support the disbursement queue UI:
--
--  - Send-now pending: confirmed pledges where send_now was captured but
--    never marked disbursed. Not tied to any episode — a pledge's send-now
--    portion becomes disbursable the moment the pledge confirms.
--
--  - Send-later pending: pledges where conditional_status=charged (i.e. the
--    admin ran charge-later after release verification) but the later portion
--    hasn't been marked disbursed. Tied to (podcast, guest) = the episode.
--
-- Disbursements are admin-triggered (batched per-org for send-now, per
-- (nomination, org) for send-later). No auto-ACH — dLogos ops does the
-- physical bank push outside the app, then marks the batch here to record
-- which pledges the reference covers.
-- ============================================================================

ALTER TABLE public.podcast_pledges
  ADD COLUMN IF NOT EXISTS send_now_disbursed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS send_now_disbursement_reference TEXT,
  ADD COLUMN IF NOT EXISTS send_later_disbursed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS send_later_disbursement_reference TEXT;

-- Partial index powering the "send-now pending" admin queue. Rows drop out
-- of the index the moment send_now_disbursed_at is set.
CREATE INDEX IF NOT EXISTS idx_podcast_pledges_send_now_pending
  ON public.podcast_pledges(recipient_organization_id)
  WHERE status = 'confirmed'
    AND send_now_amount_cents > 0
    AND send_now_disbursed_at IS NULL;

-- Partial index powering the "send-later pending" admin queue. Only pledges
-- that have already gone through release verification + charge-later show up.
CREATE INDEX IF NOT EXISTS idx_podcast_pledges_send_later_pending
  ON public.podcast_pledges(recipient_organization_id, podcast_id, x_handle)
  WHERE conditional_status = 'charged'
    AND send_later_amount_cents > 0
    AND send_later_disbursed_at IS NULL;
