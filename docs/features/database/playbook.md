# Playbook: database

Supabase Postgres. Schema changes are Supabase SQL migrations; services query through
Drizzle with a generated schema ([../../playbooks/services.md](../../playbooks/services.md) §3).
No new RPCs, views or indexes (CLAUDE.md §3 rule 4), except an index a measured production-scale read needs ([services.md](../../playbooks/services.md) §9 rule 5). No RPC is called by the app; the pledge SQL functions stay in the database for pg_cron and the drainer, undropped (services.md §7).

## Database

### MUST FOLLOW: Never apply changes directly to Staging or Production

Never run migrations/SQL/schema/data changes directly against Staging or Production.
Use a Supabase preview branch; Staging/Prod change only via merge → deploy. Full rule
and project IDs: see **`deploy.md` → Database / Supabase**.

### MUST FOLLOW: Migration timestamp ordering

Migrations apply in timestamp order and deploys use `--include-all`, so out-of-order
files silently misapply. Before any PR that adds a migration, run
`npm run migrations:check-order` (CI gate: `.github/workflows/check-migrations.yml`).
Full explanation: see **`deploy.md` → Database / Supabase**.

### Key Tables

| Table | Purpose |
|-------|---------|
| `profiles` | **Single identity table**: users (`profile_type='user'`, linked to Supabase/Dynamic auth) AND scraped/imported public figures (`profile_type='reserved'`). Every row has a unique `slug` (canonical URL identifier); `x_handle` is optional (canonical `@lowercase`). |
| `podcasts` | Podcast metadata with auto-generated slugs |
| `podcast_hosts` | Who hosts a show: (podcast_id, profile_id, position) links to `profiles`, position 0 = primary. **The** source for hosts (replaces `host_x_handle` / `page_config.additional_hosts` / `profiles.host_podcast_id`); `podcasts.host` is a trigger-derived display string — never write it. See `docs/features/podcast-hosts/architecture.md`. |
| `nomination_signatures` | **Source of truth** for guest nominations + votes. One row per (user or anonymous) signature per guest per podcast. Keyed by `nominee_profile_id` (FK → profiles); `x_handle` is a trigger-synced optional attribute (NULL = X-less nominee). All vote counts must read from this table. |
| `podcast_nomination_votes` | **Deprecated** — legacy nominations/votes table. Kept only so historical data/RPCs still resolve while migration completes. Do NOT read or write it in new code; use `nomination_signatures`. |
| `podcast_favorites` | User podcast follows |
| `topics` | Topics/questions for podcast nominations (type: statement/question) |
| `topic_votes` | Upvotes on topics (unique per user per topic) |
| `topic_comments` | Single-level threaded comments on topics |
| `petitions` | Legacy petition system |
| `petition_signatures` | Petition votes/comments |

> **`reserved_profiles` was dropped (2026-06 consolidation, migration `20260610100016`).** Public figures live in `profiles` with `profile_type='reserved'`; legacy rp ids translate via `profiles.legacy_reserved_profile_id`. Guest URLs are canonical on `profiles.slug` (handle URLs 308-redirect).

> **Votes = rows in `nomination_signatures`.** `podcast_nomination_votes` is being deprecated and must not be used for new reads/writes. When modifying nomination/vote code, route it through `nomination_signatures` (directly or via an RPC that already reads from it). See `docs/archive/legacy/tech-debt-2026-02-23-audit.md` for the deprecation surface.

### Key RPC Functions

- `get_podcast_list(sort_by, period_days, items_per_page, current_page)` - Podcast listing with multiple sort strategies
- `get_topics_with_stats(...)` - Topics with votes, comments, trending data
- `get_podcast_nomination_votes(...)` - **Deprecated name; reads from `nomination_signatures`.** Nominations with aggregated vote counts. Kept for API back-compat only; prefer querying `nomination_signatures` directly in new code.
- `get_enriched_podcast_data(...)` - Full podcast data with nominations, followers, comments

### Nullable/Optional Fields

`topics.speaker_x_handle` is nullable — topics can be podcast-level (no guest) or guest-specific.

### Twitter Handles

Use `formatTwitterHandle()` from `utils/utils.ts` — safely handles undefined (returns null), strips `@` prefix.

### Topic Classification

Topics submitted by users are auto-classified as "statement" or "question" using `classifyTopicType()` (OpenAI gpt-5-nano with regex fallback).

## Generated schema (Drizzle)

- `npm run db:schema` regenerates `db/schema.ts` from a local shadow database (`supabase
  start`, `supabase db reset`, `drizzle-kit pull`). Commit the result with the migration.
- CI fails a PR whose migrations and generated schema disagree (same trigger paths as the
  migration-order check). Set up in the nomination pilot PR.
- Never `drizzle-kit generate`, `migrate` or `push`; never hand-edit `db/schema.ts`.
- The app connects through the transaction pooler as `dlogos_web`, ops-runner through the session
  pooler as `dlogos_ops`: each role carries its caller's statement and lock limits
  ([services.md](../../playbooks/services.md) §3, "Each caller has its own role"). A new caller gets its
  own role in a migration, never a password in it; a limit changes in a migration too, never by hand.
- A role's limit reaches every statement it runs, migrations excepted (they run as `postgres`). A
  migration that rewrites a big table or builds an index sets `SET LOCAL statement_timeout` itself.
