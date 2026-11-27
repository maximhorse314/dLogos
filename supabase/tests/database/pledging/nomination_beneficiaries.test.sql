-- nomination_beneficiaries (20260812100202, D4/D9/S21).
--
-- Three properties, each of which fails silently if it breaks:
--   * ONE assignment per nomination, including exactly one podcast-level
--     default. A plain UNIQUE (podcast_id, nominee_profile_id) would let a show
--     accumulate several "defaults" (NULLs are distinct in an index) and the
--     resolver would pick one arbitrarily, so the COALESCE key is asserted
--     directly.
--   * An assignment can only name an active, 501(c)(3)-verified org (S21).
--   * While a pledge for the nomination is LIVE, or once any pledge was EVER
--     CHARGED, the assignment cannot be moved, re-keyed, or removed (D9). All
--     three, because refusing only the organization_id change leaves
--     delete-then-insert and re-key as trivial bypasses to the same end state.
--     The membership is public.pledge_freezes_beneficiary (20260817120000):
--       LIVE          confirmed + active / scheduled_for_charge / charging /
--                     failed -- chargeable or in flight, so a standing consent
--                     still names this charity;
--       EVER CHARGED  conditional_status charged or refunded, status refunded,
--                     or a succeeded podcast_pledge_transactions row. One
--                     captured donation freezes the assignment forever: a refund
--                     does not un-name the charity that received the money.
--     Everything else -- pending drafts, failed never-carded pledges, and
--     canceled or expired consents that were never charged -- leaves the
--     assignment WRITABLE. That is the ratified rule and its reasoning is the
--     whole point: A CANCELED CONSENT NO LONGER NAMES THE CHARITY AND NOTHING
--     WAS TAKEN UNDER IT, so P4's admin-close (revoke every pledge, email every
--     backer the reason) is a real recovery path -- close, re-assign, re-open --
--     rather than the dead end the old NOT IN ('pending','failed') rule made it.
--   * The two refusals carry DIFFERENT SQLSTATEs (PLD01 unverified org, PLD02
--     frozen), because the server turns a refusal into a sentence for an admin
--     and one code for both would mean telling them a false story.
--
-- THE FROZEN CASE IS NOW BUILT RATHER THAN INHERITED. The seed's Lex x Elon
-- pledge is (confirmed, 'expired') -- a lapsed conditional leg, which under the
-- rule above no longer freezes anything and is asserted NOT to (case 23). So the
-- assignment the freeze cases act on is pinned by a LIVE pledge added below, and
-- the fixture row stays useful as the "this one does not freeze" control.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(35);

-- Three orgs: two eligible, one not. verified_organizations is not truncated by
-- the fixture loader, so these are created here with literal ids and rolled back
-- with the transaction rather than relying on whatever an environment's
-- migration seed left behind.
INSERT INTO public.verified_organizations
  (id, name, website_url, display_description, ein, is_501c3_verified, is_active)
VALUES
  ('00000000-0000-4000-8000-0000000002a1', 'pgTAP Verified Org A',
   'https://verified-a.test', 'An eligible recipient.', '11-1111111', true, true),
  ('00000000-0000-4000-8000-0000000002a3', 'pgTAP Verified Org B',
   'https://verified-b.test', 'A second eligible recipient.', '22-2222222', true, true),
  ('00000000-0000-4000-8000-0000000002a2', 'pgTAP Unverified Org',
   'https://unverified.test', 'Active but not 501(c)(3)-verified.', '33-3333333', false, true);

-- The assignment that the fixture's confirmed pledge freezes.
INSERT INTO public.nomination_beneficiaries
  (id, podcast_id, nominee_profile_id, organization_id,
   organization_name_snapshot, organization_ein_snapshot)
VALUES (
  '00000000-0000-4000-8000-0000000000b9',
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
  '00000000-0000-4000-8000-0000000002a1',
  'pgTAP Verified Org A',
  '11-1111111'
);

