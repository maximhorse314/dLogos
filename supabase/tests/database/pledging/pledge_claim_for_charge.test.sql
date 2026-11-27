-- claim_pledge_for_charge (20260812100403).
--
-- This is the only function in the schema that authorizes moving money, so this
-- suite is about what it must REFUSE, one guard at a time, and about the ORDER it
-- reports them in.
--
-- WHY THE ORDER IS TESTED AT ALL, since order weakens no guard: every guard is
-- checked on every call, so a wrong order cannot let a charge through. What it
-- can do is make the function tell an operator the wrong thing. Told "not
-- eligible", an operator goes and makes the pledge eligible; told "the backer
-- asked us to stop", they do not. So the ladder is a contract and a row failing
-- three guards must always report the same one.
--
-- WHAT THIS SUITE CANNOT PROVE, stated plainly rather than implied by omission:
-- pgTAP runs inside one transaction on one connection, so SELECT ... FOR UPDATE
-- cannot be exercised here. Two concurrent sessions against the real database are
-- a preview-run obligation. What IS proved is everything the lock is wrapped
-- around, plus a structural assertion that the clause is still in the body and
-- still has no SKIP LOCKED, so an edit that turned a blocking refusal into a
-- silent zero-row answer fails a test instead of shipping.
--
-- THE SWITCH IS FLIPPED INSIDE THIS TRANSACTION and rolled back with it. R7 keeps
-- pledge_charging_enabled false everywhere; a test that could not turn it on
-- could only ever prove the first refusal.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(38);

-- ─── fixture: one pledge that SHOULD be chargeable, and everything it needs ───
INSERT INTO public.verified_organizations
  (id, name, website_url, display_description, ein, is_501c3_verified, is_active)
VALUES ('00000000-0000-4000-8000-0000000006a1', 'pgTAP Claim Org',
        'https://claim-org.test', 'An eligible recipient.', '44-4444444', true, true);

INSERT INTO public.nomination_beneficiaries
  (id, podcast_id, nominee_profile_id, organization_id,
   organization_name_snapshot, organization_ein_snapshot)
VALUES ('00000000-0000-4000-8000-0000000006b1',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        '00000000-0000-4000-8000-0000000006a1', 'pgTAP Claim Org', '44-4444444');

-- Naval rather than Elon or Sama: the fixture's two pledges already sit on those
-- nominees at (confirmed, expired), and a second pledge for the same nomination
-- would be legal but would make every count in this file ambiguous.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id,
   total_amount_cents, send_now_amount_cents, send_later_amount_cents,
   split_now_percent, split_later_percent, fee_cents, earmark_cents,
   currency, status, conditional_status, expires_at,
   stripe_customer_id, stripe_payment_method_id,
   beneficiary_assignment_id, recipient_organization_id,
   recipient_organization_name_snapshot, recipient_organization_ein_snapshot)
VALUES ('00000000-0000-4000-8000-0000000006c1',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000001',
        5000, 0, 5000, 0, 100, 250, 4750,
        'usd', 'confirmed', 'active', NOW() + INTERVAL '30 days',
        'cus_pgtap', 'pm_pgtap',
        '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1',
        'pgTAP Claim Org', '44-4444444');

-- The affirmed consent, whose snapshot is the frozen side of guard 8.
INSERT INTO public.podcast_pledge_consents
  (id, pledge_id, consent_text_version, consent_text, consent_text_hash,
   consent_render_snapshot)
VALUES ('00000000-0000-4000-8000-0000000006d1',
        '00000000-0000-4000-8000-0000000006c1', '2.0',
        'pgTAP consent for the claim assertions.', 'c1a1m',
        '{"total_amount_cents":5000,"earmark_cents":4750,"fee_cents":250,
          "send_later_amount_cents":5000,
          "beneficiary_assignment_id":"00000000-0000-4000-8000-0000000006b1",
          "recipient_organization_name":"pgTAP Claim Org",
          "beneficiary_ein":"44-4444444"}'::jsonb);

UPDATE public.podcast_pledges
   SET current_consent_id = '00000000-0000-4000-8000-0000000006d1'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- The episode-confirmation FACT. The claim requires this and never the
-- scheduled_for_charge marker.
INSERT INTO public.nomination_episode_confirmations
  (id, podcast_id, nominee_profile_id, episode_url, confirmed_by)
