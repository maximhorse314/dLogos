# API route ledger

Every API route, the code that calls it and its status. Every served route is an App Router route
handler under `app/api/**`, except the mounted `/admin`'s: one-line `pages/api/**` stubs over
`legacy/`, not in this table (`legacy/to-port/README.md`, "/admin is mounted"; each call /admin makes
is checked for a route that answers its method by `__tests__/app/admin/adminApiCoverage.test.ts`).
Its podcast writes are `/api/v2/admin/podcasts` (POST, PATCH); `/api/v2/podcasts` below is the
public GET-only typeahead. CLAUDE.md §3 rule 14 says which routes may exist; this ledger says which
do, and why. The table is generated:
`npm run routes:ledger` rewrites it from the code (`scripts/route-ledger.mjs`); `-- --legacy` adds
the unserved routes in `legacy/to-port/api/` and `legacy/pages-router/api/`. Run it in any PR that
adds, removes or repoints a call to a route, and commit the result.

## How callers are found

- Every string literal and template in `app/`, `components/`, `hooks/`, `lib/`, `services/`,
  `utils/`, `prototypes/`, `legacy/`, `ops-runner/src/`, `worker/`, `supabase/functions/` and
  `scripts/` that names `/api/…` is resolved the way Next resolves a URL (static segments beat
  dynamic ones). `` `${BASE}/x` `` with a `/api/…` constant `BASE` in the same file counts.
- A file counts only through what imports it: **app** (reached from `app/**` outside `app/api`,
  `proxy.ts` or `next.config.js`), **route** (another `app/api` route), **worker** (ops-runner,
  worker, Supabase functions, scripts), and the unserved tiers, which keep no route alive:
  **admin** (`legacy/to-port/admin/**`, `_app`), **prototype** (`legacy/to-port/prototypes/**`),
  **to-port** (`legacy/to-port/api/**`) and **legacy** (`legacy/pages-router/**`). Comments,
  tests, mocks, type imports of a route's module and files nothing imports are not callers.
- URLs assembled by a helper from a variable segment (`nomineePath(ctx, path)`,
  `catalystResearchUrl`) are listed in `EXTRA_CALLERS` in the script.
- Outside callers named in docs are fixed in `KEEP`: the Mux and n8n webhooks, the partner API,
  the orchestrator (`PRODUCT_API_KEY`), the external vote import, the blog agent
  (`/api/v2/blog/posts`), the episode sweep cron, crawlers (sitemaps, `llms-full.txt`;
  `/api/sitemap-campaigns.xml` was retired on 2026-10-13 and 404s). Stripe's webhook is `keep`.
  The Admin Hub's custom-image upload is `keep` although the app calls it
  (`/api/v2/admin/hub/uploads/[slot]`), a multipart file of up to 5 MB, over the 1 MB body a
  Server Action takes unless the limit is raised for every action.
- Supabase never calls a route from SQL: no `net.http_post` in `supabase/migrations` targets
  `/api/` (checked again 2026-10-13); the only Supabase caller is the
  `episode-video-sweep-trigger` function (`/api/v2/admin/episodes/sync-watched`, served).

## Statuses