-- THE LIVE PLEDGE that pins the b9 assignment for every freeze case below.
-- (confirmed, 'active') is the plainest live shape there is: the card is saved
-- and the window is open, so the consent naming this charity can still be
-- charged. backer_id is left NULL so this row cannot collide with the fixture's
-- own pledges in podcast_pledges_active_nomination_slot.
INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-610000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        5000, 0, 5000, 0, 100, 'confirmed', 'active');

-- ─── 1-2. Table exists with RLS on ───────────────────────────────────────────
SELECT ok(
  to_regclass('public.nomination_beneficiaries') IS NOT NULL,
  'nomination_beneficiaries exists'
);

SELECT is(
  (SELECT relrowsecurity
   FROM pg_class
   WHERE oid = 'public.nomination_beneficiaries'::regclass),
  true,
  'nomination_beneficiaries has RLS enabled'
);

-- ─── 3. The freeze's premise, asserted rather than assumed ────────────────────
-- Two pledges now exist for Lex x Elon -- the fixture's lapsed (confirmed,
-- 'expired') one and the live one inserted above -- and EXACTLY ONE of them
-- freezes. Asserting the count through the predicate itself rather than through a
-- status list is the point: if the predicate ever stopped matching, the freeze
-- assertions below would report "lives" instead of "throws" and read as a broken
-- trigger rather than a broken premise.
--
-- tg_sync_pledge_nominee_profile (20260610100008) resolving the fixture pledge's
-- '@elonmusk' to the nominee profile is what makes both rows share one nominee
-- key; a count of 2 total with 1 freezing is that resolution working.
SELECT is(
  (SELECT COUNT(*) FILTER (
     WHERE public.pledge_freezes_beneficiary(id, status, conditional_status))
   FROM public.podcast_pledges
   WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001'
     AND nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'),
  1::bigint,
  'exactly one pledge for Lex x Elon freezes the beneficiary: the live one, not the lapsed one'
);

-- ─── 4-5. One assignment per nomination ──────────────────────────────────────
SELECT lives_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (id, podcast_id, nominee_profile_id, organization_id,
        organization_name_snapshot)
     VALUES ('00000000-0000-4000-8000-0000000000b1',
             'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
             '00000000-0000-4000-8000-0000000002a1',
             'pgTAP Verified Org A') $$,
  'a nominee-specific assignment can be created'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (podcast_id, nominee_profile_id, organization_id, organization_name_snapshot)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
             '00000000-0000-4000-8000-0000000002a3',
             'pgTAP Verified Org B') $$,
  '23505',
  NULL,
  'a second assignment for the same (podcast, nominee) is rejected'
);

-- ─── 6-7. Exactly one podcast-level default -- the COALESCE key half ──────────
-- This is the assertion a plain UNIQUE (podcast_id, nominee_profile_id) fails.
SELECT lives_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (id, podcast_id, organization_id, organization_name_snapshot)
     VALUES ('00000000-0000-4000-8000-0000000000b2',
             'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
             '00000000-0000-4000-8000-0000000002a1',
             'pgTAP Verified Org A') $$,
  'a podcast-level default (NULL nominee) coexists with nominee-specific rows'
);

SELECT throws_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (podcast_id, organization_id, organization_name_snapshot)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
             '00000000-0000-4000-8000-0000000002a3',
             'pgTAP Verified Org B') $$,
  '23505',
  NULL,
  'a SECOND podcast-level default is rejected -- NULL nominees collapse onto one slot'
);

-- ─── 8. The same nominee on another show is a different nomination ────────────
SELECT lives_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (id, podcast_id, nominee_profile_id, organization_id,
        organization_name_snapshot)
     VALUES ('00000000-0000-4000-8000-0000000000b3',
             'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
             '00000000-0000-4000-8000-0000000002a1',
             'pgTAP Verified Org A') $$,
  'the same nominee can have a different beneficiary on a different show'
);