VALUES ('00000000-0000-4000-8000-0000000006e1',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        'https://example.test/episodes/naval',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000009');

-- ─── 1-4. Signature, grants, and the clause this suite cannot exercise ────────
SELECT is(
  (SELECT pg_get_function_identity_arguments(p.oid)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'claim_pledge_for_charge'),
  'p_pledge_id uuid, p_attempt_key text, p_consent_id uuid, p_consent_text_version text',
  'claim_pledge_for_charge takes the pledge, the attempt key and the consent the caller read'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.claim_pledge_for_charge(uuid,text,uuid,text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.claim_pledge_for_charge(uuid,text,uuid,text)', 'EXECUTE'),
  'no browser-facing role can authorize a charge'
);

SELECT ok(
  has_function_privilege('service_role', 'public.claim_pledge_for_charge(uuid,text,uuid,text)', 'EXECUTE'),
  'service_role may: the re-grant after REVOKE FROM PUBLIC is present'
);

-- A structural guard, not a behavioural one. Locking the row without letting a
-- contender step over it is what makes a second claimant BLOCK and then refuse
-- rather than silently see nothing, and "no such pledge" and "somebody else is
-- charging this" need different sentences.
--
-- Matched with case-insensitive regexes allowing any whitespace between the two
-- words, not LIKE against one exact spelling: `skip locked`, `Skip  Locked` and the
-- pair split across a line break are all the same clause to Postgres, so a guard
-- that recognises only one rendering of the thing it forbids reads green while the
-- clause is present.
SELECT ok(
  (SELECT p.prosrc ~* 'for\s+update' AND p.prosrc !~* 'skip\s+locked'
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'claim_pledge_for_charge'),
  'the claim still locks the row FOR UPDATE and still does not let a contender skip a held row'
);

-- ─── 5-6. The switch is the first per-pledge answer (R7's headline) ───────────
-- pledge_charging_enabled is seeded false by 20260812100101 and stays false
-- everywhere, so this is the refusal every real call returns today.
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k1',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'charging_disabled',
  'with charging off, an otherwise perfect pledge refuses charging_disabled and nothing else'
);

-- Not-found still outranks it: a caller passing a bad id learns that, rather than
-- being told about a platform switch that has nothing to do with their mistake.
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006ff', 'pgtap-k2',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'pledge_not_found',
  'a missing pledge is reported as missing, even with charging disabled'
);

-- Arm charging for the rest of the ladder. Rolled back with the transaction.
UPDATE public.app_configs SET value = 'true' WHERE key = 'pledge_charging_enabled';

-- ─── 7-9. Fail closed on the settings read, INVERTING P3's fail-open ─────────
-- drain_pledge_communications degrades to a default retry budget on an
-- unreadable settings row, and says so, because being wrong there costs an extra
-- email. Being wrong here costs somebody's money.
UPDATE public.app_configs SET value = '{"maxAttempts": ' WHERE key = 'pledge_charge_settings';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k3',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'charging_disabled',
  'unparseable charge settings fail CLOSED: no charge, reported as the switch being unusable'
);

DELETE FROM public.app_configs WHERE key = 'pledge_charge_settings';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k4',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'charging_disabled',
  'and a missing settings row fails closed too, rather than assuming a budget'
);

INSERT INTO public.app_configs (key, value) VALUES ('pledge_charge_settings', '{"maxAttempts": 3}');

-- Where the budget comes from, asserted structurally because the alternative is a
-- hardcoded number that silently disagrees with the row an operator edits.
SELECT ok(
  (SELECT p.prosrc LIKE '%pledge_charge_settings%' AND p.prosrc LIKE '%pledge_charging_enabled%'
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'claim_pledge_for_charge'),
  'the claim reads both the switch and the budget from app_configs rather than hardcoding either'
);

-- ─── 10-13. The consent guards ───────────────────────────────────────────────
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k5',
     '00000000-0000-4000-8000-0000000006e9', '2.0')),
  'consent_superseded',
  'a caller naming a consent that is not the operative one is refused, not trusted'
);

SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k6',
     '00000000-0000-4000-8000-0000000006d1', '1.0')),
  'consent_version_mismatch',
  'a consent written under different terms than the caller implements is refused'
);

