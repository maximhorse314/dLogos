# Wikidata Speakers Import — Design

**Date:** 2026-04-20
**Branch:** `feature/wikidata-speakers-import` (off `origin/develop`)
**Source file:** `~/Downloads/speakers_wikidata.jsonl` (148k lines, ~21,570 with a non-null `twitter_handle`)

## Goal

One-shot bulk import of Wikidata-sourced speakers into the `reserved_profiles` table, limited to rows that have a Twitter/X handle, then push them into the Elasticsearch `speakers_active` alias so they're searchable.

## Scope decisions (agreed)

- **Filter to rows with `twitter_handle != null`** — rest of file is skipped (~126k rows).
- **Dedupe on `x_handle`** — if a `reserved_profiles` row with the same normalized x_handle already exists, skip the Wikidata row. Existing data wins.
- **Add two new columns to `reserved_profiles`:**
  - `social_links jsonb NOT NULL DEFAULT '[]'::jsonb` — array of `{name, url}` matching the existing `podcasts.social_links` convention. UI derives icon from URL; no `platform` key needed.
  - `wikidata_metadata jsonb` (nullable) — verbatim copy of the source JSONL row. Preserves `wikidata_id`, `gender`, `nationality`, `birth_year`, `sitelinks_count`, `occupations_raw`, `source`, `scraped_at` for future use.
- **Migration deploy:** direct to `main` (CI runs `supabase db push`). DDL is purely additive and safe.
- **After import:** trigger the existing Elasticsearch smart-sync so new rows land in the `speakers_active` alias.
- **Output artifact:** a report of inserted rows (x_handle, full_name, wikidata_id, image_url) for verification.

## Out of scope

- No image download / Supabase Storage caching — existing `getProxiedImageUrl()` handles Wikimedia URLs via `/api/v2/image-proxy`.
- No backfill of `x_follower_count` — would require a separate Apify scraping pass.
- No promotion into `profiles` — that happens via existing sign-up flows when a user claims the reserved profile.
- No `wikidata_id` UNIQUE constraint — relying on `x_handle` UNIQUE for dedup.
- No bulk re-run idempotency infrastructure beyond the x_handle skip — if we re-run, it'll naturally skip already-inserted rows.

## Schema changes

One migration: `supabase/migrations/<timestamp>_add_social_links_and_wikidata_metadata_to_reserved_profiles.sql`

```sql
ALTER TABLE reserved_profiles
  ADD COLUMN IF NOT EXISTS social_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS wikidata_metadata jsonb;

CREATE INDEX IF NOT EXISTS idx_reserved_profiles_wikidata_id
  ON reserved_profiles ((wikidata_metadata->>'wikidata_id'))
  WHERE wikidata_metadata IS NOT NULL;
```

- `IF NOT EXISTS` guards account for the possibility of manual SQL-editor patches on prod (per known drift).
- Expression index on `wikidata_id` enables fast lookup if we ever want to re-import or audit by QID.

## Field mapping (per JSONL row)

| Source key | Destination column | Notes |
|---|---|---|
| `twitter_handle` | `x_handle` | via `formatTwitterHandle()` from `utils/utils.ts` — lowercase, `@`-prefixed. Matches existing `reserved_profiles` convention (see `utils/profileResolver.ts:74-85`). |
| `name_first` | `first_name` | `.trim()`, null if empty after trim |
| `name_last` | `last_name` | `.trim()`, null if empty after trim |
| `bio_short` | `bio` | as-is, null if missing |
| `image_url` | `image_url` | Wikimedia URL stored raw. Existing `getProxiedImageUrl()` handles serving via `/api/v2/image-proxy`. |
| `instagram_handle` | `social_links[]` | `{name:"Instagram", url:"https://instagram.com/<handle>"}` — strip leading `@` from handle. |
| `youtube_channel` | `social_links[]` | `{name:"YouTube", url:...}`. Branch: starts with `UC` and length 24 → `https://youtube.com/channel/<value>`; starts with `@` → `https://youtube.com/<value>`; else → `https://youtube.com/@<value>`. |
| `tiktok_handle` | `social_links[]` | `{name:"TikTok", url:"https://tiktok.com/@<handle>"}` — strip leading `@` from handle. |
| `linkedin_id` | `social_links[]` | `{name:"LinkedIn", url:"https://linkedin.com/in/<id>"}` |
| `website_url` | `social_links[]` | `{name:"Website", url}` — only if the value matches `^https?://`. Otherwise skip. |
| entire source row | `wikidata_metadata` | JSON.stringify of the parsed row. Preserves provenance. |
| — | `x_follower_count` | left at column default (0) — Wikidata doesn't carry this. |

