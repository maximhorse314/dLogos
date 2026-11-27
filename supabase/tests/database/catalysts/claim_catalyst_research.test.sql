BEGIN;
SELECT plan(9);

INSERT INTO public.podcasts (id, name, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'Catalyst Claim Show', 'catalyst-claim-show');
INSERT INTO public.profiles (id, first_name, last_name, email) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 'Claim', 'NomineeOne', 'c1@test.dlogos'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-5000000000a2', 'Claim', 'NomineeTwo', 'c2@test.dlogos'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-5000000000a3', 'Claim', 'NomineeThree', 'c3@test.dlogos');

SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'claimed', 'first claim for a nomination succeeds');
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'running', 'a second claim while running does not claim again');

UPDATE public.nomination_catalyst_research SET started_at = now() - interval '20 minutes'
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'claimed', 'a running claim older than 15 minutes is reclaimed');

UPDATE public.nomination_catalyst_research SET status = 'done', found = 4, finished_at = now()
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'done', 'a finished run with results is never re-run');

UPDATE public.nomination_catalyst_research SET found = 0, finished_at = now() - interval '10 days'
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'done', 'an empty run waits 30 days');

UPDATE public.nomination_catalyst_research SET status = 'failed', finished_at = now() - interval '1 hour'
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'cooldown', 'a failed run waits 6 hours');

UPDATE public.nomination_catalyst_research SET finished_at = now() - interval '7 hours'
 WHERE nominee_profile_id = 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1';
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a1', 50),
          'claimed', 'a failed run is retried after 6 hours');

-- The cap counts every run started in the last 24 hours (this test's one row counts too).
SELECT is(public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a2', 1),
          'capped', 'the daily cap stops a new nomination');

SELECT throws_ok(
  $$ SET LOCAL ROLE anon; SELECT public.claim_catalyst_research('aaaaaaaa-aaaa-aaaa-aaaa-5000000000c1', 'aaaaaaaa-aaaa-aaaa-aaaa-5000000000a3', 50) $$,
  '42501', NULL, 'anon cannot call the claim function');

SELECT * FROM finish();
ROLLBACK;