-- S10's fix. consent_confirmed_at and current_consent_id have been written and
-- cleared since P0 and READ BY NO CHARGE PATH; this is the assertion that they
-- are now load-bearing.
UPDATE public.podcast_pledges SET current_consent_id = NULL
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k7',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'consent_missing',
  'a materially redrafted pledge, whose consent pointer was NULLed, cannot be charged'
);
UPDATE public.podcast_pledges SET current_consent_id = '00000000-0000-4000-8000-0000000006d1'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- GUARD 8, and the reason no charge-time snapshot column was needed: the consent
-- row is immutable, the pledge's columns are not, so the comparison IS the
-- assertion. Money moving after an affirmation is the case that matters.
UPDATE public.podcast_pledges
   SET total_amount_cents = 9000, fee_cents = 250, earmark_cents = 8750
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k8',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'consent_terms_mismatch',
  'an amount that moved after the backer agreed to it is refused'
);
UPDATE public.podcast_pledges
   SET total_amount_cents = 5000, fee_cents = 250, earmark_cents = 4750
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- ─── 14. The beneficiary half of guard 8, which is why the column exists ─────
UPDATE public.podcast_pledges SET beneficiary_assignment_id = NULL
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k9',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'consent_terms_mismatch',
  'a beneficiary assignment that no longer matches the consent snapshot is refused'
);
UPDATE public.podcast_pledges SET beneficiary_assignment_id = '00000000-0000-4000-8000-0000000006b1'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- THE EIN, NOT JUST THE DISPLAY NAME. Two organizations can share a name and a
-- remittance cannot: 20260812100204 added recipient_organization_ein_snapshot
-- because the EIN is what identifies the charity in the recipient-of-record chain.
-- A name that still matches while the EIN has moved is exactly the drift a
-- name-only comparison would wave through.
UPDATE public.podcast_pledges SET recipient_organization_ein_snapshot = '99-9999999'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k9b',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'consent_terms_mismatch',
  'an EIN that moved while the charity''s NAME stayed put is refused'
);
UPDATE public.podcast_pledges SET recipient_organization_ein_snapshot = '44-4444444'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- ─── 15-18. The backer's standing instructions outrank eligibility ────────────
UPDATE public.podcast_pledges
   SET reaffirmation_required_at = NOW(), reaffirmation_reason = 'card_brand_changed'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k10',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'reaffirmation_required',
  'R3: a card-brand change voids the mandate until the backer affirms again'
);

UPDATE public.podcast_pledges SET revocation_requested_at = NOW()
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k11',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'revocation_requested',
  'and a revocation request outranks even that: the backer asked us to stop'
);
UPDATE public.podcast_pledges
   SET revocation_requested_at = NULL, reaffirmation_required_at = NULL, reaffirmation_reason = NULL
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- ─── 19-22. Ordinary eligibility ─────────────────────────────────────────────
UPDATE public.podcast_pledges SET expires_at = NOW() - INTERVAL '1 hour'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
-- The deadline is checked HERE and not only by the daily sweeper, which is why a
-- pledge whose window closed an hour ago and still reads (confirmed, active)
-- cannot be charged on the strength of a stale label.
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k12',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'pledge_window_closed',
  'a lapsed window is refused before the sweeper has relabelled the row'
);
UPDATE public.podcast_pledges SET expires_at = NOW() + INTERVAL '30 days'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- A legal pair does not prove a card is on file. Returning NULLs here would have
-- the caller ask Stripe to charge nobody.
UPDATE public.podcast_pledges SET stripe_payment_method_id = NULL
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k13',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'pledge_state_not_chargeable',
  'a pledge with no saved payment method is not chargeable, whatever its pair says'
);
UPDATE public.podcast_pledges SET stripe_payment_method_id = 'pm_pgtap'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- THE FACT, never the marker. A revoked confirmation must stop authorizing the
-- charge even while scheduled_for_charge is still sitting on the row.
UPDATE public.nomination_episode_confirmations
   SET revoked_at = NOW(), revoked_by = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000009',
       revocation_reason = 'retracted for the pgTAP assertion', updated_at = NOW()
 WHERE id = '00000000-0000-4000-8000-0000000006e1';
UPDATE public.podcast_pledges SET conditional_status = 'scheduled_for_charge'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k14',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'episode_not_confirmed',
  'a staging marker left behind by a REVOKED confirmation does not authorize a charge'
);

INSERT INTO public.nomination_episode_confirmations
  (id, podcast_id, nominee_profile_id, episode_url, confirmed_by)
VALUES ('00000000-0000-4000-8000-0000000006e2',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        'https://example.test/episodes/naval-take-two',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000009');

UPDATE public.podcast_pledges SET conditional_charge_attempt_count = 3
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k15',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'attempt_budget_exhausted',
  'a spent attempt budget stops the retries: each decline makes the next likelier to fail'
);
UPDATE public.podcast_pledges SET conditional_charge_attempt_count = 0
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- ─── 23-24. THE PINNED ORDER, shown rather than asserted in the abstract ─────
-- Three guards apply at once here. The ladder reports the one an operator can act
-- on without making the situation worse.
UPDATE public.podcast_pledges
   SET revocation_requested_at = NOW(),
       expires_at = NOW() - INTERVAL '1 hour',
       conditional_charge_attempt_count = 9
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k16',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'revocation_requested',
  'revoked + lapsed + budget spent reports the REVOCATION: an operator told "lapsed" would renew it'
);

