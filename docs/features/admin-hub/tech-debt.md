# Tech debt: admin-hub

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S2][gap] Admin controls still on pages (flagged, to port to the hub) (2026-10-15)

What: admin controls and branches outside the Admin Hub and /admin (CLAUDE.md §3 rule 12), audited on 2026-10-15 and flagged, not moved. Each is allow-listed by its id in `app/_shared/__tests__/adminOutsideHub.ts`, so a new one fails `adminOnlyInHub.test.ts`. Fix: port each to the hub (or /admin), then delete its line here and its allow-list entry; every port changes an admin tool, so the lead reviews it.
- **AP1** `app/(app)/_components/shell/topbar/AdminMenu.tsx:16` (mounted at `viewerSlots.tsx:36`): the topbar Admin menu: "Dashboard" (`/admin`, brought back by the engineer 2026-10-29) and "View as a fan". To: the hub header's "View as a fan" (`components/admin/hub/HubShell.tsx:82`) already does it; delete the menu once the hub links /admin.
- **AP2** `app/(app)/_components/shell/mobile/MobileViewer.tsx:90` (mounted at `viewerSlots.tsx:93`): the mobile menu's admin row, the same "View as a fan". To: as AP1.
- **AP3** `app/(app)/_components/shell/islands/ViewAsFan.tsx:46` (mounted at `viewerSlots.tsx:31`, `AppShell.tsx:67`): the fan-view banner, the way out of fan view on every signed-in app page. To: needs new hub UI (an "exit fan view" state of the hub island's button); decide whether pages without the hub need an exit.
- **AP4** `app/_shared/lib/viewer/types.ts:10`, `app/_shared/lib/viewer/actions.ts:24`, and since 2026-10-21 the browser tier that keeps that viewer (`app/_shared/islands/viewer/keptViewer.ts`, `ViewerProvider.tsx`; caching.md §11): `isAdmin` and `viewAsFan` on the browser's viewer, there only for AP1-AP3. To: drop with AP1-AP3 (the hidden page reads `readSessionViewer` on the server).
- **AP5** `app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/WelcomeHost.tsx:101` (`lib/welcome/welcomeLogic.ts:71`): the nomination welcome never opens for an admin. To: no hub section; decide between dropping the branch (admins see the fan welcome) and a hub "skip welcomes" setting.
- **AP6** `app/_shared/welcome/PageWelcomeHost.tsx:152` (`lib/welcome/pageWelcomeLogic.ts:57`): the podcast and speaker welcome never opens for an admin. To: as AP5.
- **AP7** `app/(app)/podcasts/[slug]/_components/panel/responsesHoles.tsx` (the page's viewer hole since 2026-10-22) and `responsesActions.tsx` (the CSV) (the access rule is `services/podcasts` `listPanelResponses`, which refuses all but admins and the show's managers; since 2026-10-16 no admin-check name is left on the page, so the structural test no longer lists it): the event responses pages (`/podcasts/[slug]/live/responses`, `/podcasts/[slug]/events/[eventKey]/responses`), open only to admins and the show's managers. To: needs a new hub section (Events; see "Podcast event forms are a hardcoded registry" below).
- **AP8** `app/_shared/share/shareImageActions.ts:96`: the hub's Generate, Regenerate and composer Server Actions sit beside the page carousel's public action and check `loadHubViewer` on the identity cookie, not `guard.ts`. To: `app/_shared/admin/` over `guard.ts`; the hub's Share section is already their only caller.
- **AP9** `app/(standalone)/c/_components/islands/PrepareCard.tsx:47` (rendered at `c/_lib/render.tsx:202`, in the page's viewer hole; `c/_lib/viewerHoles.tsx:23` passes `isAdmin`): an admin makes a catalyst invite from the page (`inviteCatalystAction`). To: the hub's Catalysts section (`CatalystsSection.tsx`, same action). Owned by the catalyst work.
- **AP10** `app/(standalone)/c/_lib/render.tsx:131`, `:130` (`CatalystView.tsx:425`): the admin outreach bar (reply draft, invite link) and the `?preview=champion` admin preview on an invite page. To: the hub's Catalysts section (copy the reply and link, open the preview, per row). Owned by the catalyst work.
- **AP11** (merged into AP12, 2026-10-22): the catalyst 404's admin preview island (`CatalystPreview`) is gone; the page's viewer hole answers an admin on a card-making link with the make-a-card screen (AP9) before the visitor's regions could 404, and the 404 is plain.
- **AP12** `app/(standalone)/c/_lib/viewerHoles.tsx:23` (the page's viewer hole, `renderCatalyst`; was `CatalystViewerSwap` + `viewerActions.tsx` until 2026-10-22): the page's viewer hole serves the admin variant of the page (AP9, AP10) as well as the catalyst's own view. To: the catalyst's own view only, once AP9 and AP10 are in the hub. Flagged, not ported (engineer, 2026-10-15); no admin check in the file itself.

## [S3][gap] Rally's + is gated to staff and hosts until it goes public (2026-10-21)

What: the + on the Rally step's "Tag key catalysts" row (BLD-2573) is the one gated control on a client page,
allowed because the feature is public-bound (playbook, Rules). Who gets it is `CATALYST_ADDERS`
(`constants/catalystResearch.ts`: admin, manager, host), read by `addCatalystAction`'s `guard` `role` and by
`AddCatalystGate`, which renders the + only in the signed-in viewer part. Fix: at public launch, let every
signed-in fan through (the guard keeps the token, the X check and the rate limit; the gate renders for any
viewer), then delete this entry and the playbook's exception line. Owner review: the lead.

## [S3][gap] The Causes section's import link opens /admin, which is offline (2026-10-15)

What: develop's Causes section links "import an organization" to `/admin` → Pledges → Organizations
(`ADMIN_PLEDGE_ORGANIZATIONS_HREF`, `lib/admin/adminLinks.ts`); v2 serves no `/admin`, so the link 404s until the
port. Fix: a hub-native import (over the organizations service) or hide the link until /admin is ported.

## [S2][gap] The hub's Tools open nothing on App Router pages (2026-10-13)

What: the Tools section (deep-dive links, manage hosts, manage sponsors, replace photo, add votes,
the pledge and boost switches) opens the page's pencil, and App Router pages have no pencil
(CLAUDE.md §3 rule 12). Since PR 18 the hub mounts with an empty tool host, so the section says the
tools are not in the hub yet instead of listing buttons that only toasted. These tools are on no
App Router page. Fix: a hub-native editor per tool (hub sections over `services/admin`), then drop
`toolHost`. Files: `app/_shared/islands/AdminHubHost.tsx`, `components/admin/hub/sections/ToolsSection.tsx`,
`components/admin/hub/data/live.ts`.

## [S3][ux] A Spin pairings round holds the page's Server Actions for minutes (2026-10-15)

What: Tools → Spin pairings runs one round per Server Action (about three minutes), and the browser
sends a page's Server Actions one at a time, so while a round runs the hub's other actions (notes,
seeding status, managers, share-image redraws) and the page's own (a vote) wait behind it. The panel
says to stay on the tab; nothing warns on the other sections. Fix: run the round as a background job
(ops-runner, see docs/routes/spin.md "Spin research runs in the Next function") that the panel polls.
Files: `components/admin/hub/sections/SpinPairingsPanel.tsx`, `services/spin/generate.ts`.

## [S3][debt] Podcast and speaker custom images have no reader (2026-10-14)

What: the nine custom slots are the nomination page's alone (share-image rebuild: the registry
gives only nomination `customSlots: 9`, the hub hides the slots elsewhere, `uploads/[slot]`
refuses podcast and speaker refs). Existing `custom_share_templates` rows for podcasts and
speakers (and their `share/hub/{podcast,speaker}/**` objects) are now read by nothing but the
hub's `cards` route, and `carousel` still accepts those kinds. Fix: a migration deleting the
rows, a storage cleanup, and the `carousel`/`cards` routes narrowed to nomination.

## [S3][ux] A hub redraw of unchanged content cannot be seen landing (2026-10-14)

What: Regenerate fires `regenerateShareImageAction` (force). When the image's content is
unchanged its key is the same, so the object already exists and the tile's first probe (2 s)
answers ok, possibly before the redraw is uploaded; the tile shows the URL with a version param
and may show the previous bytes for a moment. Harmless while the pixels are the same; it matters
only when a stored image is broken. Fix: return the object's `lastModified` with the ticket (or a
redraw marker in the key) and poll until it moves. File: `components/admin/hub/sections/SeoImagesPanel.tsx`.

## [S3][ux] A posted composer card uses the page's saved settings (2026-10-14)

What: "Use in Composer" previews the gallery tile's canvas, which shows Apply'd-but-unsaved image
and CTA overrides; the post has the server draw the same registry entry from the database, so an
unsaved override is not in the posted card. Fix: say so beside Apply, or save before attaching.
Files: `components/admin/hub/sections/ShareCardsSection.tsx`, `components/admin/hub/data/live.ts`.

## [S2][bug] Milestone notifications never fire for X-less nominees (2026-10-05)

BLD-2483 moved the vote notification (`NOMINATION_SIGNED`) onto `nominee_profile_id`
(`20261005100000`), but the milestone half of `call_nomination_signature_notifications()` still
keys on `x_handle`: the trigger counts signatures `WHERE x_handle = NEW.x_handle` (0 for a NULL
handle), and `supabase/functions/nomination-milestone-inapp-fanout` requires `x_handle`, selects
signers by it and dedupes on a `(to, podcast_id, x_handle, threshold)` index. Fix: count and fan
out by `nominee_profile_id`, carry it in the milestone metadata, and re-key the dedupe index.
Older `NOMINATION_SIGNED` rows for X-less nominees keep the bare "You voted on <show>" line; their
metadata holds no nominee identity, so they cannot be backfilled.

## [S2][perf] Admin Hub (phase 3b close) (2026-08-19)

### 2026-08-19 · Auto-posts carry no card; only composer posts do (O1 / phase 3b')
The composer attaches a real card (since 2026-10-14 drawn on the server by
`composeShareCardAction`, `services/shareCards`) while an AUTO post from `milestone-post` goes
out as text + link, relying on the page's OG unfurl: ops-runner does not draw. Two surfaces, two
looks, from one registry. Closing it means having `milestone-post` ask the Next app's draw route
for the rule's card (or drawing in ops-runner) and producing a media id. Until then the registry's `card` family is advisory for auto-posts:
`milestone_rules` names one, and nothing draws it.

### 2026-08-19 · Composer cards are never garbage-collected
`composeShareCardAction` draws the composer card at `share/hub/composer/<uuid>.jpg` BEFORE the
post is queued, because X fetches the image itself. A post that then fails, is refused by a gate, or is deduped leaves the object behind
with nothing referencing it — `milestone_posts.card_url` only records the ones that got as
far as a row. Deliberately not built: the volume is an admin clicking Post, the objects are
small, and a sweeper that deletes by "no row points at this" would race a post still in the
queue. If it ever matters, the honest shape is an age-plus-unreferenced sweep (older than a
day AND absent from `milestone_posts.card_url`), not a delete-on-failure path, which cannot
see a failure that happened in the worker.

### 2026-08-19 · `podcast-nomination-votes-notifier` is deleted here and still deployed there
The Edge Function was removed from this repo (its trigger went in `20260820100002`, the three
tables it read in `20260820100004`). The Supabase deploy workflow deploys CHANGED functions
and explicitly skips deleted ones, so the already-deployed copy stays live and
`verify_jwt = false` on staging and prod until somebody runs
`supabase functions delete podcast-nomination-votes-notifier --project-ref <ref>`. It cannot
do damage — its first query is against a dropped table — but it is an unauthenticated
endpoint that 500s, and it holds a copy of the X credentials. Its secrets are SHARED
(`nomination-signatures-slack-notifier` reads the same `SLACK_PODCAST_NOMINATION_VOTES_WEBHOOK_URL`),
so do not unset them. Runbook line in `deploy.md`.

### 2026-08-19 · The dispatch bridge has no test of its own
`supabase/functions/milestone-dispatch` now routes two bodies to two ops-runner paths, and
nothing exercises it: Edge Functions in this repo have no test harness (no deno test setup,
and the app's jest does not reach `supabase/functions`). The routing is four lines and both
ends are tested (the SQL that calls it by pgTAP, the routes it calls by ops-runner's suite),
but the seam between them is verified by reading. Worth a deno test file the day a second
person edits this function.

### 2026-08-19 · Milestone detection has no single place to observe it
Five moving parts write or move `milestone_events` — a statement trigger, three row triggers,
`detect_milestone_windows()` at :07, `reconcile_milestone_events()` at 04:20 and
`dispatch_milestone_events()` every 5 minutes — plus `dispatch_milestone_reconcile()` at
`:11,:41`. Each fails safe and each reports only into `RAISE NOTICE` or its own return value,
so "is the pipeline healthy" is currently answered by querying `milestone_events` by status
and reading `cron.job_run_details` by hand. An admin-visible counter (pending / claimed /
failed / ambiguous, with the oldest of each) would turn that into a glance; the data is all
there, it just has no reader.

## [S2][bug] Admin Hub (phase 1) (2026-08-17)

### 2026-08-17 · Admin Hub has no analytics capture (deliberate)
The hub is admin-internal (`@dlogos.xyz` only), consistent with the rest of `/admin`. If we ever want usage numbers, capture at `useAdminHub.openHub` + `setSection` (one chokepoint) with a `admin_hub_v1:*` event registered in `constants/analyticsEvents.ts`.

### 2026-08-17 · `withHubSection` return type is `Record<string, unknown>`
`components/admin/hub/logic.ts::withHubSection` returns `Record<string, unknown>`, which Next's `router.replace` query (`ParsedUrlQueryInput`) does not accept, so `useAdminHub.ts` casts at its one call site. Tighten the return type (e.g. `ParsedUrlQueryInput`) so future callers do not duplicate the cast.

### 2026-08-18 · `nomination_custom_share_templates` is owed a drop after phase 4
Phase 3a generalized custom share cards onto `custom_share_templates` (all three entity kinds) and left the legacy nomination table in place, read by `CustomShareTemplatesAdminDialog` and the three `/api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/*` routes during the cutover. Phase 4 deletes that dialog; once nothing reads the old table, drop it in a migration. Do not drop it earlier — the compat read is what keeps a guest page's existing carousel rendering while the hub is still behind its guarded route.

### 2026-08-18 · `liveSearch.ts` image helpers duplicate `useRemoteSearch.ts`
`components/admin/hub/data/liveSearch.ts`'s avatar/artwork mapping is functionally identical to `components/browse-delphi/useRemoteSearch.ts:52-72` (raw `profiles.image_url` through `getAvatarImageUrl` before the proxy, already-proxied podcast artwork passed through). Two copies of the g66/g67 rule drift into a human face wearing podcast placeholder art. The hub's copy exists because the browse hook is a React hook and the search source is not; consolidate into a plain helper both import when the hub goes live in phase 4.

### 2026-08-18 · `nomination_beneficiary_freeze_counts` has no demo-coverage decision (pledging)
`mocks/demo/__tests__/coverage.test.ts` fails on this one rpc, called from `legacy/to-port/api/v2/admin/pledges/beneficiaries/index.ts` (added in c477d2647). Not ledgered here deliberately: the decision is the pledging owner's, since only they know whether the demo needs a handler or an `OUT_OF_DEMO_SCOPE` reason. Flagged rather than silently unblocked — a coverage ledger somebody else fills in stops meaning anything.

### 2026-08-18 · custom share uploads record no dimensions
Both upload routes (`legacy/app-router/api/v2/admin/hub/uploads/[slot]/handler.ts`, the legacy `.../share-templates/[slot].ts`) now write `created_by`, but `custom_share_templates.width`/`height` stay NULL: neither route decodes the image, so there is no dimension to record and a guessed one is worse than none. Capturing them needs an image-size read at upload (header parse for jpeg/png/webp, or `sharp` — which is not a dependency of the Next app). Nothing reads the columns today; the carousel sizes from the rendered `<img>`.

## [S2][bug] Admin modal drift & cleanups (2026-06-28)

Architecture: [`docs/features/admin-ops/architecture.md`](../admin-ops/architecture.md). Final pass over the
seed Review step ↔ Manage modal for drift. Resolved this pass:

- [x] **Section failure display unified.** One copy-error button in the
  `SectionCardReview` primitive (`failure` prop): click copies full detail + sonner,
  hover shows the friendly message, no inline pill text. Both modals use it; the
  info-icon `errors` prop is now strictly per-row zod errors. Removed a duplicate
  "Saving" badge + stale `manage/SeedingModal` path header comments.

Still owed:

- [ ] **Per-section save-status badge drift.** Review shows a green check "saved"
  pill + per-section "Saving" shimmer; Manage shows plain "saved" text and surfaces
  "Saving…" only in the footer. The footer-vs-per-section split is arguably intentional
  (single batch save vs per-section review), but the SUCCESS badge should match —
  extract a shared `SaveStatusBadge` for the "saved" pill.
- [ ] **pollError + failure-toast surfacing differ.** Manage shows pollError as a
  footer pill w/ copy; seed toasts it. Failure toasts are built separately in each
  modal (both via `describeOpsError`). Consider a shared surface.
- [ ] **Commented-out Phase-7 paste stack in `useSeedingFlow.ts`** (9 blocks) is
  superseded by `PasteFromAIPopover` — delete the dead comments.
- [ ] **Legacy seed modals still live on un-migrated surfaces** — `SeedPageModal`,
  `SectionSeedDialog`, `SeedNominationModal`, `ManualEditModal`, `PasteFromClaudeDrawer`
  + the `utils/ai/parsers` stack. Retire each as its surface moves to the new
  `SeedingModal`/`ManageModal` (the podcast migration retires the podcast ones); do
  NOT bulk-delete — they have real importers today.
- [ ] **Spec §D per-section "Seed with AI" deferred.** Each section card having its own
  individual Generate button (§D in the unified-editor spec) is deferred to its own spec and PR.
  The gold "AI drafted" group in `RowListEditor` is already wired to receive `_tempId` rows;
  per-section generation will land there when §D ships.
- [ ] **Two page_config save mechanisms remain per-surface by design.** Nomination saves via
  `submitPageConfig` (direct page_config upsert path in ManageModal); podcast saves via the
  `page_layout` SeedSection bundle (`writesPageConfig` + `merge` action). The adapter interface
  (`PageLayoutCard` on*) unifies the editing UI; the save paths stay surface-specific behind the
  adapter. Not worth merging — the underlying table shapes differ (nomination: `podcast_nomination_metadata`; podcast: `podcasts`). No action needed unless a third surface is added.
- [ ] **All V3 podcast sections: subtitle null-coercion on blank-clear.** `null ?? undefined`
  coercion is systemic — all 7 V3 podcast section components use `subtitleOverride ?? "<default>"`,
  and the override helper returns `null` on an explicit blank-clear, so `null ?? default` === `default`
  for every section. An admin who clears a subtitle gets the hardcoded default back, not blank.
  Low priority — only affects an admin who explicitly clears a subtitle after setting it.
  Fix: treat `null` (explicit clear) as an empty-string override rather than coercing to
  `undefined`; requires updating the override helpers in `lib/podcast/sections.ts`.
- [ ] **`PodcastPageV2.tsx` not wired for title/subtitle overrides.** Only the live
  `V3PodcastPage.tsx` consumes `page_config.sections[].{title,subtitle}` via
  `podcastSectionTitleOverride`/`podcastSectionSubtitleOverride`. The legacy V2 page
  is not wired. V2 is slated for removal — do not backfill; remove V2 instead.
- [ ] **`PageLayoutEditor` pencil button missing `aria-expanded`/`aria-pressed`.** The per-row
  pencil toggle button has no ARIA state, so screen readers can't tell whether the title/subtitle
  editing area is expanded. Low-priority a11y gap — add `aria-expanded={open}` and optionally
  `aria-label="Edit section heading"` to the pencil `<Button>` in `PageLayoutEditor.tsx`.
- [ ] **Vestigial Accordion wrapper in `PageLayoutCard.test.tsx` (nomination manage).** The test
  at `components/admin/manage/ManageModal/__tests__/PageLayoutCard.test.tsx` still wraps the card
  in an `AccordionPrimitive.Root` and imports `@radix-ui/react-accordion` — leftover from when the
  nomination layout card was an accordion item. The card is now a plain bordered div; the wrapper
  and import are dead scaffolding. Remove them from the test.
- [ ] **`SeedNominationModal` + `Nomination*Section` inline editors use the shared `RowListEditor`
  (soft-delete UX + three-group display) and are slated for retirement.** They now render the
  shared editor instead of the deleted legacy `components/admin/RowListEditor.tsx`, which gives
  them the new UX. Remove them once their surfaces migrate to `SeedingModal`/`ManageModal`.
- [ ] **Pre-existing `renderReview` `any`-widening in `NominationCatalystsSection.tsx` (~line 398).**
  `data.rows` is inferred as `any[]`. Narrow to the catalyst row type when touching that file.
- [ ] **`handleFooterAdd` in `useSeedingFlow.ts` is dead in production.** The export at ~:605
  (defined ~:556) is unused — after the `SectionEditorCard` extraction, ReviewStep footer-adds
  go through the card's inline `addActions` (`a.apply` → `onChange`), so nothing in the app calls
  `handleFooterAdd`; only `reviewSave.batched.test.tsx` does. Follow-up: repoint the test to
  the inline add path and delete the export.

## [S2][bug] Admin Manage modal — save correctness + 404 gate (2026-06-28)

Architecture: [`docs/features/admin-ops/architecture.md`](../admin-ops/architecture.md). A batch of
Manage-modal fixes landed (single-item upsert for why_this_matters incl. `sources`, id-less rows now
classified as inserts so new items save, honest `succeeded`/`failedCount`/`pollError` save state,
poll fetch-timeout + give-up guard, custom_title editable via the batched save path, drag-reorder).
Still owed:

- [ ] **Hidden-page 404 for admins — runtime verification.** The SSR gate
  (`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, `shouldHidePage`) is logically correct: it
  404s non-admins and lets admins through, where "admin" = the `dlogos_user` cookie email. Admins were
  reportedly 404'd. Code is unchanged except a diagnostic `console.warn` on the 404 path. **Verify on
  the deploy:** (a) `DLOGOS_USER_COOKIE_SECRET` set + identical on the Next runtime that SET the cookie
  vs. that READS it in SSR; (b) the admin actually has a `dlogos_user` cookie (devtools). If admins
  legitimately can't carry that cookie, switch to a client-side gate (accepts that hidden-page HTML is
  served to anyone with the URL).

## [S2][bug] Save-gate coverage — author rowSchemas for the 3 exempt podcast sections (2026-06-28)

The save gate (`findInvalidSections` → block + sonner) only validates sections that
declare `review.rowSchema`; one without it is silently skipped (a missing required
field would reach the API). `components/admin/sections/registry/__tests__/saveGateCoverage.test.ts`
now enforces that every **editable** section (addActions or singleItem) declares a
`rowSchema` unless explicitly exempt. The live nomination surface is fully covered
(all 5 manage sections), and the podcast sections that share a review component
reuse the matching schema (`clips_highlights`/`deep_dives` → `EmbeddedMediaItemSchema`,
podcast `topics_questions` → `TopicItemSchema`).

- [ ] **Author a rowSchema for `seed_comments` when the supporter-comments seeding
  flow is built.** The section is `disabled:true` today (not seedable), so it's in
  `GATE_EXEMPT`. When the flow is finalised, add a comments item-schema, set
  `review.rowSchema`, and drop the exemption.
- [ ] **Author rowSchemas for the 3 bespoke phase-7 podcast sections** currently in
  `GATE_EXEMPT`: `categories` (singleItem category picker), `episode_breakdown`
  (nested insights/unansweredQuestions arrays), `similar_podcasts` (slug/reason rows).
  Add each as a `schemas/seeding/*` item-schema when wiring podcast seeding, set
  `review.rowSchema`, and remove the entry from `GATE_EXEMPT` (the test asserts an
  exemption can't coexist with a schema, so this stays honest).

## [S2][bug] Accordion container card — extract a reusable primitive (+ variants) (undated)

**[DELIVERED — Phase B]** `SectionCard` headless core +
`SectionCard.Review` / `SectionCard.PromptEditor` variant wrappers landed in
`components/admin/ui/primitives/SectionCard.tsx` (+ `.Review.tsx`, `.PromptEditor.tsx`).
The seeding modal was recomposed onto them with zero behavior change. Scroll-into-view
and the remaining inert slots (editable title/subtitle, empty-state, status/poll,
copy-error) are deferred to Phase C/D.

## [S3][gap] Podcast event forms are a hardcoded registry, not a hub feature (2026-10-06)

Events that take listener questions live in code (`constants/podcastEvents.ts`): Beyond Tomorrow's
SF Tech Week live panel and its Sunday debate. Each new event is a code change: a registry entry,
its artwork under `public/images/events/`, and a static short-link route under
`app/(standalone)/d/<name>/` (an `url_aliases` row can only point at a podcast, profile or
nomination page). The podcast page's banner is mounted outside the section system, so it cannot be
hidden or moved from the Manage modal, and it always shows the show's next unfinished event. Each
event's responses live at `<event path>/responses` outside the Admin Hub. The storage is already
general (`podcast_form_responses` keyed by `podcast_id` + `form_key`). Planned next (Ankit,
2026-10-07): events set up from the Admin Hub per show, with their own image (podcast artwork when
none), a podcast-page section admins can add, hide and reorder, and the registry entries moved in.

---

## [S3][cleanup] Podcast managers: known gaps (2026-09-30)

Managers (`podcast_managers`, see [admin-hub.md](architecture.md)) get the hub on their
podcast and its nomination pages, minus Milestones and Composer (they post from @dlogosxyz —
revisit once a manager can link their own X account). Deferred:

- **~35 non-`/admin` routes check `isDLogosEmail` themselves** (`embedded-media`,
  `…/nominations/[xHandle]/{catalysts,metadata,updates,media,…}`, `topics/[id]/*`, …). They serve
  the retired Pages tools; the App pages have no in-page admin tools and the hub writes through
  `/admin/manage` → ops-runner, so managers are unaffected. Move one onto `requireHubAccess` if
  an island ever needs it ([page-rpc-redesign.md §10](../../archive/2026-10-app-router-docs/page-rpc-redesign.md)).
- **Notes are shared with managers.** They were dLogos-internal; decide whether Notes should be
  admin-only on a managed podcast.
- **No "which podcasts do I manage" surface.** A manager finds the hub only on the page itself.

## [S3][gap] "View as a fan" is only as complete as the pages' admin gates (2026-09-29)

The mode hides controls gated on `useIsAdmin().isAdmin` or the nomination page's `ssrIsAdmin`
(`lib/admin/viewAsFan.ts`). Components that call `isDLogosEmail` themselves ignore it; the
page components were moved over, but a new admin control written the old way will show in fan
view. The exit banner lives in AppShell, so bare `getLayout` pages (/spin, /swipe) hide their
admin panel in fan view but carry no banner (exit from any app page). Fix: an ESLint rule
against `isDLogosEmail` in `components/` and `prototypes/` outside `useIsAdmin`.

## [S3][cleanup] `milestone_tweet_config.enabled` is read by nothing (2026-08-19)

Admin Hub phase 3b, Task 8. The column is write-orphaned: the milestone detectors, the
dispatcher and the poster all gate on `x_posting_enabled` + `test_mode`, and its one
historical reader (the `podcast-nomination-votes-notifier` edge function) lost its trigger
in Task 2. The new settings tab therefore has NO control for it — an inert switch captioned
"nothing new is queued at all" is the g133/g144 family — and `AdminMilestoneConfigSchema`
does not accept it.

The COLUMN stays: it is the legacy system's own record of whether it was ever switched on.
Fix when someone is already touching that table: drop the column, or give it a reader.

## [S3][gap] Admin Manage Modal — Phase D follow-ups (2026-06-27)

Design: [`docs/archive/superpowers/specs/2026-06-27-admin-manage-modal-phase-d-design.md`](../../archive/superpowers/specs/2026-06-27-admin-manage-modal-phase-d-design.md)
(→ folds into `docs/features/admin-ops/architecture.md` on completion). Phase D ships **additively**
— the items below are the debt it knowingly defers.

- [ ] **Fold ALL remaining nomination sections into the Manage modal as editor cards.** Phase D
  only ships editor cards for the 5 Tier-1 content sections. The rest still appear in the
  Page-Layout card (visibility/reorder/title) but have no in-modal editing — eventually they all
  should:
  - **Tier-2 (content, own modals/curation today):** `sponsor` (ManageSponsorsModal →
    `nomination_sponsors`), `hero_speaker_overlay`/hosts (ManageHostsModal → podcast `page_config`),
    `supporters` (`nomination_signatures` curation), `featured_videos` (`nomination_videos`
    curation), `deep_dive` (`podcast_embedded_media` `asset_type='link'` — cheapest; near-clone of
    `voices`), `share` (custom image templates). Each needs a registry section
    (loadRows/save/review) + ops-runner write policy + (for curation ones) partial-column update
    semantics distinct from insert/update/delete CRUD.
  - **Tier-3 (derived/layout-only):** `topics_carousel`, `stats`, `activity_chiron`, `related` —
    give them whatever config/title editing makes sense in the modal even though there's no row data.
- [ ] **Remove superseded code once Manage modal is proven** — `EditNominationLayoutModal` (+ its
  standalone trigger), left `@deprecated` in Phase D. **Resolved 2026-10-01:** `ManualEditModal`,
  `AdminManageTrigger`, `AdminFullScreenShell`, `StickyAccordionItem` and the
  `save.buildPayload`/`target`/`mode`, `SaveOperation`, `replaceRows`, `reconcileQueue`,
  `chunkOpsQueue` legacy save path are deleted.
- [ ] **Decouple the page's inline admin editors** — audit + remove the nomination page's inline
  per-section title/subtitle pencils per-affordance once the Manage modal is the proven single
  editing surface (page renders read-only for everyone).
- [ ] **Unify page_config id ↔ content/prompt id (key rename).** `manageSectionId` is the
  forward-canonical content id; page_config `id` (`context`/`voices`/`shape`) is a persisted alias.
  The manifest (`lib/nomination/sections.ts`) bridges them. Eventual fix = one data migration:
  rewrite stored `page_config` JSON keys, set `id === manageSectionId`, drop the alias field.

## [S3][dx] Manage-mode modal primitive (accordion-card sections + items) (undated)

**[DELIVERED — Phase B]** `FullScreenModal` headless stepper landed in
`components/admin/ui/primitives/FullScreenModal.tsx`. It generalizes
`AdminFullScreenShell` with a controlled stepper (step-progress pills when
`steps.length > 1`; single-step shows title only; footer = current step's
`FooterDescriptor` or render-fn). The seeding modal was recomposed onto it with zero
behavior change. The manage-mode surface (Phase D) will compose the same primitive.