-- ─── 9. set_by_role is enumerated ────────────────────────────────────────────
-- The column drives a user-facing claim ("chosen by the show"), so a third value
-- appearing here would be a claim nobody defined.
SELECT throws_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (podcast_id, nominee_profile_id, organization_id,
        organization_name_snapshot, set_by_role)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
             '00000000-0000-4000-8000-0000000002a1',
             'pgTAP Verified Org A',
             'fan') $$,
  '23514',
  NULL,
  'set_by_role is limited to admin and podcaster'
);

-- ─── 10-11. S21: only an active, verified org can be named ───────────────────
SELECT throws_ok(
  $$ INSERT INTO public.nomination_beneficiaries
       (podcast_id, nominee_profile_id, organization_id, organization_name_snapshot)
     VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
             'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
             '00000000-0000-4000-8000-0000000002a2',
             'pgTAP Unverified Org') $$,
  'PLD01',
  NULL,
  'an assignment naming an unverified org is refused with PLD01, not a bare P0001'
);

-- The update path matters as much: the row below has no committed pledge, so the
-- freeze lets the change through and the verified-org guard is what stops it.
--
-- THE SQLSTATE IS THE ASSERTION, not decoration. The server maps a refusal to an
-- explanation for the admin, and if this shared P0001 with the freeze then an
-- unverified-org refusal would be reported as "this beneficiary is frozen" --
-- true-sounding, wrong, and it would send an admin looking for a pledge that
-- does not exist.
SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a2',
           organization_name_snapshot = 'pgTAP Unverified Org'
     WHERE id = '00000000-0000-4000-8000-0000000000b1' $$,
  'PLD01',
  NULL,
  'moving an assignment onto an unverified org is refused with PLD01'
);

-- ─── 12. Before money, the assignment is freely replaceable ───────────────────
-- A pending draft is not a commitment: the backer has not affirmed anything and
-- no consent names the charity yet.
INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        1000, 0, 1000, 0, 100, 'pending', 'none');

SELECT lives_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b1' $$,
  'the beneficiary can be changed while only a pending draft exists'
);

-- ─── 13. A pledge that never got a card does not freeze anything ──────────────
-- status = 'failed' is P0's "the pledge never got a card" shape: no card saved,
-- no consent affirmed naming this org. Freezing a nomination's beneficiary
-- forever over a failed attempt would be the most annoying possible reading of
-- D9, so the predicate is NOT IN ('pending','failed') and this is the assertion
-- that pins the 'failed' half.
INSERT INTO public.nomination_beneficiaries
  (id, podcast_id, nominee_profile_id, organization_id, organization_name_snapshot)
VALUES ('00000000-0000-4000-8000-0000000000b4',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
        '00000000-0000-4000-8000-0000000002a1',
        'pgTAP Verified Org A');

INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000004',
        1000, 0, 1000, 0, 100, 'failed', 'failed');

SELECT lives_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b4' $$,
  'a failed pledge does not freeze the assignment -- it never saved a card'
);

-- ─── 14-17. Once a LIVE pledge exists, the assignment is fixed ───────────────
SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'PLD02',
  NULL,
  'changing the org is refused with PLD02 while a live pledge names it'
);

-- Correcting the snapshot is not moving the target, so it stays possible. A
-- freeze that also froze typos would push admins toward delete-and-recreate,
-- which is the thing the DELETE refusal below exists to prevent.
SELECT lives_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_name_snapshot = 'pgTAP Verified Org A (legal name corrected)'
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'a snapshot correction on a frozen assignment is still allowed'
);

-- The two bypasses. Without these the freeze is decoration: the unique key is
-- (podcast, nominee key), so removing or re-keying the frozen row frees the slot
-- for a fresh assignment naming a different charity.
SELECT throws_ok(
  $$ DELETE FROM public.nomination_beneficiaries
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'PLD02',
  NULL,
  'deleting a frozen assignment is refused -- closes the delete-then-insert bypass'
);

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000002'
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'PLD02',
  NULL,
  're-keying a frozen assignment is refused -- closes the re-key bypass'
);