-- And the switch outranks all of them, which is what makes charging_disabled the
-- reproducible answer for the whole of P4 rather than a coincidence of fixtures.
UPDATE public.app_configs SET value = 'false' WHERE key = 'pledge_charging_enabled';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k17',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'charging_disabled',
  'and with the switch off it reports the switch, whatever else is wrong with the pledge'
);
UPDATE public.app_configs SET value = 'true' WHERE key = 'pledge_charging_enabled';

UPDATE public.podcast_pledges
   SET revocation_requested_at = NULL,
       expires_at = NOW() + INTERVAL '30 days',
       conditional_charge_attempt_count = 0,
       conditional_status = 'active'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

-- ─── 25-30. The happy path, and everything it writes ─────────────────────────
CREATE TEMP TABLE claim_ok AS
  SELECT * FROM public.claim_pledge_for_charge(
    '00000000-0000-4000-8000-0000000006c1', 'pgtap-key-win',
    '00000000-0000-4000-8000-0000000006d1', '2.0');

SELECT ok((SELECT claimed FROM claim_ok), 'the claim succeeds when every guard passes');

SELECT is(
  (SELECT refusal_code FROM claim_ok), NULL,
  'and reports no refusal'
);

SELECT ok(
  (SELECT send_later_amount_cents = 5000 AND currency = 'usd'
      AND stripe_customer_id = 'cus_pgtap' AND stripe_payment_method_id = 'pm_pgtap'
     FROM claim_ok),
  'it returns what the Stripe call needs, so the caller does not read the row again after the lock is released'
);

SELECT is(
  (SELECT attempt_number FROM claim_ok), 1,
  'the attempt number it returns is the count it just wrote'
);

SELECT ok(
  (SELECT status = 'confirmed' AND conditional_status = 'charging'
      AND conditional_charge_attempt_count = 1
     FROM public.podcast_pledges WHERE id = '00000000-0000-4000-8000-0000000006c1'),
  'the pair moved to (confirmed, charging) and the counter moved with it, in one statement'
);

-- The half that used to be a separate TypeScript statement, which is how a crash
-- between the two could leave a charging row with no reservation or the reverse.
SELECT ok(
  (SELECT count(*) = 1 FROM public.podcast_pledge_charge_attempts
    WHERE attempt_key = 'pgtap-key-win'
      AND pledge_id = '00000000-0000-4000-8000-0000000006c1'
      AND purpose = 'conditional_charge'
      AND status = 'reserved' AND stripe_intent_id IS NULL),
  'the attempt key was reserved in the SAME transaction as the transition'
);

-- ─── 31-34. The mutex, which is the located double-charge closed ─────────────
-- charge-later.ts mints a fresh key per run and the unknown-outcome branch leaves
-- the row selectable, so a second batch run charges the card again. The row being
-- in 'charging' is what stops it.
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-key-second',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'charge_already_settled',
  'a second claim on a charging row REFUSES with a code, rather than answering zero rows'
);

SELECT ok(
  (SELECT count(*) = 1 FROM public.podcast_pledge_charge_attempts
    WHERE pledge_id = '00000000-0000-4000-8000-0000000006c1'),
  'and it reserved nothing: a refused claim must not consume an attempt key'
);

-- The dangling-reservation rule attempts.ts:176-183 already applies to a key,
-- moved to where the PLEDGE is visible. Stripe's idempotency keys expire in about
-- 24 hours, so replaying one is a second charge rather than a replay.
UPDATE public.podcast_pledges SET conditional_status = 'scheduled_for_charge'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';
SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-key-third',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'charge_outcome_unknown',
  'a reservation that never learned its outcome blocks the PLEDGE, not just its own key'
);

-- An empty attempt key is a caller bug rather than a refusal, so it raises: the
-- refusal codes are things a fan or an operator can be told.
SELECT throws_ok(
  $$ SELECT * FROM public.claim_pledge_for_charge(
       '00000000-0000-4000-8000-0000000006c1', '   ',
       '00000000-0000-4000-8000-0000000006d1', '2.0') $$,
  '22023',
  'claim_pledge_for_charge requires a non-empty attempt key',
  'a blank attempt key raises rather than refusing: there is no honest sentence for it'
);

-- ─── The pair branch of guard E, which is the declared retry contract ─────────
-- (confirmed, failed) is an ADMITTED pair and is deliberately NOT chargeable: the
-- contract fixes guard 3 at (confirmed, active | scheduled_for_charge). Track B's
-- retry route therefore cannot claim a declined pledge directly, and that
-- constraint is asserted here rather than left to be discovered in a review.
UPDATE public.podcast_pledge_charge_attempts
   SET status = 'succeeded', stripe_intent_id = 'pi_pgtap_resolved', updated_at = NOW()
 WHERE attempt_key = 'pgtap-key-win';
