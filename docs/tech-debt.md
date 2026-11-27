# Tech debt: cross-cutting

Only debt owned by no feature or route. Feature debt lives in `docs/features/<feature>/tech-debt.md`; route debt in the `## Tech debt` section of `docs/routes/<route>.md`. Format and severity: [playbooks/docs.md](playbooks/docs.md) §3.

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S1][perf] URGENT migration: index `episodes (date_published desc, id)` for the episode sitemap (2026-10-15)

What: `/sitemap-episodes.xml` reads and sorts the whole `episodes` table (≈45 k rows on staging, no index on
`date_published`): 150 ms warm, 1.3 s cold, and on the preview it failed 2 of 7 requests (a 500 at 6 s, a 504
after 300 s) while staging was busy. A sitemap that 500s or times out is read by crawlers as a broken site.
Marked urgent by the engineer (2026-10-15). Fix: a migration adding the index (passes
`npm run migrations:check-order`; applied through a preview branch, never directly to staging or production).
Files: `services/episodes/sitemap.ts` (`listSitemapEpisodes`), a new `supabase/migrations/*` file.

## [S1][seo] URGENT: the sitemaps list almost nothing worth indexing (2026-10-14, urgent 2026-10-15)

What: `/sitemap-podcasts.xml` lists only shows with a Spotify rank (top 1,000 by rank, ties by `id`;
20 on staging) and `/sitemap-episodes.xml` the newest 1,000 episodes (of ≈45 k): Supabase's 1,000-row
cap, now explicit. Nominations, speakers and profiles, the pages that earn search traffic, are not
covered by scope at all; which pages Google should index was never decided. Kept as is by the engineer
and marked an urgent SEO concern (2026-10-15). Fix: scope by content (shows with a nomination or campaign,
every nomination/speaker/profile, those shows' episodes), split into sitemap files of ≤ 50,000 URLs under
an index; never every row (≈2.83 M unranked shows, an unfiltered sort took 38 s and 500'd). Episodes: see the S1 index entry above.
Files: `app/api/sitemap-podcasts.xml/route.ts`, `services/discovery/indexes.ts`, `services/episodes/sitemap.ts`.

## [S1][perf] A held read's timeout leaves its query running (2026-10-29)

What: `nullOnFailure` gives up on a cached read after 30 s and holds `null` for seconds, but the query keeps
running in Postgres (as `postgres`, the database's 2 min applies). A read slower than 30 s under load restarts
on every visit: `getSiteTotals` did, 2 GB a call, on 2026-10-29. Fixed in code: `dlogos_web` stops every
statement at 8 s (`20261029180000_app_database_roles.sql`). Closes when Production's `DATABASE_URL_POOLER`
signs in as `dlogos_web` (`deploy.md`, "The app's database roles"); `getSiteTotals` (21 s average on
2026-10-30, before its hotfix) then fails fast instead; what it still scans is the database entry "Site totals
still scan every visible vote". Files: `services/discovery/rankings.ts`.

## [S2][bug] New Tailwind classes in the app tree can miss the deployed stylesheet (2026-10-28)

What: PR #2609 shipped `aspect-[16/9]`, `w-[72%]` and `lg:grid` in a new `app/` file; testnet's CSS had none of
them (the cards rendered unstyled) though a clean `tailwindcss -c tailwind.app.config.js` run emits all three.
Locally the same thing happened until `.next` was deleted. Likely cause: the build's cached PostCSS pass over
`styles/app.css` is keyed on that file and its configs, not on the ~550 content files `app-tailwind-content.js`
walks, so a class used nowhere before is not generated until the cache is invalidated. `check-app-css-coverage`
cannot see it (it runs the CLI fresh). Workaround: style new surfaces in a CSS module. Fix: invalidate the
transform on content changes, or disable the build cache for it. Files: `styles/app.css`, `postcss.config.js`, `next.config.js`.

## [S3][cleanup] Business-logic triggers and uncalled SQL functions stay in the database (2026-10-30)

What: six triggers still run business logic in Postgres, by decision (not side effects, no pg_net):
`milestone_signatures_crossed`, `milestone_signature_featured`, `milestone_catalyst_joined`,
`milestone_topic_vote_added`, `nomination_signatures_ensure_alias` and `ai_topic_first_voter_claims_creator`
(and `on_auth_user_email_updated` on `auth.users`, which copies an Auth email change to `profiles.email`).
About 146 SQL functions are called by no app, ops-runner or worker code; they are kept. Why it matters:
rule 3 puts business logic in `services/`. Fix: move a trigger's logic into its writer's service when that
flow is touched; audit callers (triggers, crons, RLS, other functions) before any function is dropped.

## [S3][perf] `/llms-full.txt` sorts every listed speaker by followers (2026-10-29)

What: `listIndexSpeakers` (`services/discovery/indexes.ts`) orders the listed speakers (reserved people and
public KOLs) by `x_follower_count desc nulls last, id` with no index on that order, so each fill reads and
sorts every listed profile for its top 5,000. Not in the 2026-10-29 top statements (the CDN holds the response an hour).
Fix: measure with `EXPLAIN` on production; if it scans, an index on the order (a migration, architecture
review) or a cheaper cut.

## [S3][ux] Back returns a page at the top, not where the fan left it (2026-10-22)

What: on an App Router page the browser's Back (and the nominate flow's exits that step back through
history, [nominate](routes/nominate.md) pillar 11) shows the previous page at scroll 0: measured on demo
`next start`, the nomination page left at 700 px came back at 0 at 1440 and 390, by Back and by Close
alike. The browser restores the scroll at `popstate`, before Next shows the page again (a transition), so
the shorter page then on screen clamps it; `experimental.scrollRestoration` covers only the Pages Router.
Signed in, AppShell's `#app-scroll-container` is out of the browser's reach anyway. Fix: keep each entry's
scroll (window and the app container) keyed by the Navigation API entry and restore it after the page
shows again on a traversal. Files: `next.config.js` (the `scrollRestoration` note), the root layout.

## [S4][cleanup] Retired trigger functions and edge functions are kept (2026-10-30)

What: the SQL functions behind the triggers dropped in `20261030100100`, `20261030110000` and
`20261030120000` stay, uncalled, and so do their 19 edge functions, deployed with `verify_jwt = true`
([supabase/functions/README.md](../supabase/functions/README.md)). By decision: a rollback is one
`CREATE TRIGGER`. Fix: once the engineer agrees, drop the functions in one migration and run
`supabase functions delete` per project. The ops-runner pieces: [ops-runner debt](features/ops-runner/tech-debt.md).

## [S4][test] PGlite (demo mode only) reads `Date.now()` inside a synchronous query (2026-10-22)

What: on a cold demo server the PGlite driver reads `Date.now()` inside a synchronous query, so the first
`/profiles/[slug]` save is aborted (Next's "unstable value `Date.now()`" during the runtime prerender) and the
next visit saves it. Demo mode only: production uses node-postgres. Fix: keep the clock read out of the
synchronous path in the demo driver (or warm it before the first render).
Files: `db/demo.ts` (the mocks/demo PGlite driver).

## [S3][refactor] Role checks still in services (move to guard when touched) (2026-10-21)

What: CLAUDE.md §3 rule 19 puts authorization in `guard` (`role`, `lib/guard/roles.ts` `podcastRole`) and
gated controls in server gates; these still check roles themselves: `services/admin/actor.ts` (`hubRole`,
`requireHubRole`, `requireDlogosAdmin`, a second copy of the rule) and every `services/admin/hub/*` service,
`services/nominations/{access,metadata,updates}.ts` (`requirePageEditor`), `services/seeding/{jobs,prompts,candidates}.ts`,
`services/milestones/{posts,view}.ts`, `services/podcasts/panelForms.ts`, `services/discovery/showcase.ts`, and on the page
side `hubAccessAction` + the hub island's client check, `app/_shared/lib/hubViewer.ts`. Fix: touch it, fix it (actions.md §2):
the action's `guard` `role` takes the check, the service loses its grant; delete `hubRole` once nothing calls it.

## [S3][perf] Cached misses still held "seconds" on pages built at deploy (2026-10-16)

What: a `"use cache"` miss expiring in under 300 s is dropped between a build's warming and final
prerender ("Unexpected cache miss after cache warming"; caching.md §1). The podcast, profile and
pair-entity gates now cache a miss as `MISS_LIFE`; these still use `"seconds"` for a miss and should
switch (each owner's package): `app/(app)/blog/_lib/reads.ts`,
`app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/loaders.ts` (three), `app/_shared/sections/play/load.ts`
(the episode gate switched 2026-10-21, perf/episode-data-path).
Keep `"seconds"` only where the `null` means a failed read.

## [S2][refactor] Shrinking allow-lists: actions and files not yet on the backend rules (2026-10-16)

What: the foundation of the architecture revision made the rules build-enforced and listed today's
exceptions (2026-10-16: 152 Server Actions without `guard` + `callService`, 3 `servicesNoNext`, 307
`supabaseClients`). Left after the close-out's slices A (podcast and nomination pages), B (profiles,
home, browse, standalone, shared) and C (lib, utils, services, routes, proxy):
`app/_shared/__tests__/actionsWithoutGuard.ts` empty; `eslint.allowlists.json` `servicesNoNext` empty,
`supabaseClients` 10 files, all Auth or Storage, which stay
(`services/{backendAuthService,frontendAuthService,pledges/backer,profilePhotoService,uploads/storage,admin/hub/cards}.ts`,
`services/shareCards/draw/generate.ts`, `lib/guard/steps.ts`, `utils/auth.ts`, and the catalyst claim's
`getUser` in `app/(standalone)/c/_lib/actions.ts`); `peopleByHandle` 21 (identity decisions D1–D3).
Each list fails on a stale entry, so it only shrinks. No app code calls an rpc
(`mocks/demo/__tests__/coverage.test.ts`). Fix: the conversions are done; what is left is
Auth and Storage (by design) or waits on D1–D3 (`peopleByHandle`).
Files: those three, `scripts/boundaries.js`, `docs/playbooks/services.md` §0.

## [S3][perf] No browser caching of documents beyond the CDN (2026-10-21)

What: deploy-tier HTML is `max-age=0, must-revalidate`, so every reload asks the CDN (150–400 ms).
`stale-while-revalidate` on that HTML is safe only with Vercel Skew Protection on (old HTML would
point at removed chunks after a deploy); it is a Vercel setting, the engineer's call with
the lead's review. Not done today. See caching.md §11 rule 3.

## [S3][cleanup] Back/forward-cache audit (2026-10-21)

What: caching.md §11 rule 4 wants every page bfcache-eligible: no `unload` listeners, sockets and
channels (the bell's Supabase realtime channel, `LiveBell` / `notificationsLive`) closed on
`pagehide`, and `no-store` only on documents that vary per visitor or gate. Not audited. Fix: run
Chrome's bfcache tester on each page type, fix the blockers, record them in the route docs.

## [S3][perf] Episode hearts and hook-driven stars do not patch the sidebar at once (2026-10-21)

What: the browser tier's optimistic sidebar patch (`sidebarFavorite(...)`, caching.md §11) is wired
to the nomination and podcast pages' stars only. The episode hearts (`EpisodeHero`, `Onward`,
`EpisodesSection`, `FanFavorites`) and the stars driven by `app/_shared/favorites/hooks.ts`
(`usePodcastFavorite`, `useSpeakerFavorite`, the onboarding deck) and a vote's auto-favourite update
the sidebar on the reconcile only (800 ms debounce plus the viewer call). Fix: give each its
`sidebarFavorite` row (a removal needs only `type` + `href`).

## [S3][perf] A signed-out page load still calls Server Actions the page could skip (2026-10-21)

What: measured on the #2555 preview, signed out, read-only: a first visit to `/explore` calls an
action that answers `false` (id `00049074…`, once per session), and `/explore`, `/podcasts` and the
nomination page call the share short-link action (`40aa963e…`, 0.3–1.6 kB) after load, plus the
nomination page's live count (`40cf6ec3…`). Each is a function start per visitor on a static page.
Fix: find each caller; skip a signed-out answer the hint already gives; batch or defer the rest.
Raw: the browser-tier audit (`perf/nomination-data-path-x` report).

## [S3][perf] The share prewarm runs on idle, not after `load` (2026-10-16)

What: `app/_shared/islands/useDelegatedClicks.ts` prewarms the share chunk in the first idle gap,
which on a slow connection falls inside the load; page.md §9 says after `load`. The `afterLoad()`
helper from the TBT experiment (#2361) is not on this branch. Fix: start the prewarm (and the
PostHog init) after the `load` event. Files: `app/_shared/islands/useDelegatedClicks.ts`,
`app/providers.tsx`.

## [S3][identity] The orchestrator's nomination page id is derived from the X handle (outside contract) (2026-10-16)

What: `product/seeding/overview` returns each nomination page's `page_id` exactly as the retired RPC
`get_admin_seeding_overview` made it, `md5(podcast_id::text || '::' || lower(replace(x_handle, '@', '')))::uuid`,
because the orchestrator already holds those ids (engineer's decision: the orchestrator needs no change).
The page itself is keyed by (show, nominee profile); only the response's id comes from the handle. A
nominee with no X handle (no page in the RPC) gets the same formula over the profile id. Moving the id to
profile id needs an orchestrator change. Files: `services/seeding/overview.ts` (`legacyNominationPageId`),
pinned against the RPC in `services/__tests__/pglite/productApi.pglite.ts`.

## [S3][dx] PGlite's schema gives empty-array columns one empty string (2026-10-16)

What: `drizzle-kit pull` renders a `text[] DEFAULT '{}'` column as `.default([""])` in `db/schema.ts`
(`profiles.tags`, `podcasts.tags`, `categories` and others), so a row PGlite (demo mode, `test:pglite`)
inserts without the column holds `{""}`: one empty string. Every "has tags/categories?" check
(`isTaxonomySatisfied`, the seeding missing-section checks) reads such a row as filled. Production is
unaffected (Postgres applies its own default). Tests write the arrays explicitly
(`services/__tests__/pglite/seedingSources.pglite.ts`). Fix: a `scripts/db-schema-fix.mjs` fix-up for the
empty-array default (generated files are never edited by hand). Files: `scripts/db-schema-fix.mjs`.

## [S3][dx] ops-runner's typecheck needs the app's install (2026-10-16)

What: ops-runner type-checks the app code it runs, which imports the app's type-only packages (`next`,
`react` types, ...). Runtime and tests need only ops-runner's own dependencies (the droplet's layout,
checked in CI), but `npm run typecheck` reads the root `node_modules`, so CI installs the root before
it (about a minute). Fix, if the minute matters: `@types` packages and a paths stub for the few type-only
imports in ops-runner's devDependencies. Files: `.github/workflows/ci-ops-runner.yml`, `ops-runner/tsconfig.json`.

## [S3][cleanup] `lib/n8n.ts` outlives its route (2026-10-16)

What: `/api/v2/n8n/webhook` (an app-authed forwarder to n8n, not a webhook) retired to
`legacy/app-router/api/v2/n8n/webhook/` with no live caller; `lib/n8n.ts` and `hooks/useN8nWebhook.ts` stay
because the offline `/admin` page's `components/admin/AddSpeakersDialog.tsx` still imports them. Fix: when
/admin is ported, the speaker scrape becomes a hub action over an ops-runner job, and the three files go.

## [S1][security] Storage policies let anyone write, overwrite or delete through the public anon key (2026-10-16)

What: `avatars` has INSERT, UPDATE and DELETE policies for every role with only `bucket_id = 'avatars'`
(migration `20250601000027`): anyone holding the anon key (it ships in the browser bundle) can overwrite
or delete any fan's avatar. `feedback-attachments` lets `public` INSERT any file of any size and type
(`20250925204306`: "files are only uploaded through the API" is false) and its SELECT policy lets anyone
list every attachment. Fix: the uploads design (Architecture revision): uploads go through signed URLs
minted by Server Actions, so these policies are dropped (engineer migration, after the new flows ship).
Feedback attachments moved to signed uploads in the services sweep (2026-10-16); migration
`20261020110000_storage_uploads_config.sql` (2026-10-16) adds `uploads-pending`, the bucket limits, and
drops both `feedback-attachments` policies. **Still open: `avatars`.** Its write policies stay until
avatar uploads move to signed URLs (`lib/storage/avatarUpload.ts` still uploads from the browser for
profile edit, onboarding, the vote form and the X callbacks); then a migration drops them. See
[features/uploads/architecture.md](features/uploads/architecture.md) §4. Files: `20250601000027`,
`lib/storage/avatarUpload.ts`, `services/profileService.ts` `uploadAvatar`.

## [S1][bug] URGENT: People keyed by X handle / username instead of profile id + slug (2026-10-16)

What: CLAUDE.md §3 rule 17 (the engineer's rule): a person is their profile id, referenced by their slug.
About 92 live places (≈120 files), 8 schema objects and 85 legacy files match, link, key
or track people by `x_handle` or `username`; a renamed X account or an X-less nominee loses votes, links
and cards, and the `update_profiles_username` trigger writes `username` for every reserved person. Inventory
and fixes: [features/people-identity/audit.md](features/people-identity/audit.md); the query half is the
shrink-only `peopleByHandle` list (`eslint.allowlists.json`). Fix order, highest traffic first: page
loaders and URLs (landing, nomination, profile, nominate, `/c`), then services (after the Table 4
migrations), then admin; legacy code is deleted or converted on port. No new ones. ops-runner's own rows
were fixed when it moved onto the app's services (2026-10-16, audit Table 5): what remains there is the
Admin Write API's `x_handle` match columns, kept for its outside caller's contract.

URGENT open decisions (deferred by the engineer, 2026-10-16; decide before the fixes start):
- **D1 Old links with a handle in the URL.** Keep one 308 resolver from a handle to the slug (as old
  `/profiles/<username>` links do), or let them 404? Recommended: keep the resolver. Until decided the
  handle fallbacks in URL resolution are listed as violations.
- **D2 People search on a typed `@handle`.** Allow matching a typed handle in search (display and search
  only, never identity)? Recommended: allow. It sits on `peopleByHandleAllowed` pending this.
- **D3 The `update_profiles_username` trigger.** Limit it to `profile_type='user'` (a migration), bundled
  with the audit's Table 4 schema migrations (the `nomination_shares` handle index, the `NOT NULL`
  `x_handle` columns) into the post-develop migration PR with the Storage migration? Recommended: yes.

## [S3][cleanup] `topics.nomination_id` still references the deprecated `podcast_nomination_votes` (2026-10-16)

What: the column is a foreign key to the deprecated table, so a topic cannot point at a
`nomination_signatures` pair. `services/topics` `createTopic` never sets it (a topic is keyed by its
show and speaker; no caller passed one) and no longer reads the deprecated table; old rows keep their
values and `listTopicsWithStats`' `nominationId` filter still reads them. Fix: a migration drops the FK
and the column once no reader filters on it (preview branch first). Files: `services/topics/writes.ts`,
`services/topics/reads.ts`, the `topics` table.

## [S3][cleanup] The suggest-topic dialog still revalidates its page (2026-10-16)

What: `app/_shared/lib/topicActions.ts` `suggestTopic` calls `revalidatePath(path)` in its `effects` so
the new row is in the list when the dialog closes, against actions.md §2 (nothing invalidates a cache).
Kept to avoid a visible regression in the sweep. Fix: show the fan's own new topic optimistically in the
Shape list (`useOptimistic`, as the comment and vote surfaces do) and drop the call. Files: that action,
`app/_shared/islands/dialogs/SuggestTopicDialog.tsx`, `app/_shared/sections/shape/*`.

## [S4][perf] The nav's markup is in the HTML twice on pages where its boundary resumes (2026-10-15)

What: `NavPlacement` reads the path behind `<Suspense>` (page.md §7), so on a page whose boundary is a resumed hole (`/`, measured) the full site nav is sent twice: once as the fallback and once in the hidden streamed div. Fix: keep the bar itself outside the Suspense and read only a placement marker inside it. Files: `app/(app)/_components/shell/islands/NavPlacement.tsx`.

## [S3][dx] The full jest run ends with a worker force-exit warning (2026-10-15)

`npx jest` passes but prints "A worker process has failed to exit gracefully and has been force
exited" (seen on `arch/pr19-final` with default workers, with and without the nominate
default-tab test; not with `--maxWorkers=2`). Some suite leaks a timer or handle;
`--detectOpenHandles` over the nominate suites finds none. Bisect by folder with
`--detectOpenHandles`, then `unref()` or clear the leak.

## [S4][gap] A hidden nomination's last traces outside its page (2026-10-15)

What: every public list and count leaves a hidden pair (`page_config.hidden`) out, the podcast,
speaker and fan pages and the onboarding grids included (docs/routes/browse-indexes.md); since the
sweep's P3 every activity feed (`discovery.listActivity`) leaves it out in SQL, X-less guests and
totals included. Not swept: the show's
topics and their count, a fan's vote totals and favourites, the home dashboard and
the `services/nominations` lists the admin tools and share-card data read (the retired
`/api/v2/podcasts/[id]/nominations` served them).

## [S2][refactor] Emails, notifications and jobs run on DB trigger → SQL function → edge function chains (2026-10-14)

What: side effects of user actions (emails, Slack, in-app notifications, image generation, enrichment) start in Postgres: a row trigger or `pg_cron` calls a SQL function, which `net.http_post`s a Supabase edge function, which calls Resend, Slack, the image generator or ops-runner. Logic is split across migrations (SQL) and Deno code, has no retries or status record, is hard to test, and fires on every write path (seeding and admin writes included). Decided direction (2026-10-14): one pipeline — the writer's `effects` call `services/opsRunner` `submitEffect` (registry `constants/effect_registry.ts`), and ops-runner's `side-effect` job owns the side effect (`background_jobs` record). Since 2026-10-30 the dead chains' triggers are dropped (`20261030100100`) and only the cron chains below are left. SQL functions and edge functions are kept by decision with `verify_jwt = true` except the 5 cron ones and `auth-send-email` ([supabase/functions/README.md](../supabase/functions/README.md)).

| # | Started by | SQL function | Edge function(s) | Does | Target |
|---|---|---|---|---|---|
| 1 | trigger on `nomination_signatures` | `call_nomination_signature_notifications` | `nomination-signatures-email-sender`, `nomination-signatures-slack-notifier`, `nomination-milestone-inapp-fanout` | vote email, Slack, in-app milestone fan-out | done 2026-10-30: every vote writer sends `vote.recorded` (`submitEffect` → ops-runner `side-effect` job); trigger dropped in `20261030110000` |
| 8 | trigger on `profiles` | `handle_x_profile_lookup` | `x-profile-fetcher` | X profile enrichment | done 2026-10-30: the `profile.xHandleSet` side effect; the pg_net call left `handle_x_profile_lookup` in `20261030110100` |
| 9 | triggers on `profiles` (insert/update) | `call_deep_login_email_sender_webhook` | `deep-login-email-sender` | deep-login welcome email | done 2026-10-30: `services/auth` `sendWelcomeEmail` in the sign-in actions' `after()`; triggers dropped in `20261030120000` |
| 10 | Supabase Auth hook | — | `auth-send-email` | sign-in OTP emails | done in code 2026-10-30: `services/auth` sends the sign-in code and the email change (`generateLink` + Resend). Owed: the engineer switches the Send Email hook off on staging, then prod, then `auth-send-email` gets `verify_jwt = true` ([deploy.md](../deploy.md) "Auth emails") |
| 14 | `pg_cron` | `send_share_reminder_batch` | `share-reminder-email-sender` | share reminder emails | ops-runner scheduled job; Linear BLD-2598 |
| 15 | `pg_cron` | `drain_pledge_communications` | `pledge-communications-drainer` | pledge emails queue | ops-runner scheduled job (pledge money internals unchanged); Linear BLD-2598 |
| 16 | `pg_cron` | `dispatch_milestone_events`, `dispatch_milestone_reconcile` | `milestone-dispatch` → ops-runner | milestone events | call ops-runner from the cron directly (drop the edge hop); Linear BLD-2598 |
| 17 | `pg_cron` | `generate_polls_batch` | `polls-generate-trigger` → ops-runner | daily polls | same as 16; Linear BLD-2598 |
| 18 | `pg_cron` | `sweep_episode_videos` | `episode-video-sweep-trigger` → `/api/v2/admin/episodes/sync-watched` | episode video sweep | ops-runner scheduled job (or Vercel cron); Linear BLD-2598 |

Fix: per chain, a service + ops-runner job, then drop the trigger in one migration (preview branch first); the SQL function and edge function stay. Files: `supabase/migrations/*`, `supabase/functions/*`, `services/opsRunner/`, `ops-runner/src/queue/jobs/`.

## [S3][perf] A cold instance still loads every Server Action's graph and whole service barrels (2026-10-21)

- **Eager chunks.** The nomination route's function reads 140 chunks (5.3 MB) at its first request; about
  1.6 MB is reached only through Server Actions (Elasticsearch + undici + apache-arrow via search,
  `services/spin`, Anthropic, OpenAI, linkedom). Loaded, not evaluated (a `require` in a factory still
  chunks eagerly); `await import()` inside the action's service moves a package to an async chunk
  (`services/search/client.ts` `getSearchClient` would turn async). Local cost ~30 of 141 ms of chunk
  loading; not measured on Vercel.
- **Barrels.** Turbopack evaluates every module a barrel re-exports: `@/services/nominations` is 142 files
  and 47 ms of the cold boot on Vercel for a page that calls a few of them. A `sideEffects` declaration
  or narrower barrels would let it drop the rest; neither tried.

## [S3][perf] A page's first wave is wider than the pool; after-response share resolutions still chain (2026-10-20)

- **Pool cap.** An uncached first visit to a nomination page starts 19–21 statements at once on a cold
  instance (10 page reads, the rest the root layout's site-wide shell reads: one statement since
  2026-10-21, 7 before, `layoutWaves.pglite.ts`), and the transaction pooler's pool is 10
  (`db/client.ts`), so the wave spills into a second. Options: raise the pool on 6543 (worst case
  Supavisor client slots = concurrent function instances × max; the engineer's call against the
  project's client limit), or fold more same-tier reads (catalysts + updates). Warm instances (shell
  cached) fit one wave.
- **ShareImageGate after the response.** `drawLater` resolves the nomination, podcast and speaker pages
  (`requestShareImages`); the speaker case is 3 statements in a chain (`findPerson` → node type → alias +
  CTA). Off the response path, but it holds pool connections: fold it into one statement as the
  nomination and podcast cases are (`services/shareCards/resolve.ts`; the podcast case is
  `podcastFactsColumns` since 2026-10-21).
- **One live statement, one live burst.** The nomination's live holes await only their own live parts
  (2026-10-21), but every part is one statement (`getNominationPageLive`), so the banner, the pulse,
  the vote card, the Hub, Supporters and Pledges reveal together when it lands. Splitting it (the
  counts, boost board and pledge activity apart from the supporter lists, pledge board and per-cause
  totals) adds a statement to a wave already over the pool; decide on each part's production cost
  (`EXPLAIN` at production volume). Route doc, Working notes, "Live parts".

## [S4][perf] The shell bundle aggregates `nomination_signatures` five times, one after another (2026-10-21)

What: the App Shell's one statement (`app/_shared/lib/shellReads.ts`, `getDiscoveryBundle`) runs its 7
parts serially, so its database time is their sum: 373 ms on PGlite at 40k signatures, vs 368 ms as 7
statements whose slowest took 71 ms (`EXPLAIN ANALYZE`, `scratchpad/fv/w/explain*.txt`). Five parts
each group the whole signature table (pairs, shows twice, people twice). It gates only the footer and the
root prefetch, and only on a cold instance's uncached render. Fix if it matters: one signature aggregate per
subject as a CTE the parts share, without a second copy of the ranking rules (services.md §4 rule 4).
Files: `services/discovery/rankings.ts`, `services/discovery/bundle.ts`.

## [S3][cleanup] Two signature-list cores, and lists still on two statements (2026-10-20)

What: the nomination page's supporters (`services/nominations` `supportersQuery`, snake_case, "Anonymous")
and `services/votes` `listSignatures` (camelCase, keyset cursor, "Supporter" fallback name) are two
cores of one rule (a pair's signatures, newest first, redacted); and lists outside the nomination page
still read rows and their count as two statements (`listSignatures`, the pledge and boost boards' list
reads, ...). Fix: one supporters builder in `services/votes` with both projections as mappers; move each
remaining list to the builder pattern (services playbook §4) when its page is next touched. Also
`NominationSubject` is the older name of `NominationIds` (same type): rename its callers and drop it.
Files: `services/nominations/sections.ts`, `services/votes/reads.ts`, `services/nominations/types.ts`.

## [S2][security] The Preview's `DATABASE_URL_POOLER` connects in plaintext (2026-10-21)

What: the Preview's pooler URL carries no `sslmode`, and node-postgres's default is no TLS (libpq's
would try TLS first), so every query and result crosses the internet unencrypted between Vercel (iad1)
and the pooler (us-west-1); the password itself goes through SCRAM. Measured read-only on a probe
deployment: no SSLRequest on any connection. Production's env is unknown to the agents. Fix (a setting,
the engineer's call with the lead's review): `?sslmode=require` on `DATABASE_URL_POOLER` in every
environment (`verify-full` with Supabase's CA for certificate checks). Cost, measured from iad1: two more
round trips per new connection (SSLRequest, then the TLS 1.3 handshake), 263 → 397 ms on a quiet
instance (+134 ms); Supavisor refuses direct TLS (`sslnegotiation=direct`: EPROTO), so the SSLRequest
round trip cannot be skipped, and TLS session resumption saves no round trip in TLS 1.3. Kept
connections (production) pay it once per instance. Files: `db/client.ts` (`libpqUrl`).

## [S3][security] The app's database roles are members of `postgres`, not least-privilege (2026-10-15, narrowed 2026-10-29)

What: the Next app (`dlogos_web`) and ops-runner (`dlogos_ops`) have their own roles and limits since
2026-10-29 (`20261029180000_app_database_roles.sql`), but both inherit everything `postgres` has: DDL, every
table, RLS skipped. Optional hardening: a smaller blast radius if a URL leaks or an injection bug ships.
Weighed against grants on every table and schema the triggers reach (`net`, `auth`, ...) and `BYPASSRLS`,
which only a superuser can grant on PG15. Fix, if wanted: replace the membership with those grants in a
migration the engineer approves. Files: `supabase/migrations/20261029180000_app_database_roles.sql`.

## [S1][security] Production's `POST /api/v2/podcasts` creates a podcast for anyone (2026-10-21)

What: on `main`, `pages/api/v2/podcasts/index.ts` `handleCreatePodcast` runs with no auth check, so
any caller can insert a podcast (and index it in search). develop is not affected: create moved to
`/api/v2/admin/podcasts`, admins only (`legacy/to-port/api/v2/admin/podcasts/index.ts`). No hotfix
by the engineer's call (2026-10-21); production is fixed when develop reaches `main`. Files:
`pages/api/v2/podcasts/index.ts` (main).

## [S3][test] The /admin pledge beneficiaries route's DB-error mappings have no test (2026-10-21)

What: the route's old 1,000-line suite tested the supabase-era service through the route (the
freeze's 409, the trigger's PLD01 → `organization_unavailable`, a bare P0001 not read as a freeze).
The route now calls `services/pledges/beneficiaryAdmin` on Drizzle, so its suite tests only the HTTP
shell; the PGlite suite (`services/__tests__/pglite/pledgeBeneficiary.pglite.ts`) covers the tiers
and the write, not those refusals. Fix: add the refusal cases to the PGlite suite. Files:
`services/pledges/beneficiaryAdmin.ts`, `__tests__/pages/api/v2/admin/pledges/beneficiaries/index.test.ts`.

## [S3][security] The admin metrics routes are public reads (2026-10-21)

What: `/api/v2/metrics`, `/metrics/nominations` and `/metrics/vote-share-summary` (served for /admin's
Metrics and KPIs tabs) use `withPublicReadApi`, as on `main`: anyone can read the aggregate counts.
Fix: gate them with `requireAdmin` (or port the tabs with `services/metrics`). Files:
`legacy/to-port/api/v2/metrics/*.ts`.

## [S2][gap] Port /admin, the prototypes and the metrics service (2026-10-13)

What: the Pages Router is off (PR 19). The Pages prototypes and their API routes wait, unbuilt, in
`legacy/to-port/`; `/prototypes` returns 404. Since 2026-10-20 `/admin` is mounted unported
(`app/(app)/admin/page.tsx` over `legacy/to-port/admin`, ~90 `pages/api/**` stubs over its routes,
deleted helpers restored in `admin-legacy/`; to-port README, "/admin is mounted"): usable, but
SWR/TanStack, supabase-js table reads and Pages API routes live on there, and two tools are
offline (Graphics, Share cards; badged in the tabs). Fix: port
`/admin` tab by tab to an App Router page over `services/admin` and Server Actions; extract
`services/metrics` (`queryPostHog` and the query builders from `legacy/to-port/api/v2/metrics`,
the nominations momentum and vote-share summary, dependencies as arguments) as part of the metrics
and KPI tabs, admin-gated; port the prototypes still wanted to `app/(app)/prototypes/` and delete the
rest. Bring each item's tests back from `legacy/to-port/__tests__/`. Files: `legacy/to-port/README.md`
(the full list), `legacy/to-port/admin/index.tsx`.

## [S3][perf] `use cache` entries live in each instance's memory (2026-10-15)

What: no `cacheHandlers` is configured, so a `use cache` entry exists only in the memory of the
Vercel instance that computed it. Every new instance (a cold start, a scale-out) recomputes the
deploy-tier rankings, the entity and content reads and the footer's reads on its first requests;
a stalled read then holds that request until the 3 s PostgREST deadline cuts it. Option:
`'use cache: remote'` (Vercel Runtime Cache) for the rankings, entities and footer reads. Cost:
billed per cache operation and a network hop on every hit, against today's free memory hit; worth
it only if cold-instance recomputes show in the read logs. Files: `next.config.js`,
`app/_shared/lib/discovery.ts`, `app/_shared/lib/pairEntities.ts`, `app/_shared/sections/siteFooter/loaders.ts`.

## [S3][cleanup] Packages and components only legacy/ reaches (2026-10-13)

What: after the Pages switch-off, `@tiptap/*` and `tiptap-markdown` (`components/nomination/MarkdownEditor.tsx`),
`react-confetti`, `@tanstack/react-virtual` and part of `swr`'s importers are imported only by
`components/` and `hooks/` files that no live code reaches (only `legacy/`, tests or stories do), so
they cannot be uninstalled without deleting or moving those files. Fix: when `/admin` and the
prototypes are ported, delete the components nothing live reaches (an import walk from `app/`,
`services/`, `lib/`, `scripts/`) and uninstall the packages that leaves unimported. Files:
`components/**`, `hooks/**`, `package.json`.

## [S3][refactor] CTA modals are legacy components owed an update (2026-10-13)

What: the call-to-action modals were copied from the Pages Router and kept as dialogs. How they
are updated (a page or step route each, like the nominate flow, or a rebuilt dialog) is not
decided yet. They are:

- Suggest topic: `app/_shared/islands/dialogs/SuggestTopicDialog.tsx` (wrapped by
  `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/dialogs/SuggestTopicDialog.tsx`)
  and the podcast page's own `app/(app)/podcasts/[slug]/_components/islands/dialogs/SuggestTopicDialog.tsx`.
- Video (the voice / video vote): `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/dialogs/VideoDialog.tsx`.
- Submit highlight: `app/_shared/islands/dialogs/SubmitHighlightDialog.tsx`, wrapped by the podcast
  and nomination pages' `islands/dialogs/SubmitHighlightDialog.tsx`.
- Champion Hub: `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/dialogs/ChampionHubDialog.tsx`.
- Claim: `app/_shared/islands/dialogs/ClaimDialog.tsx`, wrapped by
  `app/(app)/podcasts/[slug]/_components/islands/dialogs/ClaimDialog.tsx`.
- Suggest podcast, Suggest speaker: `app/_shared/sections/browse/islands/dialogs/SuggestPodcastDialog.tsx`,
  `SuggestSpeakerDialog.tsx`.

These stay dialogs: Share (`app/_shared/share/ContextShareDialog.tsx`, `RallyShareDialog.tsx`, the
podcast, episode and profile pages' `ShareDialog.tsx`, `PollShareDialog.tsx`), Sign in
(`app/_shared/auth/SignInDialog.tsx`, the pages' `AuthDialog.tsx`), Activity (the podcast and
nomination pages' `ActivityDialog.tsx`, `app/_shared/islands/dialogs/ActivityFeedDialog.tsx`), Voters
(`app/(app)/podcasts/[slug]/_components/islands/dialogs/VotersDialog.tsx`), Receipt and Revoke
(`app/(app)/pledges/_components/dialogs/ReceiptDialog.tsx`, `RevokeDialog.tsx`), Report
(`app/(app)/podcasts/[slug]/episodes/[episodeSlug]/_components/islands/dialogs/ReportCommentDialog.tsx`).
Fix: decide the update with `the lead`, then do it one modal per PR.

## [S3][ux] Some taps that wait show no progress bar (2026-10-10)

What: a link that unmounts on tap (a menu item that closes its menu) clears its report, so its
bar may not show. The SEO list on `/explore` is plain `<a>`s (full reload). (The `(standalone)`
pages got the bar on 2026-10-14: it is mounted once in the root layout.) Fix: keep the report
until the next commit. Files: `app/_shared/primitives/linkPending.tsx`.

## [S3][gap] The viewer and layout-shift rules are mostly review-enforced (2026-10-16)

What: page.md §5, §6a and the §18 checklist are build-enforced only for session reads
(`noServerSession.test.ts`, `staticPageRegistry.test.ts`), Suspense fallbacks and admin code. Nothing
fails on a client render that branches on `useAuthState` / `readAuthHint()` / `document.cookie`, on
`useViewer()` inside a detail page's slot island, or on a CLS regression: `npm run check:skeletons`
(geometry and CLS) needs a running server and is not in CI. Fix: the structural tests proposed in the
2026-10-16 docs PR, then `check:skeletons` on a preview in CI. Files: `app/_shared/__tests__/`,
`scripts/check-skeletons.mjs`.

## [S3][refactor] Browser-side async regions still swap on state, not Suspense (2026-10-13)

What: the rule is that anything asynchronous loads inside `<Suspense>` with its skeleton, in the
browser too (page.md §5). `ViewerSwap` (and any island with an `isLoading`/`pending` branch)
predates it: it starts its Server Action in an effect and swaps on state; so does `ViewerView` (since
2026-10-22 only on `/notifications`, page.md §6a: the pages that belong to one visitor read the viewer in
server holes).
Fix: a shared keyed promise cache + `use(promise)` under the region's Suspense, keeping the
pre-hydration `data-auth` CSS that shows the skeleton to a hinted signed-in visitor. Files:
`app/_shared/islands/viewer/ViewerSwap.tsx`, `ViewerView.tsx`.

## [S3][gap] A hidden nomination's preview cannot be checked on staging (2026-10-12)

What: no hidden pair exists on staging, so `loadHiddenNominationPreview` (an admin or the show's
manager sees a hidden page in place of its 404) is unit-typed but was not walked. Its `<head>` is
the 404's (title, `noindex`), acceptable for a hidden page. Fix: hide a staging pair, walk it as
an admin, a manager and a fan. Files: `app/(app)/podcasts/[slug]/guests/[xHandle]/not-found.tsx`.

## [S2][refactor] Admin service and ops-runner service replace the admin and ops-runner APIs (2026-10-12)

What: admin writes go through the generic admin write API and per-feature `/api/v2/admin/*`
routes, and seeding through `services/seeding` (Server Actions since 2026-10-15) → ops-runner HTTP. Target
([services.md §0](playbooks/services.md#0-services-own-the-business-logic)):
an **ops-runner service** in the app exposes seeding, admin operations and the other jobs as
functions (it decides in process vs ops-runner), and an **admin service** shared by ops-runner
and the app replaces the admin write API and the per-feature admin routes. Order: seeding
first, then admin writes, then the remaining admin routes. Files: `services/opsRunner/`,
`legacy/to-port/api/v2/admin/**` (offline until ported), `ops-runner/src/services/writes/`.

## [S3][perf] The browse indexes still resume per visit for their live counts (2026-10-16)

What: `/explore`, `/podcasts` and `/speakers` are `◐`: each card's count is a live hole
(`app/_shared/sections/browse/live.tsx`), so every visit runs a function, the page's RSC payload
arrives with that resume and the page cannot hydrate until it ends (the landing measured 1.9–2.7 s
on testnet before 2026-10-16). Fix: as the landing did (`docs/routes/home.md`, "First paint"), read
the counts in one content-tier read per page and drop the holes, which makes them `○` rebuilt every
5 minutes; needs the engineer's call on 5-minute-old counts. Files: those pages' sections, `live.tsx`.

## [S3][perf] Next's cached navigations are off (2026-10-10, turned off 2026-10-20)

What: Next 16.4's `experimental.cachedNavigations` (on by default with `cacheComponents`) rendered every
dynamic response twice and inlined the second render for the router's cache (`InitialRSCPayload.p`,
`spawnRuntimePrefetchWithFilledCaches`, `next/dist/server/app-render/app-render.js`). Turned off in
`next.config.js` (2026-10-20). Previews of `perf/nomination-data-path`, on → off, signed out, median of 7:
nomination (JRE × Saylor) 1,728 → 1,221 kB raw, 180 → 127 kB br, last boundary 1.78 → 1.34 s; podcast
2,217 → 1,449 / 208 → 132 kB; `/explore` 2,111 → 1,401 / 118 → 78 kB; RSC navigation 104 → 58 kB. Back,
a link back within and after 30 s, and a prefetched first visit: same requests and screens (`caching.md` §7).
Revisit when Next changes what it embeds (the static part only, or on demand) or a navigation needs it.
Before the switch, on the nomination page (helper G's payload diet, `docs/routes/nomination.md` "Payload"):
the embedded stream was 442 of 1,013 kB of the inline flight on the preview (JRE × Saylor) and 271 of 644 kB
on the local demo build, re-rendered and re-sent on every resume.

## [S3][perf] The shell's own payload on every page (2026-10-20)

What: measured on the nomination page (inline flight, both payloads, JRE × Saylor on the preview):
the footer sky's rider pool (`LazySky` `pool`, 26.5 kB a payload: every face and show it may rotate
in, though 14 show), the footer strip (~20 kB), and the signed-in mobile menu's rows (`MENU_ROW`,
the ghost button's ~370-character class string on ~15 rows, ~11 kB a payload; the sheet is closed
for nearly every visitor). Fix when the shell is next touched: the pool trimmed to what one visit
can rotate through (or read by the island when it starts), `MENU_ROW` as one CSS-module class, the
menu body mounted with the sheet. Left out of the nomination payload diet (shell scope).

## [S2][perf] Routes that still block before their shell (2026-10-06, updated 2026-10-22)

What: with Cache Components on, these routes still block before their shell: `/og`, and the `/d`
redirects' pages, which since 2026-10-22 run only when the proxy's read fails (the proxy answers
`/d/[alias]` and `/d/beyond-tomorrow*` with the 307 or a 404: `docs/routes/flow-pages.md`). Every other
route is `◐` or `○` (PRs 10 to 13; `staticPageRegistry.test.ts` keeps the `static` ones so;
`/pledges` and `/pledges/[id]/*` are `◐` since 2026-10-14).
`instant = false` is still exported by `/og`, the `/d` redirects and `/prototypes/speakers*` (the
two layouts no longer export it). PR 19 dropped it from the auth callbacks, `/password-login`, the
event pages and `/profiles/[slug]/edit` (frame first now); the 2026-10-14 pledges fit dropped it
from `/pledges/[id]/*`; the shell's `usePathname` islands (`NavDepthTracker`, `ReturnScroll`,
`NavPlacement`, `SidebarNav`) read the path behind `<Suspense>` since 2026-10-15. Fix: give the
routes named a frame first.

## [S3][cleanup] One `unstable_cache` left: the nominate teaser (2026-10-09, updated 2026-10-21)

What: `loadTeaserCached` in `app/(standalone)/nominate/_lib/data.ts` keeps `unstable_cache`
(10 min) over `listTeaserNominations` (`services/discovery`, Drizzle since the sweep's P3). Its only
reader is `BuiltPicker` since 2026-10-21 (the flow's picker and the landing hero, both deploy tier);
a nested `use cache` lifetime would have shortened the landing's. The dashboard and onboarding reads
moved to `use cache` + `cacheLife("content")` in PR 14. Fix: `use cache` + `cacheLife("deploy")`
through `nullOnFailure`.

## [S2][bug] App Router client quality audit: the P0 bugs (2026-09-30, updated 2026-10-14)

What: the audit's ranked list (`app-router-client-quality.md`, never written) left these P0 bugs:
the nomination `VoteForm` drops the comment and "display my name" on the email and signed-in
paths; `recoverVotedPart` answers for a client-supplied email and returns that voter's invite code;
`ContextSection` renders `marked` output unsanitized; the settings save can run on the anon client;
the OAuth callback builds an unescaped `.or()`; onboarding sends the claim email to PostHog. Weight:
`posthog-js/react` eager on every page (~52 kB gz), `/pledges` bundles server `crypto` (~137 kB gz),
`/spin` ships its pool twice (~90 kB gz). Fix: re-check each against today's files, P0s first.

## [S2][cleanup] Resend sync: deprecated and marked; removal pending (2026-10-09, updated 2026-10-12)

What: `constants/resend/`, `submitSupporterEvent`, ops-runner's `resend` route,
`resend-supporter-event` job, `services/resend/*` and `bootstrap-resend.ts` carry the
`DEPRECATED` header and `@deprecated` (PR 14); `app/**` fires no Resend event of its own. Still
calling it: the Stripe webhook and the pledge consent's money internals
(`services/pledges/affirmPledgeConsent`, reached by the consent route and the nominate flow's
consent action), and the Pages-only `nomination-shares` and signature-comment routes. `deploy.sh`
still runs `bootstrap-resend` on prod deploys. Kept: the `resend` package (the newsletter signup
stays on Resend by decision, 2026-10-12: an intentional server-side use in
`services/newsletter`) and `resend_segments`. Fix: its own PR removes the callers, job,
script, constants and the table (migration); the package stays. Since 2026-10-16 the job reads
`resend_segments` on Drizzle and builds the contact from a Drizzle port of
`build_supporter_resend_contact_properties` (`ops-runner/src/services/resend/supporterFacts.ts`,
parity-tested on PGlite; the SQL function stays, uncalled): both go with the sync.

## [S3][data] Stored `/api/v2/image-proxy?url=` values in image columns (2026-10-14)

What: the image proxy is retired (route in `legacy/pages-router/api/v2/`, 404s), but rows may still
hold proxied URLs in image columns (`podcasts.image_url`, `profiles.image_url`, organization logos,
share templates, …); the count was never taken (no read access to staging or prod from agents).
Every read unwraps them through `unwrapProxiedImage` (`lib/images/renderable.ts`), so they render;
the cost is one more branch on every image read. Fix: a data migration, approved by the engineer,
that rewrites each value to its `url` source; then the unwrap and its guard exception can go.

## [S4][data] Stored Wikimedia artwork URLs that cannot render (2026-10-15)

What: with the image proxy retired, Next's optimizer fetches Wikimedia directly with its own
User-Agent, and that works (staging, local `next start`: 3 spin-pool faces and 2 stored podcast
images answer 200 through `/_next/image`). Staging holds 21 `podcasts.image_url` values on
`upload.wikimedia.org` (none in profiles, episodes, catalysts, organizations, sponsors or
`page_config`); about half are `http://`, which `imageUrlOr` refuses (the banner shows), and a
non-standard thumbnail width (`…/240px-…svg.png`) now gets 400 from Wikimedia itself, proxy or not.
Wikimedia's UA policy asks for a contact address, so heavy traffic could start to 429. Fix: a data
pass, approved by the engineer, that rewrites `http://upload.wikimedia.org` to `https://` and dead
thumbnail widths to a standard one, or copies these images into our storage (also the fix if 429s
appear).

## [S3][dx] The App Router's guard allow-list (2026-10-09, updated 2026-10-12)

What: the `app/**` guards are errors since PR 14; `APP_ALLOW` in `eslint.config.mjs` lists who
may still break one. Since PR 16 the "owed" group is empty; what remains is the pledge engine's
frozen paths (its fetches, its RPC loaders, the `useQuickVote` gates; the per-pledge Stripe
screens' client cache went on 2026-10-14), the HTTP-only calls (search typeaheads, the unread-count poll, attachment
upload, sign-out) and the Admin Hub island, plus the moved Pages handlers (`app/api/**/handler.ts`).
Fix: the frozen group goes when the pledge engine is next worked on; the handlers as they are
replaced (features/api/tech-debt.md).

## [S3][cleanup] Client data libraries and deprecated routes: marked; removal pending (2026-10-12)

Viewer data among them (the favourite, notification and auth hooks, `utils/queryLocalCache`'s
persisted favourites): the App Router's viewer client data is `ViewerProvider` and the browser tier
(caching.md §11, "Browser caching", 2026-10-21); migrate or delete these, never extend them.

What: the 95 SWR/TanStack hooks in `hooks/` and `hooks/queries/`, the cache plumbing
(`lib/queryKeys`, `lib/queryConfig`, `utils/swrKeys`, `utils/queryLocalCache`), `legacy/pages-router/lib/load-topics`
and the 25 `deprecated` routes in [the route ledger](features/api/route-ledger.md) carry the
`DEPRECATED` header (PR 14). `swr` and `@tanstack/react-query` stay installed: `/admin`, the
prototypes and the Admin Hub island use them (`@tanstack/react-table`
was removed in PR 19, nothing imported it). Fix: one
removal PR per group once its Pages and admin callers are gone; rerun `npm run routes:ledger`.

## [S2][seo] App Router pages stream to crawlers on Next 16 (2026-09-24)

Suspense does what it should for browsers. Crawlers get the same out-of-order document.
Next 16 holds the response only for its `htmlLimitedBots` list, and only until metadata
resolves. Googlebot, GPTBot, ClaudeBot and PerplexityBot aren't treated as HTML-limited, so
they get the live stream. Measured on 16.3.6 against the Saylor/JRE nomination: Twitterbot
still received 20 of the 22 Suspense boundaries as `<template id="B:n">` fallbacks, with the
real HTML in `<div hidden id="S:n">` near the end and a `$RC` script to swap them. Googlebot
runs the script. No-JS AI crawlers and link unfurlers read skeletons in place and the
sections hidden at the bottom. The Next 14 finding ("bots get in-order HTML") no longer holds.
Not urgent while App Router is `noindex`; **must be fixed before cutover.** Recipe and
verification: [app-router-finalization.md F1](archive/2026-10-app-router-docs/app-router-finalization.md#f1-crawlers-get-in-order-html).

## [S2][bug] Error reporting removed with Sentry, copy left intact (2026-09-24)

Update 2026-10-16: server errors now have one chokepoint, `reportError` (`lib/errors/report.ts`), called
by `callService` and `toEnvelope`; it logs only. Wiring PostHog error tracking is one change inside it.

Sentry is gone (bundle cost: 168 KB of `chunks/8055`, a 48 KB CDN replay script, 122 KB
parsed in `legacy/to-port/_app`). The four error boundaries — `app/global-error.tsx`, the two App Router
route `error.tsx` files and `legacy/to-port/_error.tsx` — now `console.error` and nothing else.

Their copy still tells the user the team has been notified. That is a deliberate,
time-boxed inaccuracy: logging and monitoring are a planned follow-up. **Whatever replaces
Sentry must be wired into those four boundaries**, which is the moment the copy becomes
true again. If the follow-up is dropped instead, change the copy.

## [S2][perf] the share-section preview still shipped 4.97 MB of full-size cards (2026-09-17)

The Lighthouse run after #2205 had the Saylor nomination at **7,454 KiB, 5,504 KiB of it
images** — and **4,970 KiB of that was four files**: the nomination's admin-uploaded
share templates `c1..c4.jpg`, fetched from Supabase Storage at their original
1200×630 (1.33 / 1.72 / 1.76 / 0.16 MB) to paint a ~400px-wide box **~10,800px down the
page**.

#2205 attributed that 4.97 MB to `useEnsureShareImages` and gated it. The gate is right
and stays, but it was not the source. The source was `ShareImagePreview`, which renders
each custom slide through a raw `<img src={row.image_url}>` — and the request fires the
moment `/api/v2/.../share-templates` resolves (measured: API ends 5,696 ms, all four
images start 5,743 ms). `components/share/**` (now `legacy/pages-router/components/share/`) sat outside the three directories the
scoped ESLint rule covered, which is exactly how it survived the sweep that was measuring
the same page.

Two fixes, both in `ShareImagePreview`:

1. **`SlideImage`** splits the two kinds of slide. Tone/sponsored/boosted slides are
   `data:` URLs this component just drew into a canvas — they stay a plain `<img>`,
   because next/image cannot optimize a data URL and there is nothing to optimize. Custom
   slides are remote originals and now go through `next/image` with `fill`, a caller-supplied
   `sizes`, and `loading="lazy"`.
2. **The query key matched the SSR seed.** `HeroSection` passes `cacheKey: nomineeKey`
   (the slug); `ShareImagePreview` passed only `xHandle`, so the two were separate cache
   entries and the component refetched — a **2,994 ms** request — data
   `getServerSideProps` had already shipped. It now takes `slideCacheKey`, threaded from
   the page's `nomineeCacheKey`. Removing that fetch also removes what *gates* the images.

**And the wordmark, on every page.** `AppFooter` and `Navbar` each rendered
`/dLogos_full_text_{black,white}.svg` as two `<img>` toggled with `dark:hidden` /
`dark:block`. **`display:none` does not cancel an image request**, so both themes
downloaded: 66 kB each, ~98 kB gzipped per page load to show half of it. Both are now one
element with a `dark:`-switched `background-image`, which the browser only fetches when
the rule matches.

**Still owed (asset, not code).** Those wordmarks are 66 kB because each embeds the SAME
base64 **512×512 PNG** logomark (47 kB of the 66) behind 3.5 kB of vector text — rendered
at **107×32**. `public/dLogos_full_text_{black,white}.png` already exist at 360×108 /
~17.7 kB, which is >3× the painted size; pointing the brand config at those and going
through `next/image` would put the wordmark at ~3-4 kB. It is a brand-asset decision (the
text stops being vector), so it is not made here. `/dLogos_logo.svg` is 63 kB with the
same problem.

**The rule is now repo-wide.** `@next/next/no-img-element` is an **error** in
`.eslintrc.json`'s top-level `rules`, with two override blocks:

- `warn` for `components/admin/**`, `legacy/to-port/admin/**` and both `prototypes/**` trees —
  admin-gated or not shipped to visitors, and converting them is a sweep nobody is
  measuring.
- `off` for the files where a raw `<img>` is the correct answer, each for its own reason:
  `MetaPixel` (a tracking pixel *is* an `<img>`); `SourceBadge`, `HelpModal`, `Navbar`
  (same-origin SVG — next/image refuses SVG without `dangerouslyAllowSVG`);
  `SocialIcon` / `EditSocialLinksModal` / `V3Hero` (admin-supplied custom icon URL that
  may be an SVG); `ManageHostsModal`, `ManageSponsorsModal`, `ReplaceSpeakerPhotoModal`,
  `PodcastHeroV2`, `V3Hero` (`blob:` previews of a not-yet-uploaded `File`);
  `ShareMomentButton` (offscreen card captured to canvas — needs `crossOrigin` and a real
  420×630 box, so only its *source* is optimized, via the new `optimizedImageSrc`);
  `PhaseOnePledgeFlow` (every.org logos already sized at origin by
  `upsizeEveryOrgLogoUrl`); `NominationSupportersSection` (mux thumbnail already
  `?width=400&height=225`); `PollCard` and `Marks` (a `ref` callback reads
  `complete`/`naturalWidth` to catch a pre-hydration 404); `PodcastersView` (local fixed
  30px assets); `GuestShareTemplate` and `legacy/pages-router/share-images/lib/infographic/generator-og.tsx` (server-side
  OG renderers); `lib/blog/embedHtml.ts` (an HTML string, not JSX); `ShareImagePreview` (the
  `data:` branch above).

**New shared helper.** `optimizedImageSrc(url, width)` (now in `lib/images/renderable.ts`;
the proxy it corrected is retired): `getProxiedImageUrl` did not change a pixel, and the
optimizer is same-origin so canvas CORS comes free. `lib/share-templates/shared/loadImage.ts` already
did this inline; that is the one other place the pattern belongs.

## [S2][perf] `get_nomination_page_sections` returned whole tables for four lists (2026-09-17)

`topics`, `signatures` and `videos` were sliced (5 / 20 / 12). `media`, `links`,
`catalysts` and `updates` were `jsonb_agg`'d in full. Harmless while the rows had nowhere
to land; the headline cost once they did. An unbounded `media` slice is **one third-party
embed per row**, and one nomination carrying 38 of them mounted 30 react-tweet fetches,
2 Instagram iframes, 4 Facebook post iframes and 2 Reddit oEmbeds in a single pass —
roughly 1.5 MB of third-party JavaScript to render 1.4 kB of text.

Fixed in `20260917090000_nomination_page_sections_paginate_all.sql`: every list now has a
limit *and* a true total counted before the slice, so "show more" is reachable. Defaults
media 6, links 6, catalysts 8, updates 5, all overridable through `p_limits`. Guarded by
`legacy/pages-router/__tests__/podcasts/nominationSsrPagination.test.ts`, which reads the SQL and the
page source — the failure mode renders perfectly and only hurts nominations with enough
rows that nobody tests against.

**Still owed:** only `media` has a "show more" control and a seeded total. `links`,
`catalysts` and `updates` are capped with no way to reach page 2 from the UI. Today no
nomination is near those caps, but that is a fact about the data, not a design.
`useEmbeddedMedia` is also still SWR; the total rides a twelfth `enabled: false` bridge
query rather than a real one, matching the eleven already there.

## [S3][cleanup] Legacy docs outside the v2 layout (2026-10-09)

What: uppercase guides in `docs/` (`DATABASE.md`, `FRONTEND.md`, `API_REFERENCE.md`, …),
`docs/features/*.md` legacy pages and `docs/archive/superpowers/*` specs for shipped features. Fix: the
doc-moves PR archives or deletes them and folds anything current into feature docs.

## [S3][cleanup] Resend contact sync + email delegation (2026-06-24)

Deprecated and marked 2026-10-12 (see "Resend sync: deprecated and marked" above); the items below stand until the removal PR decides them.

Design: [`docs/archive/superpowers/specs/2026-06-24-resend-contact-sync-phase1-design.md`](archive/superpowers/specs/2026-06-24-resend-contact-sync-phase1-design.md)
(see its **Phasing & rollout** section). Phase 1 wired vote → contact + segments.
Phase 1.5 proved E2E on testnet + disabled the legacy vote email. **Phase 2 moved the
whole sync into ops-runner** (`ops-runner/src/services/resend/`; serial queue, throttle,
429-retry; `DEBUG_RESEND_SYNC` in worker env; `services/resend/` removed from Next app).
Runtime property-ensure was dropped — property definitions are owned solely by
`ops-runner/src/scripts/bootstrap-resend.ts`. Email is fully delegated to Resend.

- [ ] **SINGLE Resend workspace shared by testnet + prod — reconcile MUST match-by-name.**
  There is ONE Resend workspace (not separate testnet/prod workspaces); env isolation is via
  `DEBUG_RESEND_SYNC` only. But `resend_segments` is a **per-Supabase-DB** cache (staging vs
  prod are different DBs) and `ensureSegment` **blind-creates on a cache miss**. So running the
  current `provision-resend.ts` against a SECOND env's empty cache (e.g. prod) would create
  **duplicate** segments in the shared workspace (staging cache → segA; prod cache → segB, both
  "All Voters"). **Implication:** the Phase-2 deploy/reconcile must **resolve existing segments
  by name** (list workspace once → match → populate the prod cache with the SAME ids the manual
  testnet run already created) instead of blind-create. **DECISION: provisioning auto-runs on
  `main` ONLY (prod) — NOT on `develop`.** One workspace → a develop run would just duplicate
  segments and needlessly populate staging's `resend_segments`; testnet/staging is provisioned
  **manually** (run `provision-resend.ts` locally) when debugging. **Until the by-name reconcile
  exists, do NOT run `provision-resend.ts` against the prod Supabase cache** (it would create a
  2nd copy of the segments the testnet run already made in the shared workspace). Phase 1.5
  testnet E2E is unaffected (staging cache already populated).
- [ ] **Phase 1.5 — E2E proof (do before disabling any email).** Run a temporary one-off
  script that creates the properties + global segments (manual dry-run of the future deploy
  step). Set up **one Resend automation + one email template** (styled distinctly so it's
  identifiably "from Resend") triggered by `campaign.voted`. Validate vote → contact →
  segments → automation → email; polish. The legacy `nomination-signatures-email-sender`
  stays live throughout 1.5 (both emails fire on testnet — that's the point of the distinct
  template). **Only after E2E passes** do the email-disable below.

- [x] **[DONE Phase 2] Move the whole sync into ops-runner.** Sync now runs in
  `ops-runner/src/services/resend/` (serial queue, ≈4 req/s throttle, 429-retry). The Next
  API fires-and-forgets via `submitSupporterEvent`; `services/resend/` removed from Next app.
  `DEBUG_RESEND_SYNC` lives in the worker droplet env. Runtime property-ensure dropped —
  definitions owned solely by `bootstrap-resend.ts`.
- [x] **[DONE Phase 3] Provisioning auto-runs on prod ops-runner deploy.** `deploy.sh` runs
  `bootstrap-resend` (best-effort, non-fatal) after PM2 reload on every merge to `main` — so the
  registry self-provisions without a separate GitHub Actions step. Staging is NOT auto-provisioned
  (single shared Resend workspace; run manually for testnet). Registry-validation test
  (`ops-runner/src/__tests__/resendRegistry.test.ts`) is gated by the existing `ci-ops-runner.yml`
  (`constants/**` filter already covers `constants/resend`); no new workflow.
- [ ] **[DEFERRED] Full paginated by-name reconcile.** The current `bootstrap-resend` creates-if-missing
  from the registry but does not paginate `segments.list` to deduplicate across the whole workspace.
  Accepted trade-off: segments are **cache-first** (our `resend_segments` DB is the source of truth),
  and cold-cache dups are rare (only on a deploy race or manually created duplicates). Revisit if
  cold-cache dups become a problem at scale.
- [ ] **[DEFERRED] Dynamic per-nomination segment drift reconcile.** Per-nomination segments
  (`Campaign Voters — <podcast> / <nominee>`) are created on first contact write (cache-miss →
  create) rather than pre-provisioned or reconciled in bulk. Drift (lost `resend_segments` row,
  deleted Resend segment) is repairable by re-writing a contact for that nomination. A full
  drift-reconcile pass is deferred until needed at scale.
- [ ] **Remaining events — one phase each.** After Phase 1.5, wire the other events in their
  own branches/phases (commenting, then boosting, then sharing, question, topic, newsletter,
  milestone). Each is a registry entry + wiring at that action's API + any new segments/properties
  + **that event's base automation + email template added to the registry** (so the add-missing
  deploy check provisions them for the marketing/outreach team). Same PR-to-`develop` → merge →
  pull → next-phase flow.
- [ ] **Cover non-API vote paths.** Phase 1 only syncs votes through the signature API. Votes
  added via admin imports, bulk/migration backfills, and `x`/`google` source rows are not synced
  — cover them later (a backfill pass and/or a DB-trigger path).
- [x] **[DONE — Phase 4 Foundation + linear update] `supporter_type` with pure linear precedence.**
  Derived from DB via the enricher RPC (`build_supporter_resend_contact_properties`) +
  `deriveSupporterType(counts)`. Pure linear ranking (highest first):
  `booster > question_asker > topic_suggester > commenter > sharer > voter > newsletter_subscriber`.
  The `high_intent_supporter` value was removed — multi-action contacts now resolve to the highest
  action in the linear chain. "High Intent Supporters" remains as a **segment** (not a type value).
  Monotonic: counts only grow from DB, so a later lower-ranked action can never downgrade.
- [x] **[DONE — Phase 4 Foundation] Numeric `total_*` rollups.** All six counts
  (`total_votes`/`total_boosts`/`total_shares`/`total_comments`/`total_questions`/`total_topics_suggested`)
  computed from DB via the enricher RPC and written on every event. No per-event increment needed.
- [ ] **Minor — RPC topic counts have no email fallback.** `build_supporter_resend_contact_properties`
  counts `total_questions`/`total_topics_suggested` by `creator_id` (profile-based). Topics require an
  authed `creator_id` (no anonymous path exists), so the missing-email case doesn't arise in practice.
  Noted for schema symmetry with other count columns.
- [ ] **Minor — RPC efficiency.** The RPC uses repeated CTE subqueries (`prof`/`acts`) with no
  `lower(email)` functional index. Acceptable at the ≈4 req/s serial volume; deferred as
  premature optimization. Revisit if Resend sync volume grows significantly.
- [ ] **Admin-features testnet debug flag.** Add a dedicated env (mirroring
  `DEBUG_RESEND_SYNC`) that gates **admin features such as seeding and admin actions on
  testnet** — disabled by default, active only when set `"true"`. Keeps testnet from running
  real admin/seeding side-effects unless explicitly enabled.
- [x] **[DONE] Stop the legacy email-on-vote.** Migration
  `20260625120000_drop_nomination_signatures_email.sql` recreates the CURRENT
  `call_nomination_signature_notifications()` (from `20260610100015`, reads `profiles`) minus the
  `nomination-signatures-email-sender` `net.http_post` (Slack + both in-app paths kept). Also
  `enabled = false` in `config.toml` so it isn't redeployed.
- [ ] **Fully remove the disabled `nomination-signatures-email-sender` edge function.** The migration
  stops the call and config.toml stops redeploys, but the **already-deployed** function still exists
  on staging+prod. **Ops:** run `supabase functions delete nomination-signatures-email-sender` on
  both, then delete `supabase/functions/nomination-signatures-email-sender/` from the repo. (Deferred
  until the Resend automation path is confirmed live in prod.)
- [ ] **Move Slack notifiers to ops-runner.** The `nomination_signatures` Slack notifier(s)
  (and the other Supabase edge-function Slack notifiers) should move to ops-runner, the
  designated notifications tier, rather than living as edge functions.
- [ ] **Remove ops-runner email stub.** `ops-runner/src/services/email.ts` is a no-op stub;
  email is delegated to Resend. Remove it and confirm no remaining imports.
- [x] **[DONE — question.asked + topic.suggested PR] Newsletter sub-phase must relax the ops-runner route `validate()`.** `validate()` no longer requires `payload.guest` / `payload.podcast` (both optional); the worker filters null dynamic segments. `newsletter.subscribed` (the remaining guest/podcast-less event) now has the relaxed contract it needs.
- [ ] **`topic.suggested`/`question.asked` ignore legacy `nomination_id` context.** The topics-route fire derives campaign context only from `topics.podcast_id` (→ podcast) + `topics.speaker_x_handle` (→ guest); `nomination_id` is ignored because the current client never sets it (always null). `CreateTopicSchema` still *accepts* `nomination_id`, so a topic created with ONLY `nomination_id` (a legacy/admin/bulk path) would fire globals-only and drop the guest/podcast/campaign segments. Acceptable best-effort today; if `nomination_id`-only topics ever appear, resolve it → its guest/podcast (note: `nomination_id` FKs the deprecated `podcast_nomination_votes`).
- [ ] **Newsletter gating — decided: single env gate, no bypass.** The `alwaysOn` per-event gate-bypass was removed; `newsletter.subscribed`, once wired, syncs through the same `recordSupporterEvent` pipeline gated solely by `DEBUG_RESEND_SYNC` like every other event — no special-casing. For now we deliberately **close off only the ops-runner Resend writes through that env gate**, which is enough to stop the *worker* path from polluting the shared workspace from testnet. The remaining gap is the Next-side direct call below.
- [ ] **Newsletter segment backfill gap.** The `newsletter.subscribed` trigger fires only on a
  *new* subscribe (the `resend.contacts.create` call returns a contact id, not "already exists").
  Contacts already in the Art-of-Dialogos audience before this shipped — and re-subscribers
  hitting "already exists" — are **not** added to the `Newsletter Subscribers` segment until a
  one-shot backfill runs. Acceptable for now; fold into the planned prod backfill.
- [ ] **The subscription path talks to Resend DIRECTLY (ungated, Next-side), bypassing the env gate.**
  `legacy/to-port/api/v2/newsletter/subscribe.ts` creates a Resend contact on every subscribe via the Next app's
  own `RESEND_API_KEY` — regardless of env, so testnet/preview subscribes land real contacts in the
  shared workspace. It can't read `DEBUG_RESEND_SYNC` (that flag lives in the worker/droplet env, not
  Next). **Left as-is for now by decision** — for now we only close off Resend in ops-runner through the
  env gate; this Next-side direct call is the known remaining pollution risk. (The `newsletter.subscribed`
  event IS now wired — a **gated** trigger was added *alongside* this untouched direct call, by decision —
  so this entry is specifically about retiring the direct call, not about wiring the event.) *Fix in the
  final prod-backfill / `WORKER_API_KEY`→`OPS_RUNNER_API_KEY` phase:* reroute it through the gated ops-runner
  pipeline (the `recordSupporterEvent` path → same `DEBUG_RESEND_SYNC` gate, global-contacts +
  `Newsletter Subscribers` segment), delete the ungated direct call (it hardcodes the "Art of Dialogos"
  audience id), and bring the route onto the
  `{success, data, message, error}` envelope.
- [ ] **Comment-edit PUT route — pre-existing authorization hole (now carries a Resend side-effect).**
  `legacy/to-port/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment.ts` (PUT) gates
  on an **RLS read** with the request-scoped client, but `nomination_signatures` has a SELECT policy
  `Public read access for public signatures USING (is_public = true)` — so any `is_public=true`
  signature is world-readable and the read-gate passes for rows the caller does **not** own. The
  actual update then uses `createBackendServiceRoleClient()` (service-role, **bypasses RLS**) scoped
  only by `signatureId`, so the `Users can update their own signatures` policy never applies. Net: an
  authenticated user can **edit the comment on anyone's public signature** — and the in-file comment
  falsely claims "commenters can only see/update their own row." Pre-existing comment-vandalism bug.
  As of the `comment.added` PR this PUT also fires a Resend `comment.added` event keyed on the
  **signature owner's** `email`, so a non-owner edit triggers a contact upsert + "thanks for
  commenting" automation to that owner (no data leak — the email goes to the legitimate owner — but
  unwanted email + vandalism). **Fix:** add an explicit owner-or-admin check before the PUT update
  (requester profile `= signer_id`, or `isDLogosEmail`), matching the DELETE branch's admin gate;
  that both closes the edit hole and gates the Resend side-effect. (Shipped as-is by decision; tracked
  here for a dedicated auth-hardening pass.)

## [S3][gap] X-vote import — original post date (BLD-2206, BLD-2464) (undated)

The supporters table renders `nomination_signatures.created_at`. All X-vote import
paths now route the post date through one shared parser (`utils/xPostDate.ts`:
`normalizeXPostDate` / `pickXPostDate` / `dateFromTweetId`) and the import
(`services/votes/import.ts`: the Snowflake-decoded tweet-ID date, else the provided timestamp).

BLD-2464 ("Just now" instead of the original tweet time) closed the main gap for any
vote with a `reply_url`/tweet URL: `dateFromTweetId` decodes the post date directly
from the tweet's own Snowflake ID, with no X API call, so it no longer depends on
`X_BEARER_TOKEN` being configured or the X API not being rate-limited (429). This also
fixes it transparently for the single-vote admin UIs (`AddVotesForNomination`,
`AddVoterFromTweetDialog`), which route through the same `add-voters.ts` →
`createVotesBatch` path and already supplied a `tweetId`.

Residual gap:

- [ ] **A vote with no tweet URL at all still needs a CSV `timestamp`.** Votes added
  via `voter_handles` only (no `reply_url`) or the "Vote as dLogos" toggle have no
  tweet ID to decode a date from, so they still fall back to a caller-provided
  timestamp or the DB default (NOW()). The CSV dialog already requires a valid
  timestamp for such rows (see `AddVoterFromCSVDialog.tsx`'s
  `votesWithoutTweetUrls` validation); `importVotes` (`services/votes/import.ts`, behind
  `/api/v2/external/upload-votes`) has no equivalent requirement.
- [ ] **The vote import doesn't seed `comment` from `full_reply_text`.**
  The column is parsed into `CSVRow` but never passed as `tweetText`, so scraped
  reply bodies don't reach the supporters table (add-voters does seed comment). —
  `services/votes/import.ts` (`comment: null`).

## [S3][cleanup] The sweep's P3 leftovers: search shims, parked callers (2026-10-16)

What: (1) `services/elasticsearchClient.ts` and `services/elasticsearchService.ts` are re-export shims of
`services/search` (`client.ts`, `elasticsearch.ts`) kept for P4's files until they call
`search.indexSpeaker` / `indexPerson`; delete them when nothing imports them. (2) Parked code calls routes P3 retired: `components/footer/useFooterNominations.ts`,
`hooks/useKOLs.ts`, `hooks/queries/useSearchEmptyState.ts`, `components/podcast/nominate/VoteStepContent.tsx`
(`/api/v2/kols`), `hooks/usePodcastActivity.ts` (`/api/v2/podcasts/[id]/activity`) and
`lib/nominate/commit.ts` + `prototypes/nominate/components/webSearch.ts` (`/api/v2/profiles/from-web-search`);
only parked pages and prototypes reach them. (3) `prototypes/spin/research/*` keep frozen copies of the
old HTTP pipeline for `buildPool.ts`, the offline pool builder: they read production on purpose
(`PROD_BASE`, GETs only), since the committed pool (`spinData.json`) carries production ids. The app's
Spin research (`services/spin`) reads the local database only. (4) `/api/v2/podcasts` answers `?search=` only: its list modes
went with P3, so `scripts/podcasters/snapshot-wall.mjs` (`?sort_by=`) needs `discovery.listPodcastsByVotes`
through a script runner. (5) Spin generation indexes a minted person inline (`await indexPerson`),
since it runs off any request path. Fix: delete with the parked tree.

## [S3][cleanup] PR 16's services on supabase-js, and the calls it left (2026-10-12)

What: the services PR 16 extracted from route handlers keep the handlers' Supabase code (transcript, inviter,
the signature list, campaigns, podcast and speaker favourites, autoseed, `services/spin/lookup`'s
fallback) (`services/notifications` moved to Drizzle in the sweep, 2026-10-16; the profile page reads the campaigns
through `speakerCampaignsQuery`, one statement, since 2026-10-21); `webPeople`'s mint still `fetch`es its route (the favourites stars run
their services in process since PR 19; plain feedback since 2026-10-15). Fix:
Drizzle ports, one money-flag reader, and Server Actions over the existing services.

