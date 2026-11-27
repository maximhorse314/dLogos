# Admin Hub

**Status: BUILT AND WIRED.** Phase 1's UI, the 3a data layer, the whole 3b
milestone pipeline, the production card sweep and the page wiring (4) have all
landed: detection, both dispatch schedules, the bridge, the poster, the reconcile
sweep, the admin surfaces, the default OG cards rendering the candidates register,
and the hub itself mounted on its three real surfaces (guest nomination, podcast,
speaker) plus `/admin` → Hub. `/prototypes/admin-hub` stays as a DEVELOPMENT-ONLY
route — the one place the authored fixtures render — and is not where anyone
should be sent to use the hub. The hub renders against either data source: the
authored mock or the live one over the admin routes.

**BUILT IS NOT ARMED.** Nothing reaches X until BOTH switches are on: the deploy's
`X_POSTING_ENABLED` (droplet env, default off, `deploy.md`) and the admin's
`milestone_tweet_config.x_posting_enabled` (default false). `test_mode` is a third,
softer state that records a post row and sends nothing. The UI says so rather than
disabling a control with no reason on it. Spec:
[`docs/archive/superpowers/specs/2026-08-17-admin-hub-design.md`](../../archive/superpowers/specs/2026-08-17-admin-hub-design.md).
One per-page admin console for podcast, speaker and nomination pages, opened from the
page's nav or from `/admin` → Hub after an entity search. It replaced the nomination
"Custom share templates" button (deleted) and the `/admin` Tweets → Podcasts
sub-tab. It did NOT replace the pencil `AdminEditButton` dropdown, and mostly is not
meant to: for every tool but two, the pencil OWNS the modal and the hub's Tools
section drives it through `HubToolHost` (see *Tools* below), so there is one Seed
modal on a page and one set of gates deciding whether it may open. **Seed and
Manage are the exception** (2026-09): they are Hub-native rail sections
(`SeedSection`, `ManageSection`, next to Overview/Share/Milestones/Composer) that
render the seeding Configure→Generate→Review flow and the manage accordion
directly inside the hub, instead of opening `SeedingModal`/`ManageModal` as a
second full-screen dialog on top of it. They reuse the same flow hooks
(`useSeedingFlow`, `useManageDrafts`) and step components the standalone modals
use — only the modal shell (title, step-progress pills, the footer's Cancel/Close)
is dropped, since the hub already has a header and the admin leaves by picking
another rail item or closing the hub rather than dismissing a dialog. Because
they no longer depend on a page's pencil to open them, they also work from
`/admin` → Hub, where before they only said "Opens X on the live page."

## Design pillars

1. **One entity model, one data seam.** `HubEntity { kind, key, podcast?, speaker? }` and
   a `HubDataSource` interface; sections never know whether they read the mock source
   (phase 1) or the live one (phase 3). Frontend ships and is reviewed before any table
   exists.
2. **One registry, one helper for milestones.** `constants/milestone_registry.ts` defines
   every rule (entity kind, metric, trigger, variables, default card family);
   `hydrateMilestoneVariables` is called by both the hub preview and the poster job, so what
   an admin previews is what posts. Rule names never appear inline.
3. **Detection in the database, posting in ops-runner.** Count thresholds fire from a
   trigger on `nomination_signatures` (the live table; the old sender sat on the deprecated
   `podcast_nomination_votes`), windows and leaderboards from an hourly `pg_cron` sweep;
   both write `milestone_events`, dispatched through an Edge Function bridge
   (`supabase/functions/milestone-dispatch`, following the `polls-generate-trigger`
   pattern) to one `defineBackgroundJob("milestone-post")` that posts via the X API.
   The event row is the durable record. The same bridge serves the reconcile sweep on
   its own schedule — one function, one pair of secrets, two routes.
4. **Environment-gated, never-duplicating external write.** THREE switches, and the two
   kill switches are AND-ed: `X_POSTING_ENABLED` (droplet env, default off) and
   `milestone_tweet_config.x_posting_enabled` (the admin's, default false), plus the
   config row's `test_mode`, which records a post row and sends nothing.
   An X create-tweet is not idempotent, so a post row is written BEFORE the request, any
   failure after the request is issued becomes `ambiguous` (no auto-retry), a reconcile job
   matches the account timeline by content hash, and an operator approves any retry.
   Threshold detection is crossing-based (statement-level trigger, every ladder value in
   (prev, current]) with a launch baseline and a nightly reconcile.
5. **Append-only where accountability matters.** Notes carry author email + timestamp and
   are append-only at the table (REVOKE UPDATE/DELETE + raise trigger), not just in the UI.
6. **One effective-image resolver, applied in the draw.** `resolveEffectiveShareImages`
   (`lib/share-templates/effectiveImages.ts`) decides `override ?? raw` inside the server draw
   (`services/shareCards/draw/facts.ts` → `applyOverridesToCandidate`), never at a call site, so
   every caller inherits the admin's overrides.
7. **The production defaults are the approved register.** Stored cards are drawn by
   `services/shareCards/draw` (`drawShareImages` → `render.ts::drawCardNode`) in the register's
   light theme (`STORED_CARD_THEME`), carrying the admin's CTA and the nomination's `customTitle`;
   by decision the default card draws no pledge line and no sponsor strip. The old canvas drawers
   survive only in `legacy/pages-router/share-images/`. Design:
   [share-cards](../share-cards/architecture.md).
8. **Reuse the existing flows, not always the modal.** Tools re-homes the remaining pencil
   items (Layout / Hosts / Sponsors / …) through a small registry, unchanged. Seed and Manage
   instead reuse their flow hooks and step components directly as Hub-native sections
   (`SeedSection`, `ManageSection` — see `seedManageContext.ts` for the per-kind availability
   gates, mirroring `adminEditTools.ts`'s own seed/manage rules for a `HubEntity` instead of a
   page's pencil props) — the standalone `SeedingModal`/`ManageModal` still exist for the
   pencil's own on-page entry point, just no longer double as the hub's. A `HubFlowGuardContext`
   ports each flow's closeBlocked-while-busy guard and reload-on-close-after-save behavior up to
   the hub's own close button, since neither section has a close of its own; both sections stay
   mounted (hidden, not unmounted) once visited so an in-flight generate/save survives switching
   to another rail tab. Share Cards reads the share-image registry: its gallery previews on
   the browser canvas, every stored or posted card is drawn on the server (see 9), and the
   nine custom-upload slots are the nomination page's alone.
9. **The hub never draws a card into storage (share-image rebuild, 2026-10-14).** The SEO
   preview (`sections/SeoImagesPanel.tsx`) lists the page's `role: "og"` registry entries
   (`storedImageChoices` over `seoDefaultChoices`), one theme at a time. Opening it draws nothing:
   each tile's address is deterministic (built from the page's slugs) and checked once with a HEAD:
   the stored image, or "Not made yet" with Generate. Generate / Regenerate fires
   `regenerateShareImageAction` and polls with the one shared schedule (`waitForShareImage`: first
   probe 2 s after the call, doubling, capped at about a minute, aborted on unmount; `since` the
   request, so the old file at the same address never counts): a skeleton of the card's own frame,
   then the image, or a dashed failure frame with Try again at the cap. The default picker offers those tokens plus the
   uploaded custom slots. "Use in Composer" attaches the registry card; posting has the server
   draw it (`composeShareCardAction`), waits on the same schedule and posts its URL, so the
   browser's blob is only the preview. The server reads a nomination's base facts only (pair,
   count, recent voters, heading), so a family built from browser-read facts (voices, question,
   catalyst, outcomes, pledge position) shows "Preview only" instead of "Use in Composer"
   (`composable`, computed in `candidateFamilies.ts`). The three actions are handed in by
   `app/_shared/islands/AdminHubHost.tsx` (`HubShareActions`).

- **View as a fan.** The hub header, the page's admin dropdown and the navbar's Admin menu turn
   on a mode that hides every admin control so an admin sees the page as a fan does; a banner at
   the top of the app content (`components/admin/ViewAsFanBanner.tsx`) is the way out. The mode is
   a cookie (`lib/admin/viewAsFan.ts`), so the nomination page's server-painted admin furniture
   (`ssrIsAdmin`) honours it too. `useIsAdmin().isAdmin` is the control gate (off in the mode);
   `isRealAdmin` and the server checks stay the access gate, so /admin and the admin routes still
   work. It is presentation only: a page that decides admin by calling `isDLogosEmail` itself
   ignores the mode, so page components gate controls on `useIsAdmin`.
   **On App pages** the Admin menu and the mobile sheet carry the toggle and hide in the mode,
   and the banner tops the signed-in content column (`app/(app)/_components/shell/islands/ViewAsFan.tsx`,
   mounted by `AppShell`, so every route group with chrome has it). The shell reads the cookie
   server-side (`lib/admin/viewAsFanCookie.ts`, the server-safe half) so the first byte already
   matches; the islands then follow it live, which is how the hub header's switch (it only sets
   the cookie) reaches them. The hub island hides in the mode for admins and managers alike, so
   the banner is the exit for both.

- **App entry (visibility).** `app/_shared/islands/AdminHub.tsx` is hidden by default: nothing
   in the server HTML or the first client render (`useAuthState` reads the session after mount).
   Signed out or in fan view: no request, no button. Signed in: one access request; the button
   shows only for an ok answer of `"admin"` or `"manager"` — a missing token or a 401 (stale
   localStorage session) is no button and is not cached, so the next sign-in asks again. Losing
   access drops a loaded hub (regaining it shows the button, never a re-opened hub), and the
   `next/dynamic` loading placeholder can only render after access is known. Server side,
   `hubAccessAction` answers `{ viewer: null }` for a signed-in reader who is neither.
   Covered by `app/_shared/__tests__/adminHubIsland.test.tsx`.

- **Pledging switch on the podcast Overview (2026-10-08).** A podcast's Overview opens with a
  Pledging section (on for every nomination on the show, or off). It reads
  `podcasts.page_config.pledge_enabled` in the overview route (`pledgeEnabled`, `null` when the
  read fails, never "off") and writes through the same `page_layout` Manage save as
  Manage page -> Page Layout -> Funding -> Enable pledges (`savePledgeEnabled` in `data/live.ts`),
  so there is one field and one write path.

- **Site-wide tools in Tools: Spin pairings (2026-10-15).** Under the page's own tools, a "Site-wide"
  group holds hub-native tools that act on the whole site rather than the page, shown to dLogos admins
  only (never a manager). Its one tool, `sections/SpinPairingsPanel.tsx`, is Spin's admin top-up, moved
  off the retired Pages `/spin` (CLAUDE.md §3 rule 12): it runs rounds through `source.spinRound(lanes)`
  → `generateSpinPairingsAction` (`app/_shared/admin/hubActions.ts`, the source's
  `HubServerActions.spinRound`; admin-checked and rate-limited on the server) → `services/spin/generate.ts`
  (up to three lanes researched at once, about three minutes). One round per call because the browser
  sends Server Actions one at a time, so parallelism lives inside the action. States: a dashed empty box
  before the first run, a "Researching" row per lane while a round runs (Stop after this round), `+N` or
  the lane's own failure per row, and a warning notice with Try again when a round cannot run (session,
  not an admin, not configured) or the research account is out of credit (which stops every lane).
  Leaving the Tools tab starts no further round. Details: [spin.md](../../routes/spin.md) "Admin top-up".

