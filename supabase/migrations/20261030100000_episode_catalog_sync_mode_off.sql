-- The read-path episode catalog sync's switch, `app_configs.episode_catalog_sync_mode`
-- (services/appConfig/episodeCatalogSync.ts), seeded `off`: a podcast or episode page visit stops
-- refreshing the show's catalog until an engineer turns it back on.
--
-- `refreshEpisodeCatalog` (services/episodes/catalog.ts) runs in `after()` on every podcast page view
-- and on a stale episode page, crawlers included. On 2026-10-30 production Query Performance put it at
-- ~15% of database time: 51,307 `update episodes set description = $1 where id = $2`, the claim
-- UPDATE on `podcasts` at a mean of 2.6 s and the stored-episodes read at 2.8 s (71% cache hit). The
-- switch is read before the claim, so a paused visit writes nothing. The watched-shows sweep
-- (`sync-watched`) and the podcast index's detection are not gated by it.
--   on   a visit refreshes a due catalog (a missing row too)
--   off  a visit writes nothing (any other value too)
-- Turn it on with:
--   update public.app_configs set value = 'on', updated_at = now() where key = 'episode_catalog_sync_mode';
--
-- ON CONFLICT DO NOTHING: a value already set by hand is kept.

INSERT INTO public.app_configs (key, value)
VALUES ('episode_catalog_sync_mode', 'off')
ON CONFLICT (key) DO NOTHING;
