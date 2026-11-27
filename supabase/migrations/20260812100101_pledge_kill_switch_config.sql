-- ============================================================================
-- Pledging P0: the two kill-switches, seeded OFF.
--
-- Pledging ships dark. Two independent switches, because saving a card and
-- charging it are separate risks and must be separately stoppable:
--
--   pledge_saving_enabled   -- may the app create a pledge / save a card at all
--   pledge_charging_enabled -- may the app move money on a saved card
--
-- Both are seeded 'false' so that merging this branch cannot turn pledging on
-- anywhere. Turning either on is a deliberate row edit by an admin, never a
-- deploy.
--
-- Values are TEXT 'true'/'false' because app_configs.value is TEXT (see
-- 20250601000022) and every other flag in this table follows the same shape.
-- The resolver (services/appConfig/pledgeGating.ts) FAILS CLOSED: a missing
-- row, an unreadable table, or any value it cannot parse reads as false. That
-- is why ON CONFLICT DO NOTHING is safe here -- if an operator has already set
-- a value, this migration must not stomp it, and if the rows are missing
-- entirely the app is off regardless.
-- ============================================================================

INSERT INTO public.app_configs (key, value)
VALUES
  ('pledge_saving_enabled', 'false'),
  ('pledge_charging_enabled', 'false')
ON CONFLICT (key) DO NOTHING;