- **Pledging setting on the nomination Overview (2026-10-08).** A nomination's Overview opens
  with its own Pledging setting, admins only: Use show (labelled with what the show is set to) /
  On / Off. The overview service (`services/admin/hub/overview.ts`) answers `nominationPledging` (`{ show, override, effective }` from
  `lib/pledging/pledgeSwitch.ts`, `null` when a read fails); `saveNominationPledgeOverride` writes through
  `saveNominationPledgeOverrideAction` (`app/_shared/admin/pledgeHubActions.ts`) over
  `services/pledges/pledgeSwitches.ts`, the override's one writer (the `/admin` route calls the same service). The control
  (`components/admin/pledges/NominationPledgeSwitch.tsx`) is shared with `/admin` -> Pledges ->
  Switches (offline until /admin is ported), and the Causes section's "fans do not see these causes" line follows the override.
  See [pledging](../pledging/architecture.md).

- **Podcast managers (2026-09-30).** People outside dLogos (a show's host, producer, team) run
  one podcast's hub — its podcast page and every one of its nomination pages, never a speaker
  page (a profile spans shows) — with **everything a dLogos admin has there except Milestones
  and Composer**, which post from @dlogosxyz (their routes stay `requireAdmin` until a manager
  can link their own X account). Grants live in `podcast_managers` (`podcast_id`, lowercase
  `email`, `added_by_email`; unique per pair; service-role only): a join table, since a podcast
  has many managers and a person can manage many podcasts; keyed by email so a manager can be
  added before they ever sign in. Not `podcast_hosts` (the public "Hosted by" / "Hosts <Show>"
  links, [podcast-hosts.md](../podcast-hosts/architecture.md)). **Who adds:** any dLogos admin or any existing manager of that podcast, from Overview →
  Managers (podcast entity only, shadcn controls). **The hub button is a client island**
  (`app/_shared/islands/AdminHub.tsx`): no page renders it on the server; after hydration a
  signed-in reader's island asks `GET /api/v2/admin/hub/access` (200 `{ viewer }`) and only then
  shows the button; the hub loads on press via `next/dynamic` — the pattern, and how RPCs /
  Server Actions / services follow it, is [page-rpc-redesign.md §10](../../archive/2026-10-app-router-docs/page-rpc-redesign.md).
  **Server is the boundary:** `guard` `auth: "hub"` then `services/admin` `requireHubRole` (the Pages-era
  `requireHubAccess` in `lib/api/adminGate.ts` was deleted 2026-10-16) passes an admin or a
  manager of the podcast the request names (`managedPodcastId(ref)`, a save's
  `context.podcast_id`; null for a speaker ref → 403; `ANY_PODCAST` for job polls and the
  read-only prompt list). It gates the Overview / Share Cards routes, `managers.ts`,
  `/admin/manage`, `/admin/seed`, `/admin/podcast-candidates` and `GET /admin/ai-prompts`.
  Editing a prompt (`PUT /admin/ai-prompts/[key]`) changes it for every podcast and stays
  admin-only — a manager's Seed Configure shows no pencil and no expandable prompt card
  (`ConfigureStep canEditPrompts`); "Paste from AI" only reads it. A manager's Manage/Seed save is **row-scoped**:
  `opsStayInPodcast` refuses any op on `profiles`, on another podcast's row, or an id-matched
  update/delete whose row is not this podcast's (the registry matches by bare `id`, which an
  admin is trusted with and a manager is not), and it is credited to the manager, never posted
  as dLogos; a speaker-scoped Seed section is refused outright. **Hidden nomination pages**
  stay open to the podcast's managers so they can unhide them (`seesHiddenPage`, read only when
  the page is hidden). **Client:** `viewer: "admin" | "manager"` flows island → `AdminHubHost`
  → `AdminHubMount` → `AdminHubModal` → `HubDataSourceContext`; `access.ts::hiddenSectionsFor`
  is the one rule the rail and every cross-section button read.