-- ─── 18. Replacing an assignment that nothing has pledged against ─────────────
SELECT lives_ok(
  $$ DELETE FROM public.nomination_beneficiaries
     WHERE id = '00000000-0000-4000-8000-0000000000b3' $$,
  'an assignment with no pledges behind it can be deleted'
);

-- ─── 19. The documented narrowing, pinned on purpose ─────────────────────────
-- Lex has a confirmed pledge for Elon, and the podcast-level DEFAULT is still
-- movable, because the freeze matches on the nominee key. That is intended: the
-- pledge row snapshots its own recipient columns and its consent names the
-- assignment id, so moving the default redirects future pledges only. If this
-- ever needs widening, this assertion is where the decision surfaces instead of
-- a legitimate admin change quietly starting to fail.
SELECT lives_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b2' $$,
  'a nominee-level pledge does not freeze the podcast-level default'
);

-- ─── 20-21. Posture ──────────────────────────────────────────────────────────
-- The default privileges in this schema grant ALL on a new table to all three
-- roles (20250320224025), so assertion 20 is what proves the REVOKE ran.
SELECT ok(
  NOT has_table_privilege('anon', 'public.nomination_beneficiaries', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.nomination_beneficiaries', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.nomination_beneficiaries', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.nomination_beneficiaries', 'INSERT'),
  'neither anon nor authenticated can read or write beneficiary assignments'
);

-- service_role keeps DELETE here, unlike podcast_pledge_consents: replacing an
-- assignment before any pledge exists is a legitimate admin action, and the
-- freeze trigger is what stops it afterwards.
SELECT ok(
  has_table_privilege('service_role', 'public.nomination_beneficiaries', 'SELECT')
  AND has_table_privilege('service_role', 'public.nomination_beneficiaries', 'INSERT')
  AND has_table_privilege('service_role', 'public.nomination_beneficiaries', 'UPDATE')
  AND has_table_privilege('service_role', 'public.nomination_beneficiaries', 'DELETE'),
  'service_role can set, replace and clear an assignment'
);

-- ─── 22. The pledge row can snapshot what the assignment named ───────────────
-- The resolver writes the org's legal name AND its EIN onto the pledge
-- (20260812100204). The EIN is the half that identifies the charity in the
-- recipient-of-record chain; without the column the write path fails with a
-- 42703 that no mocked test can see, because a Supabase select string is opaque
-- to TypeScript.
SELECT has_column(
  'public', 'podcast_pledges', 'recipient_organization_ein_snapshot',
  'a pledge snapshots the recipient EIN alongside the recipient name'
);

-- ═══ 23-29. THE RECOVERY RULE (20260817120000) ═══════════════════════════════
--
-- The rewritten predicate, case by case. These are the assertions that decide
-- whether P4's admin-close leads anywhere: under the old rule every one of the
-- writable cases below was frozen forever, which meant an admin who filed the
-- wrong charity could revoke every pledge, email every backer, and still never
-- name the right one.

-- 23. A LAPSED CONSENT DOES NOT FREEZE. The fixture's Lex x Sama pledge is
-- (confirmed, 'expired') and nothing else touches that nomination: the window
-- closed without a charge, so nobody's direction is being overridden.
INSERT INTO public.nomination_beneficiaries
  (id, podcast_id, nominee_profile_id, organization_id, organization_name_snapshot)
VALUES ('00000000-0000-4000-8000-0000000000b8',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000002',
        '00000000-0000-4000-8000-0000000002a1',
        'pgTAP Verified Org A');

SELECT lives_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b8' $$,
  'an expired pledge does not freeze the assignment -- the window closed and nothing was charged'
);