## [S4][perf] The profile's board and money statements are read for a fan (2026-10-21, updated 2026-10-22)

What: since 2026-10-22 the content and play statements read only the rendered view's parts and the shown
speaker sections (`services/profiles/layout.ts`, the view and layout rules written in SQL beside their
TypeScript, kept equal by `profileLayout.pglite.ts`). The board and money statements are still read on a
fan's page (index lookups that find nothing): guarding them by the view would key the board by the view too
(a `?v=speaker` reads its own), for little database time. Fix, if it shows: `profileRefWhen` on both, keyed
by `ProfileViewScope` as the content statement is. Files: `services/profiles/page.ts`,
`app/(app)/profiles/[slug]/_lib/loaders/page.ts`.

## [S3][perf] /spin and /swipe are static shells but are not prefetched (2026-10-12)

What: since PR 16 both read nothing per request (the pool and the deck are content-tier reads), yet
`PAGE_CLASSES` still marks them `flow` with `prefetch: false` ("a per-visit draw"). Fix: measure a
prefetched tap from the sidebar, then class them `static` if the prefetch is a CDN hit. Files:
`app/_shared/lib/routes.ts`.

## [S3][perf] Stripe.js loads eagerly on the legacy pledge surfaces (2026-09-22, updated 2026-10-14)

