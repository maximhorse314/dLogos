# Search Sync

This directory is the in-repo home for the Elasticsearch worker that used to live in `dLogos-elasticsearch`.

What it keeps:
- zero-downtime alias swaps for podcasts and speakers
- alias-driven config, so Elastic Cloud does not need to change as long as the same env vars and aliases are preserved
- full, incremental, smart, and validate modes

What it intentionally changes:
- sync timestamps are now persisted back to `app_configs`
- podcast smart-sync no longer references the dropped `podcast_nomination` table
- nomination search is handled in-app as request-time enrichment, so the worker only tracks the podcast and speaker source tables for now

Run it with:

```bash
node scripts/search-sync/run.mjs smart all
node scripts/search-sync/run.mjs full podcasts --limit=1000
node scripts/search-sync/run.mjs incremental speakers
node scripts/search-sync/run.mjs validate all
```

Modes:
- `smart` (the hourly timer): a full rebuild only for an entity never synced; otherwise it counts
  the rows changed since the last sync (`updated_at`, indexed on `podcasts` since 2026-10-29) and
  upserts them, does nothing when none changed, and skips the run when the count fails. It never
  rebuilds on its own: a full rebuild reads the whole table (2.8M podcasts, from disk on
  production) and, during the 2026-10-29 incident, saturated the database.
- `full`: rebuilds the index and swaps the alias; the only way deleted rows leave the index.
  Schedule it off-peak (for example nightly), never from the hourly timer.
- `incremental`: upserts the rows changed since the last sync.
- `validate`: compares source and index counts.

The switch, `app_configs.search_sync_mode` (`switch.mjs`), stops the sync's table reads from the SQL
editor, with no access to the machine that runs the timer. Seeded `off` by
`20261029170000_search_sync_mode_off.sql`: after that release nothing syncs until an engineer turns it on.
- `on`: every mode runs. A missing row is `on`.
- `incremental`: changed rows only. A full rebuild, asked for or fallen back to, is refused
  (`refused` in the log), and a running one stops within ~10 s: the new index is deleted and
  search keeps the current one.
- `off`: every run exits at once with code 0. An unknown value is `off`.
- An unreadable switch skips the run (a struggling database gets no more load).

```sql
update public.app_configs set value = 'on', updated_at = now() where key = 'search_sync_mode';
```

Required env:
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ELASTICSEARCH_NODE` or `ELASTICSEARCH_CLOUD_ID`
- `ELASTICSEARCH_API_KEY` or `ELASTICSEARCH_USERNAME` + `ELASTICSEARCH_PASSWORD`
- `ELASTICSEARCH_PODCASTS_ALIAS`
- `ELASTICSEARCH_SPEAKERS_ALIAS`
