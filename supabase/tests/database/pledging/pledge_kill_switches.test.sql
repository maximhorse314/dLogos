-- The pledging kill-switches ship OFF (20260812100101).
--
-- This asserts the value the MIGRATION seeds, not whatever an operator has since
-- set in a real environment (pgTAP runs against a database built from the
-- migrations alone). It is here because the failure it guards against is silent
-- and expensive: a branch that merges with either switch seeded 'true' turns
-- pledging on everywhere the moment it deploys.
--
-- No fixture load: app_configs is not part of the nominee fixture set.
BEGIN;

SELECT plan(2);

SELECT is(
  (SELECT value FROM public.app_configs WHERE key = 'pledge_saving_enabled'),
  'false',
  'pledge_saving_enabled is seeded off: no pledge is created and no card is saved'
);

SELECT is(
  (SELECT value FROM public.app_configs WHERE key = 'pledge_charging_enabled'),
  'false',
  'pledge_charging_enabled is seeded off: no money moves on a saved card'
);

SELECT * FROM finish();
ROLLBACK;
