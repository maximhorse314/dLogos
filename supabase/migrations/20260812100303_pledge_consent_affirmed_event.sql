-- ============================================================================
-- Pledging P3 (R4): the affirmation becomes visible in the pledge timeline.
--
-- recordPledgeConsent writes a consent row and moves the pointer, and writes NO
-- EVENT. So the single most consequential thing a backer does -- agreeing, in
-- writing, to terms that authorize a future charge -- does not appear at all in
-- the timeline the dashboard and the admin surface render. A support agent
-- reading a pledge's history today sees it created and then, with no explanation
-- in between, chargeable.
--
-- One value is added. Nothing else changes about this table.
--
-- WHY NO communication_enqueued / communication_failed TYPES, which is the
-- obvious next thought and is deliberately refused: podcast_pledge_communications
-- IS the record of what was said and whether it left. Mirroring each send into
-- an append-only events table with different mutability rules would double-write
-- one fact into two places that can then disagree, and the disagreement would be
-- undetectable (nothing reconciles them). If a unified timeline is ever wanted,
-- it UNIONs the communications table into the timeline query -- the shape
-- get_pledge_timeline already uses for reminder rows -- rather than duplicating
-- rows into this one.
--
-- Drop-and-recreate is the only way to widen a CHECK, and it is the pattern
-- 20260812100103:33-54 established for this exact constraint.
-- ============================================================================

ALTER TABLE public.podcast_pledge_events
  DROP CONSTRAINT IF EXISTS podcast_pledge_events_event_type_check;

-- The 15 values 20260812100103 shipped, verbatim and in the same order, plus
-- consent_affirmed. Re-validated rather than NOT VALID for the same reason that
-- migration gives: every writer in the repo passes a value from the TypeScript
-- union, so existing rows cannot violate it, and if this ALTER ever fails on an
-- environment then that failure IS the finding.
ALTER TABLE public.podcast_pledge_events
  ADD CONSTRAINT podcast_pledge_events_event_type_check
  CHECK (event_type IN (
    'pledge_created',
    'send_now_charge_succeeded',
    'later_portion_activated',
    'release_verified',
    'later_charge_attempted',
    'later_charge_succeeded',
    'later_charge_failed',
    'later_charge_canceled',
    'later_charge_expired',
    'send_now_disbursed',
    'send_later_disbursed',
    'refund_issued',
    'org_suggestion_submitted',
    'reminder_day_60_sent',
    'reminder_day_170_sent',
    -- P3/R4. Written by recordPledgeConsent at the moment of affirmation, so
    -- the timeline can show WHEN the backer agreed and to which consent row.
    -- The payload carries the consent id; the consent text itself stays in
    -- podcast_pledge_consents, which is the immutable home for it.
    'consent_affirmed'
  ));

-- The table comment already states that this union must stay in step with
-- PledgeEvent["event_type"] in interfaces/pledge.ts. Restated here only so the
-- pairing survives someone reading this migration alone: TypeScript is updated
-- in the same phase, and a test asserts the two lists agree, because a union
-- that lives only in TypeScript is exactly how event_type went unconstrained
-- for months (S13).