-- 24. REVOKE-ALL, NEVER CHARGED: WRITABLE. This is admin-close's end state --
-- every pledge canceled, each backer emailed the reason -- plus a draft nobody
-- affirmed. The consent that named the charity was withdrawn and no money moved.
INSERT INTO public.nomination_beneficiaries
  (id, podcast_id, nominee_profile_id, organization_id, organization_name_snapshot)
VALUES ('00000000-0000-4000-8000-0000000000b5',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
        '00000000-0000-4000-8000-0000000002a1',
        'pgTAP Verified Org A');

INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
   1000, 0, 1000, 0, 100, 'confirmed', 'canceled'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-200000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001',
   1000, 0, 1000, 0, 100, 'pending', 'none');

SELECT lives_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b5' $$,
  'a nomination whose pledges were ALL revoked, none ever charged, can be re-assigned'
);

-- 25. ONE CHARGED PLEDGE FREEZES IT FOREVER, whatever the pledge does next. The
-- money went to a NAMED organization and the record of where it went is not
-- editable after the fact.
INSERT INTO public.nomination_beneficiaries
  (id, podcast_id, nominee_profile_id, organization_id, organization_name_snapshot)
VALUES ('00000000-0000-4000-8000-0000000000b7',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000003',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        '00000000-0000-4000-8000-0000000002a1',
        'pgTAP Verified Org A');

INSERT INTO public.podcast_pledges
  (podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-200000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-100000000003',
        1000, 0, 1000, 0, 100, 'confirmed', 'charged');

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b7' $$,
  'PLD02',
  NULL,
  'a charged pledge freezes the assignment -- the money went to a named charity'
);

-- 26-27. THE CASE THE PAIR CANNOT SEE, and the reason the predicate reads the
-- transactions table too: a send-now charge that CAPTURED against a pledge whose
-- conditional leg was later canceled. The pair reads (confirmed, 'canceled') --
-- indistinguishable from case 24 -- while a real donation was made to this
-- charity. Revoke-all does not, and must not, unlock this nomination.
INSERT INTO public.nomination_beneficiaries
  (id, podcast_id, nominee_profile_id, organization_id, organization_name_snapshot)
VALUES ('00000000-0000-4000-8000-0000000000b6',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000002',
        '00000000-0000-4000-8000-0000000002a1',
        'pgTAP Verified Org A');

INSERT INTO public.podcast_pledges
  (id, podcast_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   send_later_amount_cents, split_now_percent, split_later_percent,
   status, conditional_status)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-610000000002',
        'aaaaaaaa-aaaa-aaaa-aaaa-200000000002',
        'aaaaaaaa-aaaa-aaaa-aaaa-100000000002',
        1000, 500, 500, 50, 50, 'confirmed', 'canceled');

INSERT INTO public.podcast_pledge_transactions
  (pledge_id, transaction_type, amount_cents, status)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-610000000002', 'send_now_charge', 500, 'succeeded');

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b6' $$,
  'PLD02',
  NULL,
  'a canceled pledge with a SUCCEEDED charge still freezes -- money moved under it'
);

-- The delete bypass has to be closed on the ever-charged half as well, or the
-- unique key frees the slot for a fresh assignment naming a different charity.
SELECT throws_ok(
  $$ DELETE FROM public.nomination_beneficiaries
     WHERE id = '00000000-0000-4000-8000-0000000000b6' $$,
  'PLD02',
  NULL,
  'deleting an ever-charged assignment is refused too'
);

-- 28-29. The predicate on its own, so a failure points at the rule rather than at
-- a trigger, an assignment and a nominee key all at once.
SELECT is(
  public.pledge_freezes_beneficiary(
    'aaaaaaaa-aaaa-aaaa-aaaa-610000000001', 'confirmed', 'active'),
  true,
  'pledge_freezes_beneficiary says a live pledge freezes'
);

