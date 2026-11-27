-- podcast_pledge_events.event_type gains consent_affirmed (20260812100303, R4).
--
-- Widening a CHECK means dropping and recreating it, and the risk in that is
-- not the new value: it is silently losing an old one, or shipping the
-- replacement NOT VALID so it never actually applies to anything. Both would
-- pass a test that only checked the new value.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(4);

-- ─── 1. The new value ────────────────────────────────────────────────────────
-- The affirmation is the most consequential thing a backer does, and until now
-- it wrote no event at all: a support agent reading a pledge's history saw it
-- created and then, with nothing in between, chargeable.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_events (pledge_id, event_type, description, payload)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001',
             'consent_affirmed',
             'Backer affirmed the pledge terms.',
             '{"consent_id":"00000000-0000-4000-8000-0000000004c9"}'::jsonb) $$,
  'consent_affirmed is accepted, so an affirmation can appear in the timeline'
);

-- ─── 2. An old value survived the recreate ───────────────────────────────────
-- The failure this catches is a drop-and-recreate that retyped the list and lost
-- a member. Nothing would notice until a live writer hit 23514 in production.
SELECT lives_ok(
  $$ INSERT INTO public.podcast_pledge_events (pledge_id, event_type)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'pledge_created') $$,
  'the pre-existing vocabulary is intact: pledge_created is still accepted'
);

-- ─── 3. The union is still closed ────────────────────────────────────────────
-- Including against the two types deliberately NOT added. The communications
-- table is the record of what was said and whether it left; mirroring each send
-- into an append-only events table with different mutability rules would
-- double-write one fact into two places that can then disagree.
SELECT throws_ok(
  $$ INSERT INTO public.podcast_pledge_events (pledge_id, event_type)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-600000000001', 'communication_enqueued') $$,
  '23514', NULL,
  'communication_enqueued is refused: the communications table already holds that fact'
);

-- ─── 4. And it is enforced on rows that already exist ────────────────────────
-- A NOT VALID constraint applies to new writes only. That is the right choice
-- when a survey cannot be done, and the wrong one here: every writer passes a
-- value from the TypeScript union, so if this ALTER can only be applied NOT
-- VALID then a row exists that no code path explains, and that is the finding.
SELECT is(
  (SELECT convalidated
   FROM pg_constraint
   WHERE conname = 'podcast_pledge_events_event_type_check'
     AND conrelid = 'public.podcast_pledge_events'::regclass),
  true,
  'the recreated event_type CHECK is VALIDATED, not NOT VALID'
);

SELECT * FROM finish();
ROLLBACK;
