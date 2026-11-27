# Tech debt: database

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S1][perf] Site totals still scan every visible vote on each call (2026-10-30)

What: `getSiteTotals` was 15 % of production database time on 2026-10-30 (394 calls, 21 s average, 120 s at
worst). The hotfix reads `votes` and `nominations` in one pass, but it still reads every `nomination_signatures`
row against the hidden list (`page_config @> …`). `speakers` is `reltuples × max(reserved, kol)` from
`pg_stats`: it misses reserved people who are not `kol` (per-column statistics cannot see the overlap; the
planner's independence rule nearly doubled it) and is as fresh as the last `ANALYZE`. Fix: a counter for the
votes (trigger row or ops-runner refresh), and for `speakers` a migration `CREATE STATISTICS
profiles_type_node (mcv) ON profile_type, node_type FROM profiles` then reading the reserved-or-kol share
from `pg_stats_ext` (architecture review). Also why a deploy-tier read ran 394 times. Linear BLD-2597.

## [S1][dx] db/schema.ts and the demo schema were hand-edited for develop's migrations (2026-10-15)

What: the develop merge brought `20261014120000` (feed_url hash index), `20261014130000` (nomination
`pledge_enabled` + two partial indexes), `20261015100000` and `20261020100000` (catalyst claim columns, checks,
indexes). No Docker here, so `db/schema.ts` and `db/demoSchema.generated.ts` were written by hand to match
drizzle-kit's output. Fix: the `db-schema.yml` drift check on the PR regenerates them; if it fails, commit its
`drizzle-schema` artifact as is.

## [S1][security] page_config cleanup — HIGH PRIORITY (2026-06-29)

`podcasts.page_config` (and `podcast_nomination_metadata.page_config`) is one JSONB column
with **many independent writers** (layout card: hero/sections/pledge/boost/hidden;
`similar_pods`; `additional_hosts`; featured-episode/spotlight). This has accreted into a
fragile, overloaded blob and needs a deliberate cleanup pass:

- **Concurrency was the trigger.** Each section used to save as its own concurrent
  ops-runner job, each doing a whole-column write → lost-update race. We first patched it
  with a `merge_podcast_page_config` SECURITY-DEFINER RPC (`page_config || patch`, atomic),
  then **removed the RPC** in favour of **bundling all page_config-writing sections into a
  single `admin-write` job** (worker runs a job's ops sequentially, so a plain
  read-modify-write merge is race-free). The `merge` write action now does
  read-modify-write in `ops-runner/src/services/writes/execute.ts` (no RPC). This removed
  the RPC but the column itself is still doing too much.
- **Still owed (the real cleanup):**
  - [ ] **Promote first-class layout fields out of the JSONB.** `hidden`, `pledge_enabled`,
    `boost_enabled`, `activity_feed_speed` are simple flags that belong in real columns
    (typed, indexable, RLS-able) — not buried in a free-form blob.
  - [ ] **Give each page_config "section" a canonical schema + owner.** Today the shape is
    enforced only at the write edge (`schemas/admin-ops/podcastPageConfig.ts`). Define one
    canonical `PodcastPageConfig` type imported by reader (page render) and writer alike, and
    collapse the nomination vs podcast page_config shapes onto one shared section model.
  - [ ] **Normalize the cross-admin race.** Bundling fixes the intra-save race; two admins
    editing the same podcast still last-write-wins on the whole column. If that matters,
    add optimistic-concurrency (version/`updated_at` check) rather than re-introducing an RPC.
  - [ ] **Unify with the page-section registry.** `page_config.sections` order/visibility
    duplicates identity that also lives in `lib/podcast/sections.ts` and (nomination)
    `lib/nomination/sections.ts` — one registry should drive config, scroll-to, and analytics
    `surface` (see the existing "one source of truth per concept" rule in CLAUDE.md §1).

## [S2][perf] pg_net's response cleanup is the largest single load (2026-10-30)

What: pg_net's worker deleting expired rows from `net._http_response` was 17.6 % of production database time
on 2026-10-30 (13,870 runs, 0.7 s average, 432 s at worst): the table bloats faster than its batched delete
clears it, and the same worker sends our 86 `net.http_post` calls (notification, image and email triggers,
crons). Fix: lower pg_net's response TTL, a one-time `TRUNCATE net._http_response` by the engineer in the
dashboard, and move the noisiest triggers off pg_net. Files: `supabase/migrations/*` (the `net.http_post` callers).

## [S2][bug] Nothing catches a DB function that reads a dropped table (2026-09-30)

`get_admin_seeding_overview` failed on every call (42P01) from the 2026-06 profiles
consolidation, which dropped `reserved_profiles`, until `20260930090000` recreated it without
that join. A plpgsql body is resolved only when it runs, so the drop succeeded and nothing
noticed. Other functions may still name the table: a static scan of the migrations flags several
(e.g. `get_kols_list`, `get_user_pledge_history`) whose latest definition is older than the
drop — check each on the preview branch before trusting it. Fix: a CI smoke on the preview
branch that calls every admin/public RPC once (or `plpgsql_check`), so a drop that strands a
function fails the PR that drops it.

## [S2][bug] App Router migration — still owed after the cutover (2026-09-29)

The App Router serves every page (migration §21). What the migration still owes, with the
recipe for each in [app-router-finalization.md](../../archive/2026-10-app-router-docs/app-router-finalization.md):

- **F1 — crawlers get streamed HTML, not in-order sections.** No-JS crawlers and unfurlers read
  skeletons in place and the real sections in hidden divs at the end of the document. Recipe:
  `isBotRequest()` + drop per-section `<Suspense>` for bots + `htmlLimitedBots` extended.
  Matters more now that the App pages are the indexed ones.
- **Admin Hub runs Pages code on App pages (F3, done upstream).** It mounts
  `components/admin/**` through `PagesDialogFrame` / `PagesRouterBridge` — the one allowed
  exception (`ADMIN_HUB_HOSTS` in `noPagesRouterDeps.test.ts`) while the admin stays on Pages.
- **F7 — no error reporter.** Sentry is gone; every `error.tsx`, `global-error.tsx` and
  `SectionErrorBoundary` only `console.error`s.
- **F8 — caching not built.** Every page is `private, no-store` (the `next.config.js`
  catch-all) until the caching model (app-router-caching.md §7) lands.
- **F16 — signed-in QA not done** for the account pages (notifications rows + realtime,
  pledges dashboard, Stripe card update / complete, settings saves) and the signed-in fan
  dashboard; only minted-identity-cookie checks were possible, not a real Supabase session.
- ~~**Signed-in `/podcasters` and `/about-us` get the app shell**~~ Resolved 2026-10-06: both are
  standalone pages now (no shell for anyone, as on Pages).
- **Develop keeps shipping to the parked Pages tree.** Any change merged to a Pages page or a
  Pages-only component after the cutover no longer reaches production; port it to `app/` (or
  stop building on the Pages side) until the parked tree is dropped.

## [S2][bug] App Router migration — the method is written down, the RPC redesign is deferred (2026-09-23)

Two docs added: `docs/archive/2026-10-app-router-docs/app-router-migration.md` (the playbook other sessions
work from) and `docs/archive/2026-10-app-router-docs/page-rpc-redesign.md` (decision record only, nothing
built). Both registered in `docs/README.md`.

- **The page-serving RPCs are page-shaped.** They serve one caller — a page's initial SSR
  wave — and nothing else. A tab swap, a "show more", a post-mutation re-read and the same
  list on a different page are each re-implemented in TypeScript, per page, sometimes twice
  (`loadSignaturesPage` vs `GET /api/v2/…/signatures`). The target contract (gate /
  core+sections / **one list function per list**, keyset cursors, optional count, mutations
  returning the canonical row) and its sequencing are in `page-rpc-redesign.md` §2/§6.
  **Deferred on purpose:** the migration proceeds against today's RPCs, and every gap found
  along the way is appended to that doc's §7 rather than opening the redesign mid-migration.
- **Indexing is unmeasured.** `page-rpc-redesign.md` §4 lists the indexes the contract
  implies (composite per subject+filter+sort ending in the tiebreak id, partial variants for
  predicate filters, covering columns, a materialised sort key for "top"), explicitly as
  candidates to verify on a preview branch — not as work to do. The measured finding stands:
  this page is payload- and latency-bound, not query-bound.
- **`SwapRegion` / `SwapTabs` / `SectionErrorBoundary` / `primitives/delegated.ts` /
  `_lib/timing.ts` are page-agnostic and currently live inside the nomination route.** They
  must be promoted to `app/_shared/` at the **second** page that needs them; copying a third
  time is how the shapes drift.
- **Corrected while writing:** `nomination-app-router.md` still described Recent Votes as
  loading via an `islands/LoadOnView.tsx` that no longer exists — it is server-rendered
  behind `unstable_cache` (60s) now, with `MoreSlides` paging its carousel. Doc fixed.

## [S2][bug] editing an already-applied migration file is a silent no-op on staging/prod (2026-09-17)

`supabase db push` (both deploy workflows,
`.github/workflows/deploy-supabase-to-staging.yaml` /
`deploy-supabase-to-production.yaml`) tracks applied migrations by
filename/timestamp in `supabase_migrations.schema_migrations`, not by content
hash. A version already recorded as applied is **skipped on every future
push, even if the file's SQL body changes underneath it** — `--include-all`
only affects ordering relative to the remote's current head, it does not
force a re-run of an already-recorded version.

Hit for real: `20260916120002_get_nomination_page_discovery_viewer.sql`
(`get_nomination_signer_stats`'s `nomination_shares nsh`/`invite_code` bug,
42703 on every already-signed viewer) was already applied to staging from an
earlier deploy. A same-session fix edited that file's body in place and
merged via #2213; the 2026-09-17T13:58Z staging deploy log shows only
`20260917120000_get_nomination_page_beneficiary.sql` was applied —
`20260916120002` never ran, so the live function kept the bug for a full
deploy cycle before anyone noticed the RPC error was unchanged. Fixed by
shipping the same body as a new migration,
`20260917130000_fix_nomination_signer_stats_referrer_code.sql`.

**Rule going forward: once a migration file has been merged to `develop` (and
therefore deployed to staging), it is immutable.** A fix to an already-shipped
function is always a NEW migration with a fresh `CREATE OR REPLACE`, never an
edit to the old file. `migrations:check-order` does not catch this — it only
checks timestamp ordering among migrations not yet on the remote, so it has
no way to know a given timestamp was already applied.

**Considered and not done:** a CI check that diffs each migration file's
content against what's recorded as applied on staging/prod and fails if a
committed, previously-deployed file's body changed. Would need read access to
`supabase_migrations.schema_migrations` on both remotes from CI, which this
pass didn't have reason to set up.

## [S2][perf] batch-vote-status counts are N COUNT heads, not one round trip (2026-08-19)

`POST /api/v2/batch-vote-status` with `include_counts: true` (the fan-home board's
authoritative vote count) issues one `count: "exact", head: true` query per deduped
pair (10 in flight). Correct and X-less-safe, but a 50-campaign board is up to 50
COUNTs per load. The right shape exists already: a batch RPC over pairs, exactly like
`get_nomination_pledge_totals` does for money. Needs a migration, so it is gated on
the dev-migration review rule (n13). Collapse when someone is next in that area.

## [S3][cleanup] Petition and campaign-signature tables have no writer (2026-10-30)

What: `petitions`, `petition_signatures` and `campaign_signatures` still exist, but nothing served writes
them (the `create_petition_signature` / `create_campaign_signature` RPCs are never called). `20261030100100`
dropped their notification triggers and the `email_sending_job` cron; their SQL functions and edge functions
stay by decision. `services/campaigns` still reads `campaign_signatures` (voter names). Fix: decide keep as
read-only history or drop the tables with their functions, RPCs and edge functions in one migration
([supabase/functions/README.md](../../../supabase/functions/README.md)).

## [S3][perf] Rankings read `nomination_signatures` by nominee without an index (2026-10-29)

What: the explore/home rankings bundle (725 calls, 169 ms average, 3.1 s at worst, 21 % of database time on
production, 2026-10-29) groups `nomination_signatures` by `nominee_profile_id`; Supabase's index advisor
suggests `CREATE INDEX ON nomination_signatures (nominee_profile_id)`. Deferred by the engineer (2026-10-29).
Fix: the index in a migration (CLAUDE.md §3 rule 4: the engineer's call). Files: `services/discovery/rankings.ts`.

## [S3][dx] Code comments point at the archived App Router docs (2026-10-09)

What: about 50 files cite `app-router-migration.md`, `app-router-performance.md`,
`page-rpc-redesign.md` and friends by section number, now under
`docs/archive/2026-10-app-router-docs/`. Fix: repoint to the matching `docs/playbooks/` section
when the file is touched.

## [S4][perf] The 2026-10-22 read indexes are unmeasured at volume (2026-10-22)

What: `20261022120000_detail_page_read_indexes.sql` adds two `episodes` indexes (newest first undated last;
by transcript status) and a partial `poll_votes` one (the voter faces). Each query's plan on PGlite is an
index scan with no sort, but no `EXPLAIN (ANALYZE, BUFFERS)` ran at production volume (read-only rule), and
each adds write cost (episode syncs, votes). Fix: EXPLAIN the three reads on staging after the merge; drop an
index the planner does not pick. Files: `services/episodes/pageColumns.ts`, `services/episodes/catalog.ts`,
`services/polls/db.ts`.