## Core components + files

| Concern | Files |
|---|---|
| Shell, rail, URL section state | `components/admin/hub/AdminHubModal.tsx`, `HubShell.tsx`, `useAdminHub.ts`, `hub.module.css`, `HubFlowGuardContext.tsx` (the Seed/Manage close guard, see pillar 8) |
| Sections | `components/admin/hub/sections/{Overview,ShareCards,Milestones,Composer,Seed,Manage,Causes,Catalysts,Notes,Tools}Section.tsx` — ShareCards opens with the SEO preview (`SeoImagesPanel.tsx`, pillar 9) and renders the candidates gallery: the registry's page entries for the kind (`candidateFamilies.ts` over `shareImagesOf` + `buildShareImage`; fan entries and `nomination.pitch` are not tiles) through the shared `CandidateCanvas`, availability-gated (`availability()` withholds a family with its reason), with the CTA + image overrides driving the previews via `applyOverridesToCandidate`. The live source composes family data from the public-endpoint loaders (`lib/share-templates/data/liveData.ts`); the cards route adds the persisted halves incl. the nomination's `customTitle` (null semantics). The CTA controls store `ctaLabel` + `ctaStyle` (five styles, label capped at 40) and the production defaults DRAW them (`resolveCta`). Seed/Manage are lazy (`next/dynamic`, like the pencil's own modals) so their flow code (section registries, the AI prompt registry) only loads once an admin picks that rail tab; `sections/seedManageContext.ts` is their per-kind availability + `HubEntity`→`ModalContext` mapping |
| Entity + data seam | `components/admin/hub/types.ts` (the services' shapes re-exported from `services/admin/hub/types.ts`), `data/mock.ts`, `data/fixtures/*`, `data/live.ts` (over `HubServerActions`), `data/serverActions.ts` (the real actions; tests hand in fakes), `data/hubFetch.ts` (`hubAction`: the admin's token in, the envelope's sentence out; `hubFetch` for the upload), `lib/queryKeys.ts::adminHubKeys` |
| Entity search | `components/admin/hub/HubEntitySearch.tsx`, `data/mockSearch.ts`, `data/liveSearch.ts` (the three endpoints the navbar overlay already reads) |
| Query wiring + failure states | `components/admin/hub/useHubQueries.ts`, `HubQueryState.tsx`, `HubDataSourceContext.tsx`, `HubDraftContext.tsx` |
| Server Actions (2026-10-15) | Every hub read and write: `app/_shared/admin/hubActions.ts` (access, overview, seeding, notes, managers, cards, carousel, share overrides, links, host profile, the share-card CTA, Spin pairings), `milestoneActions.ts` (milestones, override, post, mark posted, retry; admins only), `seedingActions.ts` (seed and manage submits and polls, prompts, podcast candidates, featured episodes), each `guard` (`auth: "hub"`: the deep token; `auth: "admin"` for the site-wide and X-posting ones) → `callService`, with the per-page grant checked in the service through the actor (`services/admin` `requireHubRole`); each keeps its former route's rate-limit key (Architecture revision, 2026-10-16; the reads over other features' services go through thin grant-checking wrappers in `services/admin/hub/`, e.g. `hubTopics`, `hubKeyCatalysts`, `hubEmbeddedMedia`). The 18 routes they replaced are retired in `legacy/pages-router/api/v2/admin/` |
| Services | `services/admin` (Drizzle, `(db, { ref, actor })`, throwing `AppError`): `actor.ts` (`resolveActor`, `hubRole`, `requireHubRole`, `requireDlogosAdmin`), `hub/{overview,notes,seeding,managers,hosts,person,podcast,topics,episodes}.ts` (`hosts.ts`: `createHubHost`, the grant then `services/profiles` `createHostProfile`, the new person indexed in the action's effect; `person.ts`: `hubPerson`, the speaker sections' profile read over `getPerson`, admins only; `podcast.ts`: `hubPodcast`, the podcast sections' row read over `getPodcastGate`, an admin or the show's manager; `hubCounts` is the `hub_overview_counts` port, `seedingStatus` the `get_admin_seeding_status` port), `product.ts` (the product API's reads); still on supabase-js: `hub/cards.ts`. `services/seeding` (`jobs.ts`: generate, manage save, polls; `saves.ts`: write ops + `authorFor`; `prompts.ts`; `candidates.ts`; `overview.ts`), `services/milestones/{view,posts,ladder}.ts`, `services/appConfig` (`readConfig` core; `shareCardCta.ts`), `services/podcasts` (managers: P4), `services/shareLinks/hubLinks.ts`, `services/episodes` (`featured.ts`). A post answers `{jobId, deduped, test}` (posting is queued), so `data/live.ts` SYNTHESISES the row it queued with status `posting` (the state the worker writes first) and `useHubPrependPost` puts it at the top of the history until a re-read replaces it. A composer card is drawn on the server (`composeShareCardAction`) before the post carries the URL |
| Custom images | The nine slots, nomination pages only, direct to Storage (2026-10-16): `prepareHubImageAction` signs one staged upload (`services/uploads`, policy `hubImage`: PNG/JPEG/WebP, 5 MB), the browser PUTs the bytes (`putSignedUpload`), `confirmHubImageAction` checks size, magic bytes and Content-Type, moves it to `seo-images/hub/<day>/<uuid>.<ext>` (a new name per upload: no stale cached image) and writes the `custom_share_templates` row; `clearHubImageAction` clears a slot. Services: `services/admin/hub/cards.ts` (`prepareHubImage`, `confirmHubImage`, `clearHubImage`). Fails closed (`uploads_unavailable`, "until storage is set up") until the engineer creates the private `uploads-pending` bucket. The multipart route `admin/hub/uploads/[slot]` is retired to `legacy/app-router/` |
| Override resolution | `lib/share-templates/effectiveImages.ts` (THE `override ?? raw` seam + `stripBlankOverrides`), `readOverrides.ts` (`overridesFromPageConfig`), `services/shareCards/overrides.ts` (read and save), `schemas/admin-ops/shareOverrides.ts`; no sweep: card keys are immutable |
| Generalized custom cards | `services/shareCards` `customTemplates.ts` (`custom_share_templates` for all three kinds; `setCarouselPositions` reports `cleared` so a pre-flight failure is not described as a wiped carousel) |
| Entry points | `components/admin/hub/AdminHubMount.tsx` — the button + lazy modal + tool-host wiring the three live pages mount inside their own admin gate (`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx`, `legacy/pages-router/components/profile/KOLProfileView.tsx`; pinned by `legacy/pages-router/__tests__/adminHubMounts.test.ts`) over `AdminHubButton.tsx`; `components/admin/HubAdminTab.tsx` → `HubAdminSection.tsx` (`/admin` → Hub, live sources, both tab bars per g144); `legacy/to-port/prototypes/admin-hub.preview.tsx` (development-only, guarded) |
| Tools (the pencil, driven) | `components/admin/adminEditTools.ts` (`availableAdminTools(gates)` — the ids THIS page's pencil can open, MINUS `seed`/`manage`, which the pencil no longer publishes to the hub) → `HubToolHost` published by `AdminEditButton` via `onToolHostReady` → intersected with `sections/toolsRegistry.ts` in `data/live.ts`. Three rules: the hub mounts NO tool modal, its registry `kinds` must be a superset of what the gates can return for that kind, and `toggle-pledges` / `toggle-boost` stay on the pencil because a hub button cannot show state. All three pinned by `components/admin/__tests__/AdminEditButton.toolGates.test.tsx` |
| Milestone registry + helper | `constants/milestone_registry.ts` (shared contract file, imported by ops-runner through `@/constants/milestone_registry`); the poster's reads and writes are `services/milestones/posting.ts` |
| Pipeline | `supabase/migrations/2026082010000{1,2,3,4,5}_*.sql` (tables + legacy copy + detection + legacy drop + the reconcile schedule), `supabase/functions/milestone-dispatch`, `ops-runner/src/http/routes/milestones.ts` -> `queue/jobs/{milestonePost,milestoneReconcile}.ts` -> `services/milestones/{load,render,post,reconcile,hash}.ts`, `services/x/{oauth1,client}.ts`. See *The pipeline, end to end* below |
| Global milestone admin | `legacy/to-port/api/v2/admin/milestones/{config,rules,templates}.ts` — the three global routes behind the Settings tab: the two switches + the cross-page post log (`config`, whose `x_posting_enabled` write goes through `flip_x_posting`), the per-rule `enabled`/`ladder`/`cadence` the poster obeys at runtime (`rules`), and the default text per rule (`templates`). Per-PAGE mute and custom text are the hub's own `milestone-override` route instead |
| Milestone tables | `milestone_rules` (the admin-editable half of the registry: `enabled`, `ladder`, `cadence` — the DB row is what the poster obeys at runtime), `milestone_templates` (one `is_default` per rule, partial-unique), `milestone_entity_overrides` (per-page mute / custom text), `milestone_events`, `milestone_posts`. `milestone_events.dedupe_key` is what stops a repeat post and is written by the CALLER, not generated: `to_char` over a timestamptz is STABLE, not IMMUTABLE. `set_hash` holds the leaderboard's last posted top-3 (a set, which `metric_value` cannot hold) and `attempts` caps the failed-retry sweep. |
| Kill switch | `milestone_tweet_config.x_posting_enabled` (the singleton's new column, default false, so the system ships dark) — separate from the legacy `enabled` / `test_mode` pair on the same row, and from the droplet's `X_POSTING_ENABLED` env |
| Notes / uploads / overrides | `admin_entity_notes`, `custom_share_templates`, `page_config.share_overrides`, through the services above |
| Short links (`/d/`) | `supabase/migrations/20260820100006_url_aliases.sql` (`url_aliases`: typed refs + per-kind CHECK, unique lowercase-kebab alias, `disabled`, service-role only), `legacy/pages-router/pages/d/[alias].tsx` (GSSP only — no page body ships), `services/shareLinks/hubLinks.ts` (list with `source` + `shared` · availability check · create · turn off / on · delete), `components/admin/hub/sections/LinksPanel.tsx` under Notes in Overview (Auto and Shared chips, Turn off / Turn on, and after every change it re-renders the page's stored cards through `components/admin/hub/storedCards.ts`, the same code the Share Cards section's Regenerate uses). **The table stores a TARGET, never a path**: the destination is derived from the entity's CURRENT slugs on every request, which is what lets an alias survive a rename. **307, not 308** — these links are re-pointable, so a permanent redirect cached in a browser would outlive the admin's decision to move it (the response is `s-maxage=60` for the same reason). The availability check is ADVISORY; the UNIQUE index decides, and a create that loses the race answers 409 with `That link is taken.` Automatic per-nomination links, the share-link precedence and the printed label: [short-links.md](../short-links/architecture.md). |
| Podcast managers | `supabase/migrations/20260930120000_podcast_managers.sql`, `services/podcasts/managers.ts` (`canManage`, `managesAnyPodcast`, `listManagers`/`addManager`/`removeManager`) + `scope.ts` (`opsStayInPodcast`), composed by `services/admin` (`hubRole`; `hub/managers.ts` checks the grant), `lib/api/adminGate.ts` (`requireHubAccess`, for the Pages-shaped routes still on it), `services/admin/actor.ts::managedPodcastId`, `legacy/to-port/api/v2/admin/hub/{access,managers}.ts`, `components/admin/hub/{access.ts,sections/ManagersPanel.tsx}`, `app/_shared/islands/AdminHub.tsx` (the island), `app/_shared/lib/hubViewer.ts` + `…/[xHandle]/_lib/loadNominationPage.ts::seesHiddenPage` (hidden pages only) |
| Share-card catalog (offline, to port) | the share-image templates (`lib/share-templates/`, every family, light + dark), rendered all at once at `/admin/share-cards` (`legacy/to-port/components/admin/shareCards/ShareCardsCatalog.tsx`); the HTML `share_card_templates` are retired, see [share-cards.md](../share-cards/architecture.md) |
| Causes (pledge beneficiaries) | `components/admin/hub/sections/CausesSection.tsx` + `CauseSlotList.tsx` (slots 1-3: add a verified organization to an empty slot, change Chosen by, remove a cause pledges do not name; frozen and eligible are the service's answers, its refusal sentence is shown verbatim). Rail position after Manage page. **Nomination and podcast entities, dLogos admins only** (`access.ts`: off speakers and in `MANAGER_HIDDEN_SECTIONS`). On a podcast it edits the show's default causes (rows with no nominee), which every nomination on the show without causes of its own falls back to, and says how many nominations set their own; on a nomination, "Use the show's causes" removes its own rows (stopping at the first frozen one) so it falls back again (2026-10-08). The resolver reads nomination, then show, then the global default, because the reads and writes are admin-only Server Actions (`app/_shared/admin/pledgeHubActions.ts` over `services/pledges/beneficiaryAdmin.ts`, the same service the `/admin` route calls): a manager must not see a tab whose every call is refused. Through the seam like every section (`causes` / `causeOrganizations` / `saveCause` / `removeCause` on `HubDataSource`, `adminHubKeys.causes`), not optimistic, because the service decides the frozen and eligible answers. One podcast-scoped read carries this nomination's rows, the show defaults it falls back to (named in one line when it has none of its own) and `pledge_enabled` (one line when the show takes no pledges; setting causes early is allowed). A save marks the hub to reload the page on close (`HubFlowGuardContext.reportSaved`); the nomination page renders per request, so no cache needs invalidating. The `/admin` Pledges pane (offline until ported) renders the same `CauseSlotList`; see [pledging](../pledging/architecture.md). The section's link to import an organization opens `/admin`, which is offline in v2 (tech debt) |
| Catalysts (the catalyst claim) | `components/admin/hub/sections/CatalystsSection.tsx`: invite someone to champion the nomination by their post on X or their handle, then copy the invite link and the reply draft; the list shows each person invited or championing with the votes they brought; mark one as championing (said yes where we cannot check) or remove them. Nomination entities, dLogos admins only. Reads and writes are Server Actions (`app/_shared/admin/catalystActions.ts` over `services/catalysts`); an invite is captured on the server (`catalyst_v1:invite_created`, from `hub`). See [catalyst claim](../../routes/catalyst-claim.md) |

```mermaid
flowchart LR
  subgraph Entry
    P[Page nav: Admin Hub button] --> H
    A["/admin → Hub: entity search"] --> H
    R[prototype route: fixtures, dev only] --> H
  end
  H[AdminHubModal<br/>rail: Overview (with Notes under Seeding) · Seed · Manage · Causes · Catalysts · Share Cards · Milestones · Composer · Tools]
  H --> DS{HubDataSource}
  DS -->|phase 1| M[mock + fixtures]
  DS -->|phase 3| L["live: hubResource, use + Suspense → Server Actions → services"]
  L --> DB[(notes · uploads · overrides · milestone_*)]
  subgraph Milestones pipeline
    S[(nomination_signatures)] -->|statement trigger: every rung crossed| E[(milestone_events)]
    C["pg_cron :07 hourly<br/>detect_milestone_windows()"] --> E
    N["pg_cron 04:20<br/>reconcile_milestone_events()<br/>backfill · reclaim · expire"] --> E
    E -->|"pg_cron */5<br/>dispatch_milestone_events()"| B
    RC["pg_cron :11,:41<br/>dispatch_milestone_reconcile()"] --> B
    B["Edge Function<br/>milestone-dispatch<br/>(holds the credential)"]
    B -->|"{eventIds}"| J[ops-runner milestone-post]
    B -->|"{reconcile:true}"| RJ[ops-runner milestone-reconcile]
    J -->|X API create| X[@dlogosxyz]
    J --> PST[(milestone_posts)]
    RJ -->|"X API read own timeline"| X
    RJ -->|"ambiguous → sent, matched by content hash"| PST
  end
  H -->|Post now / Composer| J
  H -->|"Share Cards: ensure · regenerate · compose<br/>(Server Actions, fire and forget)"| SI["services/shareCards<br/>draws on the server"]
  SI -->|upload| ST[("seo-images")]
  H -->|"poll each URL: waitForShareImage"| ST
  DB2[("url_aliases<br/>alias → row, never a path")] -->|"GET /d/&lt;alias&gt; · 307 to current slugs"| PUB[public page]
  H -->|Overview: Links panel| DB2
  PM[("podcast_managers<br/>podcast_id · email")] -->|"requireHubAccess · loadHubViewer"| H
  H -->|Overview: Managers panel| PM
```

### The pipeline, end to end

**Five tables**, all service-role only. `milestone_rules` is the admin-editable half
of the registry (`enabled`, `ladder`, `cadence`) and is what detection and the poster
read at runtime — never `constants/milestone_registry.ts`, which only seeds it, so a
rule an admin turned off stays off. `milestone_templates` holds one `is_default` row
per rule (partial-unique). `milestone_entity_overrides` is the per-page mute / custom
text. `milestone_events` is the durable record of a milestone happening;
`milestone_posts` is the record of something being sent.

**Detection writes events, and only events.** A statement-level trigger on
`nomination_signatures` enqueues every ladder value a write CROSSED — a 30-row import
emits 5, 10, 15, 20 and 30, where a row trigger asking "does the count now equal a
rung" would emit 30 alone. Row triggers cover the two event rules and question
upvotes. `detect_milestone_windows()` runs at :07 hourly for the metrics no write can
observe: 7-day momentum, the distinct-count ladders, and the weekly top-3 board.
`reconcile_milestone_events()` runs at 04:20 and does three things — backfill any
passed rung with no row, reclaim claims older than an hour, and expire `pending` rows
past 24 hours to `baseline` with `error = 'expired unposted'`. A **launch baseline**
in the detection migration writes every already-passed threshold as `baseline`, which
is what stops the first run announcing a year of history.

**Two schedules reach ops-runner, both through one bridge.** `pg_cron` cannot hold a
secret, so `supabase/functions/milestone-dispatch` holds it and routes on the body:
`dispatch_milestone_events()` (every 5 min) claims up to 20 `pending` events created
in the last 24 hours with `FOR UPDATE SKIP LOCKED` and sends their **ids**, so the
worker re-reads each one and nothing goes stale between the claim and the post;
`dispatch_milestone_reconcile()` (`:11,:41`) sends `{reconcile: true}` and no payload
at all. The dispatcher reads the kill switch BEFORE it claims, so a dark system
accumulates a queue instead of churning rows through claim/reclaim and inflating
`attempts`. The reconcile dispatcher deliberately does NOT read it: that sweep sends
nothing, and turning posting off is exactly when an operator most needs to know what
already went out.

**Arming it is one transaction.** `flip_x_posting(p_enabled)` writes
`x_posting_enabled` AND baselines the pending backlog together, because two PostgREST
calls are two transactions with the dispatcher free to wake in between — a day of
milestones detected in the dark would post the moment the switch moved. The admin
route reports the baselined count out loud; those milestones are now history and will
never post, and an admin who is not told goes looking for them on X.

**A correction to a comment in the detection migration.** Momentum does NOT ratchet in
the database. `detect_milestone_windows` picks the highest rung at or below the 7-day
count and its guard only asks whether THAT rung fired in the last seven days, so a
dip and a partial recovery does insert a lower-rung event. The ratchet is the
POSTER's: `post.ts` refuses a rung lower than one already `sent` within 7 days and
closes the event with `error = 'superseded'`. The event row is still written, and that
is the point — the milestone did happen; what changed is whether it is worth
announcing.

### The posting state machine

`ops-runner/src/services/milestones/post.ts`. One property: a milestone is never
posted twice.

| Step | `milestone_posts` | `milestone_events` |
|---|---|---|
| A gate says no (see below) | no row | per reason |
| Render / hydrate / >280 fails | no row | `pending`, `attempts+1` (`failed` at the cap of 3) |
| Test mode | `test_mode` | `done` |
| Sent | `sent` + `tweet_id` | `done` |
| Threw BEFORE the request was issued | `failed` | `pending`, `attempts+1` (`failed` at the cap) |
| Threw AFTER the request was issued | `ambiguous` | `done`, with the error |

The last two rows are the design. `ops-runner/src/services/x/client.ts` classifies every outcome
into typed errors so the split is never inferred from a message: not-sent
(disabled, credentials, signing, media, pre-send) and definitively rejected (4xx,
which created nothing) are retryable; network, timeout, 5xx and a 2xx with no id
are `XIndeterminateError`, and inside the send phase an *unrecognised* error is
treated as indeterminate too. The post row, with `content_hash`, is written before
the send, because that hash is the only way to recognise the tweet afterwards.

Gates, all re-checked at post time because a claim can sit for minutes:
`x_posting_enabled`, `milestone_rules.enabled` and the DEPLOY switch
(`X_POSTING_ENABLED`, raised from the client as `PostingDisabledError`) return the
event to `pending` without spending an attempt — the deploy one used to be scored
as the event's own failure, so an unarmed droplet burned the 3-attempt cap in about
fifteen minutes and left the event `failed` forever; a `baseline`/`done`/`failed` event and an event older
than 24h are never posted (the latter becomes `baseline`, `error = 'expired
unposted'`); a mute closes it as `done` — and the mute is keyed on the RULE's
entity kind plus the event's ids, never `event.entity_type`, because
`podcast.new_nomination` is a podcast rule written pair-typed so the post can name
the guest. `podcast.leaderboard` recomputes the top three and skips when the hash
has moved; momentum refuses a rung lower than one already `sent` in the last 7 days
(`error = 'superseded'`), since that metric is the one that can go down. The post
renders `threshold`, never `metric_value`: on a bulk crossing they differ.

Before any of that, a RE-ENTRY GUARD: an event whose previous attempt left ANY
non-`failed` post row — `posting`, `ambiguous`, and equally `sent` or `test_mode` —
is refused outright (`error = 'prior attempt unresolved: post <id> is <status>'`)
rather than tried again. Only `failed` means nothing was sent, so only `failed` is
safe to follow; everything else either already went out or may have, and "we do not
know whether that one sent" and "send another" cannot both be acted on. The hub
renders that reason beside the rung — a rung is recorded whether or not a post went
out, so without the note the row reads "Fired at 300" for a milestone nobody can
prove was posted. The same field carries a `failed` EVENT's error, prefixed
"Failed, will not retry.", because that state is terminal and had no admin surface
at all until phase 3b's close.

`reconcile.ts` is the other half — ambiguous rows between 2 minutes and 24 hours
old are matched against the account's own timeline by a hash that strips URLs on
both sides (X rewrites every link to t.co); no match changes nothing, because "not
in the last 100 tweets" is not evidence that nothing was posted, and one tweet id is
claimed by at most one row. A row left `posting` is reaped to `ambiguous`, never to
`failed` (which invites a retry), at boot (`main.ts`) AND at the top of every sweep
(`queue/jobs/milestoneReconcile.ts`) — boot alone only covers a crash-and-restart,
while a store failure right after a successful send strands the row on a healthy
process until the next deploy, routinely past the 24 hours in which the timeline
still holds the tweet. An admin can resolve the same row by hand once it is past
`STALE_POSTING_MS`; younger than that it is refused, because a live send is about
to write its own answer.

`content_hash` HAS TWO DEFINITIONS and they do not agree: the poster hashes
normalized text (URLs stripped, entities decoded, whitespace collapsed) while the
legacy backfill in `20260820100002` hashed the RAW bytes in SQL. It is harmless
only because those rows land `sent`/`failed`/`test_mode` and never `ambiguous`, and
the sweep compares hashes for `ambiguous` rows alone. Widening the sweep past
`ambiguous` means renormalizing the legacy rows first, or every one reads as
unmatched — which is indistinguishable from a genuine miss.

**It is scheduled**, which it was not until phase 3b's close: `:11,:41` past the
hour via `dispatch_milestone_reconcile()`
(`20260820100005_milestone_reconcile_cron.sql`). The state machine refuses to retry
an ambiguous row, so this sweep is the ONLY way one is ever resolved, and it only
works inside the 24-hour window — with no schedule, a row that went ambiguous while
nobody had the hub open stayed ambiguous permanently and the tweet it may have sent
was never linked to the milestone that caused it. The sweep is cheap when idle: it
lists ambiguous rows FIRST and returns before the X client is touched.

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| Full-screen modal, not a route | Keeps page context; the same component mounts inline in `/admin` | Section state must live in the URL to be linkable |
| Detection in pg, posting in ops-runner | Counts are already computed by triggers on the live table; ops-runner is the sanctioned tier for external writes | Two hops (Edge Function bridge) before a post; accepted, it is the established scheduler pattern |
| Auto-posts text + link first (O1) | ops-runner has no draw; the Next app's server draws cards (`services/shareCards`) | Auto-posts rely on the OG unfurl. A COMPOSER post carries a real card, drawn on the server for it — so the two surfaces differ. Owed: tech-debt.md |
| Hub tiles check storage, not the server | Every draw is fire and forget; the public URL is deterministic, so a HEAD answers "is it there" and `Last-Modified` "is it the new one" | A redrawn tile names the fire time (`?v=`) so the browser drops its cached bytes (share-cards tech-debt.md) |
| The reconcile sweep is a schedule, not a listener | X gives no delivery callback, so the only evidence a send landed is the account's own timeline | It resolves within half an hour rather than instantly, and a row older than 24h can never be resolved at all — a 100-tweet page stops being trustworthy past that |
| Overrides in `page_config` | Zero new tables; the config columns already exist on all three entities | A JSON blob, not a queryable column |
| Managers keyed by email, not profile id | An admin adds a host who has never signed in; the grant applies on their first sign-in | An address change needs a new grant; the grant is only as good as the email verification behind deep auth (the same bar the admin check uses) |
| Generalized `custom_share_templates` | One table for three kinds (DRY) | A public read (hero carousel) moves; compat read during cutover |
| Every hub call a Server Action, not a route | Logic once in services; no HTTP surface to keep in step; the real client IP reaches the rate limit | The browser sends Server Actions one at a time, so the hub's reads on open and the seeding polls queue; batch inside one action before adding a bursty read (admin-hub playbook) |

## Strengths & weaknesses

**Strengths.** One place for everything an admin does to a page; the mock seam lets the
UI be reviewed before schema is committed; the registry makes adding a milestone rule a
data change; posting is durable and env-gated.

**Weaknesses.** Milestone detection spans triggers, three `pg_cron` schedules and a bridge
(five moving parts to observe, none of which reports to a single place); the nomination
page's admin slot is inside a 5,300-line file; auto-posts carry no card (ops-runner does not
draw), so an auto-post and a composer post do not look alike.

## Feedback & improvements

- Admin only in the hub, build-enforced (2026-10-15, CLAUDE.md §3 rule 12): `app/_shared/__tests__/adminOnlyInHub.test.ts`
  fails when a non-hub file under `app/` imports an admin module or checks for an admin. The audit found ten
  controls still on pages (the shell's fan-view menu and banner, admin-skipping welcomes, the event responses
  pages, the hub's share-image actions outside `app/_shared/admin`, the catalyst page's admin tools), flagged,
  not moved: tech debt "Admin controls still on pages" (AP1-AP10), allow-listed in `adminOutsideHub.ts`.
- Fixed in 3b: the dead nomination milestone tweets. `podcast-nomination-votes-notifier`
  sat on the deprecated `podcast_nomination_votes` table; `20260820100002` dropped its
  trigger, `20260820100004` dropped the three tables it read, and phase 3b's close deleted
  the function from the repo. The already-deployed copy still needs one manual
  `supabase functions delete` per project — see `deploy.md`. Still open:
  podcast/speaker pages having one share card and no admin cards.
- Gap from the App Router episode page (2026-09-25): the hub has no episode entity. The Pages episode
  page's admin-only "Generate breakdown" card (now the hub's `requestEpisodeBreakdownAction` /
  `episodeBreakdownStatusAction`, `app/_shared/admin/episodeActions.ts`, used by Featured Episode) has no hub home; the App Router page drops it (episode-app-router.md).
- Owed (tech-debt.md when built): analytics on the hub (none, admin-internal); rename-proof
  identity for redesigned share-card families; render-history section if wanted later;
  Host Studio mounting hub sections.
- Owed from phase 3a, all logged in `docs/tech-debt.md` (2026-08-18): drop
  `nomination_custom_share_templates` — phase 4 deleted `CustomShareTemplatesAdminDialog`,
  so the condition is met and only the migration is left (2026-08-19 entry);
  collapse `liveSearch.ts`'s image helpers into the one `useRemoteSearch.ts` already has.
- Phase 3a lesson: three "did it fail or was it merely bounded?" messages were wrong in the same
  way — a capped image sweep read as a failed one, a pre-flight read failure read as a wiped
  carousel, and every source rejection read as one generic line. Each is now a distinct sentence
  carried by a distinct field (`partial`, `cleared`, the rejection's own `message`), because an
  admin who cannot tell "not built yet" from "broken" stops trusting the surface.
- Phase 3b lesson, the same family: a figure a route cannot read stays `null` all the way
  to the screen ("Not measured.", never `0`), a `muted` flag that has two possible causes says
  so at the switch rather than promising that unmuting is enough, and the poster's own reason
  for closing an event ("prior attempt unresolved") is rendered beside the rung it recorded —
  a rung is written whether or not a post went out, so without the note the row reads
  "Fired at 300" for a milestone nobody can prove was posted.
- Causes (2026-10-08), logged in `docs/tech-debt.md`: the hub (through its source) and the
  `/admin` pane (through `useAdminBeneficiaries`) are two clients of one route, and the pane's
  "Current assignments" rows still draw their own badges instead of `CauseSlotList`.
- Podcast managers, known gaps (logged in `docs/tech-debt.md`): Notes are shared with the
  show's managers, so they are no longer dLogos-internal on a managed podcast.
- Phase 1 verification: 57 browser checks light/dark/mobile against `next build` + `next start`; two mobile-only defects were invisible to a document-overflow check (a fixed panel's implicit auto grid track can overflow the viewport, and a numeral slot clipped prose stat values), so the suite now measures the close button and header against the viewport.