UPDATE public.podcast_pledges SET conditional_status = 'failed'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-k18',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'pledge_state_not_chargeable',
  'a declined pledge at (confirmed, failed) is not directly chargeable: guard 3 admits two pairs only'
);

-- ─── Group C outranks group D, on one row that trips both ────────────────────
-- A settled charge AND a recorded revocation request. Reporting the revocation
-- would invite an operator to finish revoking a pledge whose money has already
-- moved; reporting the settlement tells them to look at the charge first.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, backer_id,
   total_amount_cents, send_now_amount_cents, send_later_amount_cents,
   split_now_percent, split_later_percent, fee_cents, earmark_cents,
   status, conditional_status, expires_at,
   stripe_customer_id, stripe_payment_method_id, revocation_requested_at)
VALUES ('00000000-0000-4000-8000-0000000006c2',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
        'aaaaaaaa-aaaa-aaaa-aaaa-000000000002',
        4000, 0, 4000, 0, 100, 200, 3800,
        'confirmed', 'charged', NOW() + INTERVAL '20 days',
        'cus_pgtap2', 'pm_pgtap2', NOW());

SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c2', 'pgtap-k19',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'charge_already_settled',
  'a charged pledge carrying a revocation request reports the SETTLEMENT: group C outranks group D'
);

-- ─── attempt_key_conflict, the last rung of the ladder ───────────────────────
-- Reachable only when every other guard passes, which is why it needs the pledge
-- put back into a chargeable state first. The key is reserved against a DIFFERENT
-- pledge, which is the collision the refusal exists for: reusing a resolved key on
-- the same pledge lands here too, but a cross-pledge collision is the case a caller
-- cannot see coming.
INSERT INTO public.podcast_pledge_charge_attempts (pledge_id, purpose, attempt_key)
VALUES ('00000000-0000-4000-8000-0000000006c2', 'conditional_charge', 'pgtap-key-taken');

UPDATE public.podcast_pledges SET conditional_status = 'active'
 WHERE id = '00000000-0000-4000-8000-0000000006c1';

SELECT is(
  (SELECT refusal_code FROM public.claim_pledge_for_charge(
     '00000000-0000-4000-8000-0000000006c1', 'pgtap-key-taken',
     '00000000-0000-4000-8000-0000000006d1', '2.0')),
  'attempt_key_conflict',
  'an attempt key already reserved against another pledge is refused, not reused'
);

SELECT ok(
  (SELECT conditional_status = 'active' FROM public.podcast_pledges
    WHERE id = '00000000-0000-4000-8000-0000000006c1'),
  'and the refusal left the pair alone: a conflicting key must not transition anything'
);

-- ─── The one race that legitimately reaches the zero-row branch ──────────────
-- The episode-confirmation term in the UPDATE's WHERE is a read of ANOTHER table
-- this function locks nothing in, so under READ COMMITTED an admin's revocation of
-- that confirmation can commit between guard E's read and the UPDATE. Every other
-- term is either fixed for the transaction or lives on the locked row, so that is
-- the only way in, and it must produce a refusal rather than a raise: a P0001 there
-- is a 500 outside the fifteen-code contract, for a race with a real actor.
--
-- NOT EXPRESSIBLE SINGLE-SESSION, and saying so is better than an assertion that
-- looks like it covers the race. pgTAP runs one transaction on one connection, so
-- nothing can commit between two statements of one function call; making the fact
-- false beforehand simply routes to guard E, which is asserted above. What is
-- asserted here is the SHAPE of the recovery, structurally, so an edit that turns
-- this back into an unconditional raise -- or that drops the reservation cleanup and
-- leaves a dangling attempt reading as charge_outcome_unknown forever -- fails a test
-- instead of shipping. The behavioural version is two concurrent sessions: claim in
-- one, revoke the confirmation in the other between its guard and its UPDATE, and
-- expect episode_not_confirmed. That is on the preview-run list.
SELECT ok(
  (SELECT p.prosrc ~ 'v_updated = 0' AND p.prosrc ~ 'episode_not_confirmed'
      AND p.prosrc ~* 'delete\s+from\s+public\.podcast_pledge_charge_attempts'
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'claim_pledge_for_charge'),
  'the zero-row branch refuses episode_not_confirmed on the confirmation race, and deletes its own reservation first'
);

SELECT * FROM finish();
ROLLBACK;