| Status | Meaning | What happens to it |
|---|---|---|
| `app` | Called by live code: App Router code (a Server Action through `callOwnApi`, an island's `fetch`, a hook or lib module `app/**` imports, the Admin Hub island), another route or a worker | Replaced by a service + Server Action route by route; the `fetch` calls `app/**` still makes are the commented allow-list in `eslint.config.mjs` |
| `keep` | HTTP-only by nature: webhooks, partner and orchestrator APIs, auth, cron, crawlers, the demo reset, the blog agent, the hub's multipart custom-image upload | Stays HTTP, as an `app/api` route handler |
| `to-port` | Called only from `legacy/to-port/` (the admin, the prototypes) | Moved to `legacy/to-port/api/` (unserved) until its caller is ported; the one served exception says why in its Note |
| `legacy-only` | Called only from `legacy/pages-router/` | Retired to `legacy/pages-router/api/` |
| `deprecated` | No caller at all | Kept, marked with the `DEPRECATED (architecture v2, <date>)` header, never called from `app/**`; deleted in its own PR |

## Routers

Every served route is an App Router route handler at its original URL with its original contract
(PR 15): its Pages handler moved verbatim to `app/api/<path>/handler.ts` behind `pagesRoute`, or was
rewritten natively (`dev/reset`, `generate-jwt`; `verify-password` and `v2/auth` retired since to Server Actions, `legacy/app-router/api/`);
[playbook](playbook.md#route-handlers). Since 2026-10-13 (PR 19) the Pages Router is off: the
admin's `/api/v2/admin/**` routes, `/api/v2/metrics/**`, the prototypes' routes and the 21 `app/api`
routes only they called wait in `legacy/to-port/api/` (its README lists all 148 with what they do
and who calls them); the retired routes are in `legacy/pages-router/api/`. Before any route went
offline its outside callers were checked (the list under "How callers are found", `vercel.json`
(no crons), workflows, emails and share links): none calls a route in `legacy/`.

The Admin Hub on App Router pages reads and writes through Server Actions over its feature services
(`services/admin`, `services/milestones`, `services/shareLinks`, `services/podcastHosts`,
`services/appConfig`, `services/seeding` (prompts included), `services/episodes` (featured)). The 18
admin routes PR 18 had moved verbatim to `app/api` (hub overview, cards, carousel, share-overrides,
links, host-profile, milestones, milestone-override, post, posts/[id]/mark-posted, posts/[id]/retry;
seed, manage, ai-prompts, ai-prompts/[key], podcast-candidates, share-card-cta,
podcasts/[id]/featured-episodes) were retired to `legacy/pages-router/api/v2/admin/` on 2026-10-15,
their tests moved to the services; no outside caller named any of them (workflows, Supabase
functions and migrations, ops-runner, worker, `vercel.json` checked). The hub's upload stays
served (`keep`). The `/admin` mount's routes went to `legacy/to-port/`. No judgement call stays served.
`/api/v2/podcasts/[id]/guests/[xHandle]/sponsor` went to `legacy/to-port/` once its type moved to
`services/nominations/types.ts`. The seven frozen pledge routes `hooks/usePledges.ts` and
`hooks/usePodcastPledge.ts` name went to `legacy/to-port/api/` on 2026-10-14, once the per-pledge
screens read through Server Actions and no App Router code imported those hooks.
The pledge engine was unfrozen on 2026-10-16 (Architecture revision): its last five routes with a
live caller, `pledges/[id]/{retry,update-card}` and `podcasts/[id]/{boost-history,boost-summary,pledge-leaderboard}`,
went to `legacy/app-router/api/` with their HTTP tests, their callers on Server Actions over
`services/pledges` / `services/boosts` (docs/features/pledging/drizzle-migration.md §5); the `frozen`
status is gone and the Stripe webhook is `keep`.
`/api/v2/image-proxy` went to `legacy/pages-router/api/v2/image-proxy.ts` on 2026-10-14 (it 404s):
it fetched any URL (no host allowlist) and nothing mints a proxied URL any more; old stored
`?url=` values are unwrapped on read (`unwrapProxiedImage`, `lib/images/renderable.ts`). Its outside
callers were checked first: none (no workflow, Supabase function, ops-runner or worker names it).
The `GET` of `/api/v2/episodes/[id]/comments` was retired on 2026-10-14 to
`legacy/pages-router/api/v2/episodes/[id]/comments.ts`: only the retired Pages episode page read it
(`hooks/useEpisodeComments.ts`); the App Router page reads the discussion directly. The route stays
served for its `POST` (the composer's Server Action) and answers `GET` with 405.
On 2026-10-15 four island routes were replaced by Server Actions over their services and retired
(they 404): `/api/v2/notifications/[id]` to `legacy/pages-router/api/` (the inbox's
`markInboxRowRead`), and `/api/v2/feedbacks` (the shell's `sendFeedback`),
`/api/v2/nominations/hottest` (`loadSearchTrending`, `loadAhaDeck`) and
`/api/v2/nominations/recommended` (`loadAhaDeck`) to `legacy/to-port/api/`, where the prototypes'
callers still name them. Their outside callers were checked first: none (no workflow, Supabase
function, ops-runner, worker, script, `vercel.json` or email names them). `GET /api/v2/notifications`
stays served for the shell bell's unread-count poll (HTTP by design, eslint `APP_ALLOW`); its handler
calls `services/notifications`, as the inbox's actions do.

Deprecated code everywhere (routes, Resend, the client-library hooks, dead
loaders) carries the same one-line header and a `@deprecated` JSDoc on its exports; the ESLint
guards keep `app/**` off it ([playbook](playbook.md#deprecation-ledger)).

## Routes

<!-- ledger:begin -->
33 routes: 8 app · 25 keep · 0 to-port · 0 legacy-only · 0 deprecated. Served (app/api): 33.

| Route | Router | Status | Callers | Note |
|---|---|---|---|---|
| `/api/dev/reset` | app | keep | none | demo-mode reset (docs/features/demo-mode) |
| `/api/llms-full.txt` | app | keep | none | AI crawlers (public/llms.txt, robots.txt) |
| `/api/sitemap-blog.xml` | app | keep | app: `next.config.js` | crawlers (next.config.js rewrite) |
| `/api/sitemap-episodes.xml` | app | keep | app: `next.config.js` | crawlers (next.config.js rewrite) |
| `/api/sitemap-guests.xml` | app | keep | app: `next.config.js` | crawlers (next.config.js rewrite) |
| `/api/sitemap-podcasts.xml` | app | keep | app: `next.config.js` | crawlers (next.config.js rewrite) |
| `/api/sitemap-speakers.xml` | app | keep | app: `next.config.js` | crawlers (next.config.js rewrite) |
| `/api/sitemap-static.xml` | app | keep | app: `next.config.js` | crawlers (next.config.js rewrite) |
| `/api/sitemap.xml` | app | keep | app: `next.config.js` | crawlers (next.config.js rewrite) |
| `/api/v2/admin/episodes/sync-watched` | app | keep | worker: `supabase/functions/episode-video-sweep-trigger/index.ts` | cron (supabase/functions/episode-video-sweep-trigger) |
| `/api/v2/blog/posts` | app | keep | app: `components/admin/BlogPostEditor.tsx`, `hooks/useBlogPosts.ts` | blog agent (create-dlogos-blog skill) |
| `/api/v2/blog/posts/[id]` | app | keep | app: `components/admin/BlogPostEditor.tsx`, `components/admin/BlogPostList.tsx` | blog agent (create-dlogos-blog skill) |
| `/api/v2/external/upload-votes` | app | keep | none | external vote import (x-api-key) |
| `/api/v2/generate-jwt` | app | keep | app: `utils/userStorage.ts` | auth (short-lived API token, signed only for the identity cookie) |
| `/api/v2/mux/webhook` | app | keep | none | Mux webhook (signed: `mux-signature`, `MUX_WEBHOOK_SECRET`) |
| `/api/v2/notifications` | app | app | app: `app/…/notifications/_lib/inboxActions.ts`, `app/…/_components/shell/islands/notificationsLive.ts`<br>legacy: `hooks/useNotificationActions.ts`, `hooks/useNotifications.ts` |  |
| `/api/v2/partner/episodes/[id]` | app | keep | app: `services/episodes/partner.ts` | partner API (API token) |
| `/api/v2/partner/episodes/latest` | app | keep | none | partner API (API token) |
| `/api/v2/partner/episodes/process` | app | keep | route: `app/api/v2/partner/podcasts/resolve/route.ts` | partner API (API token) |
| `/api/v2/partner/podcasts/resolve` | app | keep | none | partner API (API token): an RSS feed URL to our podcast id and slug |
| `/api/v2/podcasts` | app | app | app: `app/…/profiles/[slug]/_components/islands/dialogs/AddFavoriteDialogs.tsx`, `app/…/profiles/[slug]/_lib/favoriteListActions.ts`, `app/…/_components/shell/islands/SearchOverlay.tsx` +19<br>admin: `components/browse-delphi/useRemoteSearch.ts`<br>legacy: `components/campaign/CampaignAppearanceManager.tsx`, `components/campaign/CampaignSpreadModal.tsx`, `components/campaign/CampaignSpreadSection.tsx` +11<br>prototype: `hooks/usePodcast.ts`, `hooks/usePodcasts.ts`, `prototypes/nominate/components/useLiveRails.ts`<br>to-port: `to-port/…/api/prototypes/host-studio-4-prod.ts`, `to-port/…/api/prototypes/nominate-supporters.ts`<br>worker: `scripts/podcasters/snapshot-wall.mjs` |  |
| `/api/v2/podcasts/[id]/nominations/[xHandle]/videos/[videoId]/status` | app | app | legacy: `hooks/useNominationVideos.ts`, `legacy/…/components/podcast/v3/universal-share/StepVote.tsx`<br>app: `lib/nominate/voiceUpload.ts` |  |
| `/api/v2/product/nominations/[slug]/[handle]` | app | keep | none | orchestrator (PRODUCT_API_KEY) |
| `/api/v2/product/nominations/[slug]/[handle]/seeding-status` | app | keep | none | orchestrator (PRODUCT_API_KEY) |
| `/api/v2/product/seeding/overview` | app | keep | none | orchestrator (PRODUCT_API_KEY) |
| `/api/v2/product/speakers/from-web` | app | keep | legacy: `prototypes/spin/research/create.ts` | orchestrator (PRODUCT_API_KEY) |
| `/api/v2/profiles/[username]` | app | app | app: `app/_shared/search/actions.ts`, `app/_shared/sections/play/actions.ts`, `components/admin/AddFansFromCSVDialog.tsx`<br>prototype: `hooks/useProfilesCount.ts`, `prototypes/nominate/components/useLiveRails.ts`<br>legacy: `legacy/…/components/profile/KOLProfileView.tsx`, `legacy/…/pages/profiles/[username]/edit.tsx`, `legacy/…/pages/profiles/[username].tsx` +2 |  |
| `/api/v2/profiles/search` | app | app | app: `app/…/podcasts/[slug]/episodes/[episodeSlug]/_components/islands/speakerAvatar.ts`, `app/…/profiles/[slug]/_components/islands/dialogs/AddFavoriteDialogs.tsx`, `app/…/_components/shell/islands/SearchOverlay.tsx` +14<br>legacy: `components/admin/AddSignaturesForCampaign.tsx`, `components/campaign/CampaignSpreadModal.tsx`, `components/campaign/CampaignSpreadSection.tsx` +14<br>admin: `components/browse-delphi/useRemoteSearch.ts`<br>prototype: `to-port/…/prototypes/ds-simple.tsx`, `prototypes/host-studio-4/components/prodStudio.ts` |  |
| `/api/v2/search/nominations` | app | app | app: `app/…/_components/shell/islands/SearchOverlay.tsx`, `components/admin/hub/data/liveSearch.ts`, `components/admin/SponsorsAdminSection.tsx`<br>admin: `components/browse-delphi/useRemoteSearch.ts`<br>legacy: `legacy/…/components/SearchOverlay.tsx` |  |
| `/api/v2/search/web-people` | app | app | app: `app/…/nominate/_lib/webPeopleActions.ts`, `app/_shared/search/webPeople.ts`<br>legacy: `prototypes/nominate/components/webSearch.ts` |  |
| `/api/v2/share-images/draw` | app | keep | app: `app/_shared/share/draws.ts`, `next.config.js` | the share-image generator: the one function that carries @napi-rs/canvas (internal, signed; app/_shared/share/draws.ts) |
| `/api/v2/stripe/webhook` | app | keep | none | Stripe webhook (signed: `stripe-signature`, `STRIPE_WEBHOOK_SECRET`): pledge and boost finalization |
| `/api/v2/topics` | app | app | app: `app/_shared/admin/hubActions.ts`, `app/_shared/lib/topicActions.ts`, `components/admin/InfographicGenerator.tsx`<br>legacy: `components/podcast/v3/topics/DelphiTopicModal.tsx`, `components/podcasters-delphi/ClaimModal.tsx`, `hooks/useTopicsInfinite.ts` +2<br>prototype: `hooks/useTopics.ts` |  |
<!-- ledger:end -->
