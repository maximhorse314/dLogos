-- The search sync's switch, `app_configs.search_sync_mode` (scripts/search-sync/switch.mjs), seeded
-- `off`: the sync reads nothing until an engineer turns it on after this release.
--
-- On 2026-10-29 the sync's full rebuild of podcasts read 2.8M rows from a saturated production disk
-- (docs/playbooks/services.md §9). The switch stops it from the SQL editor, without touching the
-- machine that runs the timer:
--   on          every mode runs (a missing row too)
--   incremental changed rows only; a full rebuild is refused, and a running one stops within ~10 s
--   off         every run exits at once
-- Turn it on with:
--   update public.app_configs set value = 'on', updated_at = now() where key = 'search_sync_mode';
--
-- ON CONFLICT DO NOTHING: a value already set by hand is kept.

INSERT INTO public.app_configs (key, value)
VALUES ('search_sync_mode', 'off')
ON CONFLICT (key) DO NOTHING;
