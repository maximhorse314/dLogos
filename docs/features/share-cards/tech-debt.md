# Tech debt: share-cards

Share images (the registry, the generator, the templates). Rebuilt 2026-10-14; see
[architecture.md](architecture.md).

## [S1][security] Nomination short links: follow-ups (t202) (2026-09-28)

See `docs/features/short-links/architecture.md`. Left out of the build on purpose, or found while designing it.

- **Some browser previews still print `dlogos.xyz`.** Stored images carry the printed link (the
  server reads the alias), but a preview built outside `applyOverridesToCandidate` does not: the
  Spin/Swipe deck (`app/_shared/sections/play/spin/useSpinShareCard.ts`) and the social-feed draft card.
  Pass `useShareLink(...)?.label` as `siteLabel` there.
- **No auto aliases for podcasts or speakers.** Only nominations get one. A podcast or speaker shares its
  admin link when it has one, else the long URL.
- **Review minors, deferred** (PR #2325 final review): the regen job retries a failing row forever,
  so one bad profile turns every later deploy's job red (skip `attempts >= 3`); it redraws in
  random uuid order rather than most-voted first; the naming helpers (`alias_tokens`,
  `nomination_alias_speaker`, …) keep default EXECUTE for anon; demo fixtures carry no
  `share_link_aliases` rows.
- **Auto names misfire on some shows** (`wtf-is` style cuts). The fix is an admin link, which wins
  over the auto one; a per-show override list would be the next step if it becomes common.

## [S3][gap] Dead secondary avatars are drawn as initials and logged; re-fetching dead links is not built yet (2026-10-14)

What: a fan, voter, backer or asker avatar that does not load is drawn as the template's initials
placeholder and the card is stored (`PHOTO_SLOTS`, playbook), logged as
`dead avatar, drew initials: <slug> <url> (reason)`. Nothing re-fetches the photo, and a `"never"`
card (the fan cards) keeps the initials until it is redrawn; a transient miss that outlasted the
retries is drawn the same way. A dead primary photo still withholds its card. Fix: queue the logged
slug for a photo re-fetch (or null the column), then redraw that profile's cards.

## [S3][gap] The scripts' loader still draws initials for a missing photo (2026-10-14)

What: `nodeLoadImage` / `drawCardNode` (`services/shareCards/draw/render.ts`), used only by
`scripts/share-cards/{parity,preview-pledge-cards}.ts`, turn any failed load into null and draw the
placeholder; only `renderCardJpeg` (the stored path) refuses. Fine for previews; fold the scripts onto
`renderCardJpeg`'s loader if they are ever used to judge a stored card.

## [S2][gap] A card that never refreshes does not follow most content changes (2026-10-14)

What: addresses are deterministic and a redraw overwrites in place, so a change a stored card states
reaches it only when it is redrawn: live cards on their refresh (10 min / 1 day), every card on the
hub's Regenerate, and the page's stored cards on a share-overrides save (`redrawStoredShareImages`).
A new photo, a heading, an alias or the site CTA config does not redraw `"never"` cards (the ask, the
fan cards, the moment) on its own. Fix: call `redrawStoredShareImages` from those writes (the profile
and podcast editors, the alias writer, the CTA editor), fire and forget.

## [S3][gap] The live comment preview runs its draw in an effect (2026-10-14)

What: the carousel's `preview` slide (Spin/Swipe's "Your comment" while the fan's words are their own)
draws its canvas in an effect into state, not through `use()` in a boundary (page.md §5); it also prints
no short link (`siteLabel`). Fix: a cached draw promise read with `use()`, and the page's
`useShareLink(...)?.label` in its facts.

## [S3][gap] The hub shows a redrawn image with a fire-time `?v=` (2026-10-14)

What: a redraw keeps the same address, and the browser holds the old bytes for it (shown a moment
earlier, cached up to five minutes), so the SEO tile names the fire time after a confirmed `since`
wait. Harmless (the CDN keys on the query too, so it is one extra origin fetch per Regenerate). Fix,
if wanted: a `Cache-Control: no-cache` revalidation on the tile's request instead.

## [S2][gap] `share_card_regen_queue` has no consumer (2026-10-14)

What: the table (migration `20261007110000`) has had no drainer since 2026-10-08; its rows are never
processed and nothing reads it. Images are drawn on demand at their deterministic addresses, so it
has no purpose. Fix: drop it in a migration (preview branch, ordering check) once confirmed unused.

## [S2][gap] Images under the pre-rebuild storage paths are orphaned (2026-10-14)

What: `share/guest/**` (tones, dark codes, hashes, `boost-*`, `pledge-*`), `share/moment/**`,
`share/speaker/<handle>/**` folders and any revision-keyed `*.v1.<rev>.jpg` objects a preview drew
before the deterministic addresses (2026-10-14) are no longer read (no old-link support, by decision). The legacy nomination custom slots (`share/guest/.../c{n}.jpg`) are still read through
their rows. Fix: a one-off storage sweep that keeps only objects a `custom_share_templates` row names.

## [S2][bug] Retired HTML share-card templates: routes, table and files left in place (2026-09-25)

The HTML-template share cards (`share_card_templates`: uploaded HTML + bindings,
captured with `html-to-image`) were removed from the app: the admin gallery/editor
(`components/admin/shareCards/*`), `pages/api/v2/admin/share-cards/*`, the hub's
"Campaign cards" strip, the seed/generator scripts and `public/social-feed-templates/`.
`/admin/share-cards` now renders the candidate-family catalog, and the social feed draws
its moment cards with the candidate families. Left in place on purpose:

- **Public read + render routes** `legacy/pages-router/api/v2/share-cards/templates/{index,[id]/index,[id]/render}.ts`
  (unserved since the cutover) and the libs they import (`legacy/pages-router/share-images/lib/admin-share-cards/`).
  Nothing in the repo calls them; kept because an outside tool (n8n, the orchestrator)
  might. Fix: check Vercel logs for traffic to `/api/v2/share-cards/templates`; if none,
  delete the routes and the legacy copy together.
- **The `share_card_templates` table** (73 rows) and its thumbnails under
  `seo-images/admin-share-cards/thumbs/`, plus background PNGs under
  `assets/social-card-templates/`. `campaign_social_moments.card_template_id` still FKs
  the table (`on delete set null`) and is now always written null. Fix: after the routes
  go, one migration drops the FK column and the table (Arnob's review, n13), then empty
  the two storage prefixes.
- **Old social-feed drafts** keep HTML binding props in `card_props`; the panel ignores
  them and falls back to the moment's own card. No action needed unless someone wants
  them cleaned.

## [S2][bug] Two orphaned SEO-image pipelines, both disconnected from the live pages (2026-07-29)

Found while tracing every OG-image code path for the fix below. There are TWO
generations of image-generation infra that predate the live client-canvas system
(then `lib/canvas-share/generate.ts`, now the server draw in `services/shareCards`) and are disconnected from it — neither was
touched in the fix below, both are safe to delete once confirmed unneeded.

**1. `lib/shareImageService.ts`** — deleted 2026-10-01 (it POSTed to the `IMAGE_GENERATOR_BASE_URL`
Go overlay service and had no importer).

**2. The Postgres-trigger + Edge-Function pipeline** — an even older generation,
built around `podcasts.seo_image_url` / `profiles.seo_image_url` columns:
- `call_image_generator_for_podcast_nomination()` (`supabase/migrations/20260610100011_...sql`),
  attached `AFTER INSERT ON podcast_nomination_votes`. **Dead in production**: a
  repo-wide grep for `INSERT INTO podcast_nomination_votes` finds exactly one
  hit, in `supabase/seed.sql` (dev seed data) — no live RPC or app code writes to
  that deprecated table anymore, so this trigger never fires for a real vote.
  It also fires the `podcast-seo-v1` operation (populates `podcasts.seo_image_url`)
  from inside the same dead trigger, so that leg is dead too.
- `call_image_generator_for_speaker_seo()`, attached `AFTER INSERT OR UPDATE OF
  first_name, last_name, image_url, x_handle ON profiles` — `profiles` **is**
  actively written (e.g. `legacy/to-port/api/v2/admin/speakers/[xHandle]/photo.ts`), so this
  one can still fire, but (a) its `WHEN` clause only allows it to run once ever
  per profile (`seo_image_url IS NULL OR empty`, and nothing ever clears it back
  to null on a later photo change), and (b) it doesn't matter regardless — see next.
- Both Postgres functions call the `image-generator-caller` Supabase Edge Function
  (`supabase/functions/image-generator-caller/index.ts`), which is a thin proxy to
  `${IMAGE_GENERATOR_BASE_URL}/generate/{operation}` — **the same external Go
  service** the deleted `lib/shareImageService.ts` called.
- **Nobody reads what any of this writes.** Checked all three pages' actual
  `og:image`/`pageImage` computation (`legacy/pages-router/pages/podcasts/[slug]/index.tsx` +
  `V3PodcastPage.tsx`/`PodcastPageV2.tsx`, `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`,
  `legacy/pages-router/pages/profiles/[username].tsx`) — none reference `podcasts.seo_image_url` or
  `profiles.seo_image_url`. Neither `lib/load-podcast-detail.ts` nor
  `legacy/pages-router/lib/load-profiles.ts` even `SELECT`s those columns.
- `getNominationSeoImageUrl()` (`utils/utils.ts`, builds a THIRD storage path shape:
  `seo-images/nominations/{handle}_{podcastSlug}.jpg`, distinct from the live
  `share/guest/{slug}/{handle}/{code}.jpg` layout) is imported in the nomination
  page but never called in that file — a dead import. Its only real caller,
  `hooks/useNominationPreview.ts`, is itself never invoked by any component
  anywhere in the app (confirmed via grep) — fully orphaned end to end.

User confirmed (2026-07-29): leave both pipelines in place for now, this entry is
the record. Safe to remove later — triggers/functions via a new migration,
`image-generator-caller` edge function,
`getNominationSeoImageUrl`/`hooks/useNominationPreview.ts`, and the
`seo_image_url` columns' write path — once someone confirms the external Go
`IMAGE_GENERATOR_BASE_URL` service isn't needed for anything else.

## [S3][gap] The composer draws gallery families from base facts only (2026-10-14)

What: `composeShareCardAction` draws on the server from the page's base facts (pair, count, recent
voters, heading), so voices, question, catalyst, episode and pledge families withhold there (their
facts are read in the browser by `data/liveData.ts`). The hub marks those tiles "Preview only" and
offers no "Use in Composer" (`composable` in `components/admin/hub/candidateFamilies.ts`). Fix: a
Drizzle facts service for them, used by `services/shareCards/draw/facts.ts` (and the hub, retiring
`liveData.ts`); the flag then follows by itself.

## [S3][perf] The og chain HEADs storage on every cache miss (2026-10-14)

What: `resolveOgImage` probes each candidate (one or two HEADs) once per entity cache lifetime per
page. Measure the metadata time on cold nomination pages; if it shows, keep the last found URL per
page in the entity cache and probe only the current window.

## [S3][gap] The episode moment card has one design (2026-10-14)

What: the share popover offered four themes on its HTML card; the canvas template draws the purple
one only (a link carries seconds, not a theme), and the popover's theme swatches are gone. Fix, if wanted: theme entries in the registry and a
token the episode page reads.

## [S3][gap] 2026-08-20 (2026-08-20)

- **`/d/<alias>` hit-cache header is dropped on Vercel.** `legacy/pages-router/pages/d/[alias].tsx` sets
  `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` on a redirect, and
  Vercel replaces it with a bare `public` (measured on a preview build; the 404's
  `no-store` IS honoured). Errs safe — the hop is not CDN-cached, so a re-pointed alias
  takes effect immediately — but every short-link visit runs a function. If short links
  ever carry real traffic, move the redirect to middleware or an edge rewrite, where the
  cache header survives.

## [S3][gap] Share cards sweep prerequisites (2026-08-18)

Found by the phase-2 candidate review (`lib/share-templates/`, the delphi
share-card family). Recorded, not fixed there: both are data-layer facts the sweep
that moves the winners into `draw-*.ts` has to settle first.

- **The g13 1,000-row cap makes two cards about the same person disagree on one
  page.** `/api/v2/speakers/{slug}/stats` (and the speaker-side aggregate the
  speaker default / momentum cards read) tops out at PostgREST's 1,000-row page, so
  on staging Michael Saylor's speaker card reads "1,000 votes all time" while the
  nomination milestone card beside it, fed by the podcast-side count, reads 1,040
  (prod: Richard Heart 1,000 vs 1,186). A lie by cap. Needs the capped-count fix
  (aggregate in Postgres, or page past 1,000) before any speaker card ships.
- **The momentum loader gives up above 24 shows or without a handle.**
  `lib/share-templates/data/liveData.ts::loadSpeakerMomentum` sums one
  `?x_handle=&days=N` request per show and returns "not measured" past 24 shows or
  for an X-less speaker, so the speakers most likely to have momentum (Elon Musk, 29
  shows on staging) cannot get the card client-side. The sweep needs a server-side
  windowed per-speaker aggregate; `/api/v2/kols?period_days=` (g139's fix) is on
  develop, not main, and per-show fan-out is not a production data path.

- **2026-08-18 — Share cards: persist the admin CTA (phase 3).** The candidate renderer reads `cta {label, style}` from the card data (five styles, one `drawCta`); nothing stores it yet. Phase 3's `ShareOverridesSchema` (strict) gains optional `ctaLabel` (string ≤40) + `ctaStyle` (enum of `CTA_STYLES`), and the hub's ShareCards form mounts the same control group the preview toolbar carries — the renderer stays untouched.

- **2026-08-18 — Share cards: hex-stack constants copied from the HexagonFanStack molecule.** The canvas fan hexes (`lib/share-templates/shared/draw-shared.ts`, `HEX_*` in `palette.ts`) COPY the geometry/colour constants from `components/ui/molecules/HexagonFanStack/HexagonFanStack.tsx` (uncommitted on the main checkout at copy time: sharp 50×57 clip, mat 3/50, ring 6/50 at 165°, overlap −14/50, core `150° #0f766e→#12403b`, initials `#d7fdf4`). When the molecule lands on develop, import its exported constants (or a shared module) instead of the mirror so the two cannot drift.

### 2026-08-19 · Milestones: the spec's AI draft (§6.2) was never built
Spec §6.2 asked for an AI draft beside every milestone template: three LLM alternates
from a `milestone.draft` prompt key, per rule and entity, with the admin picking one
into the override box (decision O4). Nothing was built. The button EXISTS in
`components/admin/hub/sections/MilestonesSection.tsx`, permanently `disabled` with
`HUB_COPY.milestones.aiDraftUnavailable` as its title, so the gap is visible in the UI
and nowhere else — it has never been tracked. Cost to build: a prompt registry key + a
`schemas/seeding` output schema + a debug fixture + an ops-runner generate call, i.e.
the ordinary seeding-section wiring against a template rather than a page section.
Templates are hand-written and editable today, so this is a nicety, not a blocker.

### 2026-08-19 · Milestones: the Edge Function bridge is authed by pattern, and the reconcile can be spammed
`supabase/functions/milestone-dispatch` runs `verify_jwt = false`, like every other
pg_cron-called function in this repo (pg_cron cannot mint a JWT) — the accepted pattern,
with the worker API key in the function's own secrets doing the real authorisation. It
does mean the bridge URL is callable by anyone who learns it: the blast radius is
submitting `milestone-post` / `milestone-reconcile` jobs, both of which re-read the
switches and the DB rows themselves and can therefore post nothing that was not already
due. Reconcile spam is bounded by the job's dedupe key + concurrency 1 (an in-flight
sweep dedupes; a queued one is a no-op when nothing is `ambiguous`, and returns before
the X client is touched), and post spam by the re-entry guard. Worth revisiting if the
bridge ever grows a body that carries anything but ids.


### 2026-08-19 · The legacy `nomination_custom_share_templates` drop is now unblocked
Phase 4 deleted `CustomShareTemplatesAdminDialog` (and its trigger button) from the guest
page — the Admin Hub's Share section owns those uploads now, through the same admin routes,
which phase 3a had already repointed at `custom_share_templates`. `git grep` finds no
production reader of the old table left: only a route test asserting it is NOT written and
an empty demo fixture. The condition the earlier entry set ("once nothing reads the old
table, drop it in a migration") is met, so the drop is a migration away. Not done here
because it is a schema change and this task shipped no migration.

### 2026-08-19 · The hub's Tools section cannot express the pledge/boost toggles
`toggle-pledges` / `toggle-boost` are in the hub's tools registry but never offered on a
live page (`components/admin/adminEditTools.ts` leaves them out). They are switches in the
pencil, rendering AND setting current state; a hub tool is a button that fires an intent,
so it could not say whether pledging is currently on — and a control labelled "Enable
pledges" that silently disables them is worse than no control. They stay on the pencil.
Giving the hub a real switch means the tool host carrying state, not just an opener.

### 2026-08-19 · The `/admin` Hub tab has no address
Every tab on `legacy/to-port/admin/index.tsx` is plain `useState`, so `?tab=hub` deep-linking
would make the hub the only tab whose URL means anything — and the entity, which is the
thing worth linking to, lives in `HubAdminSection`'s own state below it. Wiring the tab
bar to the query (all seventeen, plus the picked entity) is its own change; a page's
admin surfaces are reached from the page itself, which is the path the hub is built for.

## [S3][gap] The hub's Regenerate and Compose actions gate on the identity cookie (2026-10-16)

What: `regenerateShareImageAction` and `composeShareCardAction` (`app/_shared/share/shareImageActions.ts`) check hub access
with `loadHubViewer(viewer.email)`, the identity cookie's email, which the email-only login can mint. The other hub actions
use `guard`'s `auth: "hub"` over the access token. Fix: pass the token from `HubShareActions` and use `auth: "hub"` +
`services/admin` `requireHubRole` (P8 owns the hub's call sites). the lead review.

## [S3][gap] A prototype still builds the retired share-templates URL (2026-10-16)

What: `lib/nominate/liveData.ts` `customCardsUrl` (only `prototypes/nominate/components/useLiveRails.ts` calls it) points at
the retired `/api/v2/podcasts/[id]/guests/[xHandle]/share-templates`. Prototypes are not synced; delete the helper with the
prototype, or have a promoted rally deck read `loadNominationShareSlides`.