**Edge cases:**
- `formatTwitterHandle()` returns `null` for empty/whitespace-only inputs — such rows are dropped.
- If all five social-link source fields are null/empty, `social_links` is set to `[]`.
- `bio_short` values like `"German sociologist, philosopher, and political economist (1864–1920)"` are short enough to fit in a single text column without truncation.

## Import script

**Path:** `scripts/import-wikidata-speakers/run.mjs`
**Invocation:** `npm run import:wikidata-speakers -- --file=./.tmp_speakers_wikidata.jsonl [--dry-run] [--limit=N]`

**Pipeline:**
1. **Stream-parse** the JSONL line by line via `readline` (no full load into memory — file is ~148k lines and unknown size on disk).
2. **Per-row filter:**
   - Drop if `twitter_handle` is null/empty.
   - Drop if `formatTwitterHandle(twitter_handle)` returns null (invalid format).
3. **In-file dedup:** map by normalized `x_handle`. If the same x_handle appears twice, keep the row with the higher `sitelinks_count`. Tie-breaker (same or missing `sitelinks_count`): keep the first-seen row.
4. **DB dedup:** chunk candidate x_handles into groups of 500. For each chunk, query both the canonical form (`@handle`) AND the bare-lowercase form (`handle`) — per the known `reserved_profiles.x_handle` drift, existing rows may be stored either way. Use `.or('x_handle.in.(...canonical), x_handle.in.(...bare)')` or two parallel queries and union the results. Drop any candidate whose normalized form matches either a canonical or bare existing row.
5. **Build insert rows** per the field-mapping table above.
6. **Insert in batches of 500** using the service-role Supabase client (`SUPABASE_SERVICE_ROLE_KEY`). No upsert — we've already deduped, so plain `.insert(rows)`.
7. **Track stats:**
   - `total_parsed`
   - `filtered_no_twitter`
   - `filtered_invalid_handle`
   - `in_file_dupes`
   - `db_dupes`
   - `inserted`
   - `errors[]` (per-batch, with row indices)
8. **Write report** to `imports/wikidata-speakers-<ISO>.json` and `imports/wikidata-speakers-<ISO>.csv` (directory gitignored).
   - JSON: full stats + error array.
   - CSV columns: `x_handle, full_name, wikidata_id, image_url`.

**Flags:**
- `--dry-run` — runs the full pipeline including DB dedup queries, but skips inserts. Prints stats and writes a report.
- `--limit=N` — process only the first N parsed rows. Useful for smoke-testing on a subset.
- `--file=<path>` — required; path to the JSONL file.

**Environment required:**
- `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`)
- `SUPABASE_SERVICE_ROLE_KEY`

Loaded from `.env.local` via `dotenv/config`, matching the pattern in `scripts/search-sync/run.mjs`.

## Execution order (production)

1. Implement migration + script on `feature/wikidata-speakers-import`.
2. PR → merge to `main` → CI applies migration to prod DB via `supabase db push`.
3. Run `npm run import:wikidata-speakers -- --file=./.tmp_speakers_wikidata.jsonl --dry-run` locally against prod creds → sanity check stats.
4. Run without `--dry-run` → ~2–3 minutes for 21.5k rows.
5. Run `node scripts/search-sync/run.mjs smart speakers` → picks up new rows by `updated_at > last_sync`.
6. Spot-check: search ES for 3–5 known names from the inserted CSV → verify they surface.

## Verification

- `select count(*) from reserved_profiles where wikidata_metadata->>'source' = 'wikidata'` matches the report's `inserted` count.
- `GET /speakers_active/_count` before/after diff matches.
- Random-sample 5 inserted x_handles → confirm all fields populated correctly and image URL resolves through the proxy.

## Rollback

If we need to undo:

```sql
DELETE FROM reserved_profiles
WHERE wikidata_metadata->>'source' = 'wikidata'
  AND created_at >= '<import_timestamp>';
```

Then re-run `node scripts/search-sync/run.mjs smart speakers` to purge them from ES.

The schema columns (`social_links`, `wikidata_metadata`) can stay — they default to empty/null and don't break anything.

## Open risks

- **SEO image trigger:** the existing `trigger_speaker_seo_image_for_reserved_profiles` trigger fires on insert when `x_follower_count > 10000`. Since we don't populate follower count, no SEO images will be generated for Wikidata speakers — intentional, matches expectation.
- **Wikimedia image URLs:** the `?width=300` query param survives storage as-is; proxy preserves it. No action needed.
- **Prod DB drift:** per prior incident, `schema_migrations` on prod can claim migrations ran when they didn't. The `IF NOT EXISTS` guards on the `ALTER TABLE` make this migration safe to re-run if CI applies it twice or if a manual patch already added one column.