What: `components/podcast/pledging/PhaseOnePledgeFlow.tsx` and the parked
`legacy/pages-router/pages/pledges/[id]/{complete,update-card}.tsx` and
`legacy/pages-router/prototypes/nominate/components/NominateFlow.tsx` import `@stripe/stripe-js`
(not `/pure`), which injects ~250 KB on import. The App Router's pledge and boost steps and
`/pledges/[id]/*` use `/pure`. Fix: switch each to `@stripe/stripe-js/pure` when it is ported, or
delete it with its parked page.

## [S3][perf] A prefetched page preloads its stylesheets, and Chrome warns on every page (2026-10-14)

What: `SiteLink` prefetches every static page in view (rule 9); Next's RSC render of each prefetched
route calls `preloadStyle` for its CSS (`render-css-resource.js`), so the browser preloads stylesheets
the current page never applies and warns "preloaded using link preload but not used" 3 s after load.
Measured on `next start`: every persona page, `/explore` and `/faq` preload `/`'s three files (landing,
nominate, hero-vote modules, ~200 kB raw); `/links` preloads the five persona pages' CSS; blocking the
prefetch requests removes every warning (lazy islands add none: their CSS is the page's own). Fix
(decision needed, rule 9 mechanics): prefetch after the browser's unused-preload check, drop `/` from
in-view prefetch, or slim `/`'s CSS. Files: `app/_shared/primitives/SiteLink.tsx`, `app/_shared/lib/routes.ts`.

## [S3][perf] The footer constellation's pool is 27 kB of every page's payload (2026-10-14)

What: `loadSkyPool` sends 48 riders, each with the optimizer's `src` and a two-entry `srcSet`, as a
prop of `LazySky` (one 27 kB flight row per payload, two on a resumed page). Fix: send the raw URLs
and build `src`/`srcSet` in `Riders` with `getImageProps`, or cap the pool nearer the 14 seats.
Files: `app/_shared/sections/siteFooter/loaders.ts`, `skyPool.ts`, `islands/Riders.tsx`.

## [S3][dx] `experimental.globalNotFound` carries the site 404 (2026-10-14)

What: unmatched URLs render `app/global-not-found.tsx`, an experimental Next flag (16.3.6). Why it
matters: a Next upgrade can change or drop it. Fix: on each Next upgrade, request an unmatched URL
(404, shell, `noindex`) and check `/terms`' flight carries one footer. Files: `next.config.js`,
`app/global-not-found.tsx`.

## [S4][dx] A 404 from `generateMetadata` can log React #419 in the browser (2026-10-15)

What: a detail page's `generateMetadata` calls `notFound()` so an HTML-limited bot gets a real 404.
For a browser the shell has already streamed, so Next's metadata outlet boundary is client-rendered
and React may report #419 (#441 in a navigation's payload). Harmless and explained in
[page.md](playbooks/page.md) §10: the 404 view, title and `noindex` are right; it is console noise
that an error reporter would collect. Fix when one is wired: `notFound()` only for an HTML-limited
bot (the `htmlLimitedBots` regex in one module shared with `next.config.js`, the user agent listed
in `serverSessionExceptions.ts`), `NOT_FOUND_METADATA` for a browser, whose body already 404s.
Files: the detail routes' `page.tsx`.