SELECT is(
  (SELECT public.pledge_freezes_beneficiary(id, status, conditional_status)
   FROM public.podcast_pledges
   WHERE podcast_id = 'aaaaaaaa-aaaa-aaaa-aaaa-200000000002'
     AND nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-100000000001'
     AND conditional_status = 'canceled'),
  false,
  'pledge_freezes_beneficiary says a revoked, never-charged pledge does not'
);

-- ─── 30-35. The NON-PRODUCTION override (20260817120000) ─────────────────────
-- The freeze exists because a backer's consent names a charity by legal name and
-- EIN. On a demo database none of that is true, so a committed pledge there pins
-- an operator to whatever charity they picked while testing, with no way back
-- that is not a hand-written DELETE against a table built to refuse them.
--
-- ONE CELL OF THE MATRIX BYPASSES IT: a non-production environment AND the
-- override row set to exactly 'true'. Every other cell -- production, a missing
-- environment row, a missing override, any other spelling -- leaves the freeze
-- enforced, because guessing wrong here means re-pointing an earmark a fan
-- directed. These assertions are the matrix, and they mirror the TypeScript
-- resolver's suite (services/appConfig/__tests__/beneficiaryFreeze.test.ts).
--
-- The 'b9' assignment is the frozen one from assertion 14 -- frozen by the LIVE
-- pledge, so each case below is the SAME refused operation under a different
-- configuration.

-- 30. Non-production, no override row: the freeze stands. This is the shipped
-- default everywhere, because the migration seeds no row.
INSERT INTO public.app_configs (key, value) VALUES ('environment', 'testnet')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
DELETE FROM public.app_configs WHERE key = 'pledge_beneficiary_freeze_override';

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'PLD02',
  NULL,
  'a non-production database with no override row still freezes -- off by default'
);

-- 31-32. The one cell that bypasses.
INSERT INTO public.app_configs (key, value)
VALUES ('pledge_beneficiary_freeze_override', 'true')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

SELECT is(
  public.pledge_beneficiary_freeze_override_active(),
  true,
  'the override resolves active on a non-production database with the row set to true'
);

SELECT lives_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a3',
           organization_name_snapshot = 'pgTAP Verified Org B'
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'with the override on, a non-production database allows the beneficiary to move'
);

-- 33. PRODUCTION IGNORES THE ROW. This is the assertion the legal position rests
-- on: an admin who can re-point a named earmark after affirmation is dLogos
-- choosing on the backer's behalf, and it would happen silently, since the
-- pledge keeps its own recipient snapshot.
INSERT INTO public.app_configs (key, value) VALUES ('environment', 'production')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a1',
           organization_name_snapshot = 'pgTAP Verified Org A'
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'PLD02',
  NULL,
  'production refuses the move even with the override row set to true'
);

-- 34. A database that has not said what it is does not get to be treated as a toy.
DELETE FROM public.app_configs WHERE key = 'environment';

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a1',
           organization_name_snapshot = 'pgTAP Verified Org A'
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'PLD02',
  NULL,
  'a MISSING environment row is treated as production, so the freeze stands'
);

-- 35. Exact match only, the same rule the pledge kill-switches use: a value the
-- toggle did not write is a value nobody chose.
INSERT INTO public.app_configs (key, value) VALUES ('environment', 'testnet')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
UPDATE public.app_configs SET value = 'TRUE'
  WHERE key = 'pledge_beneficiary_freeze_override';

SELECT throws_ok(
  $$ UPDATE public.nomination_beneficiaries
       SET organization_id = '00000000-0000-4000-8000-0000000002a1',
           organization_name_snapshot = 'pgTAP Verified Org A'
     WHERE id = '00000000-0000-4000-8000-0000000000b9' $$,
  'PLD02',
  NULL,
  'an override value that is not exactly ''true'' does not lift the freeze'
);

SELECT * FROM finish();
ROLLBACK;
