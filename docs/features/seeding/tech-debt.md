# Tech debt: seeding

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S1][security] podcasts.categories stores dirty values; profiles.categories empty on top speakers (2026-08-05)

`podcasts.categories` rows in the wild mix canonical slugs ("politics"), display
labels written where slugs belong ("Artificial Intelligence"), case/spacing
variants ("National Security"), and off-registry values ("comedy", "true crime",
"news", "business") — probed on staging's top-40 trending shows, 2026-08-05.
The browse pages rescue what they can at read time via
`normalizeCategorySlug` (constants/categories.ts), but the fix is upstream:
a one-time normalization script over stored rows + write-time filtering in the
seeding path, and either registry entries or deliberate drops for the
off-registry values ("comedy" has no registry home today). Separately,
`profiles.categories` is empty on all top-40 speakers (both popularity and
votes sorts), so /speakers' category pills/shelves render hidden until the
speaker.categories seeding backfill runs (`POST /seeding/ensure` with explicit
sections — the designed path since PR #2002). Owner: whoever runs the next
seeding ops pass.

## [S2][bug] topics: one merged "All" query, per-type tabs made lazy (2026-09-05)

- **Merged `topics_statements`/`topics_questions` into one `topics` array**
  (`get_podcast_page_bundle`, `20260905035905_get_podcast_page_bundle.sql`):
  the bundle now returns ONE both-types-together slice, `LIMIT p_limits.topics`,
  ordered `votes_count DESC, created_at DESC, (source IS DISTINCT FROM 'ai')
  DESC, id`. `total_topics`/`total_statements`/`total_questions` are unchanged
  (all three still counted over the whole podcast) — the per-type totals now
  back the Topics/Questions tab-label counts client-side instead of seeding a
  second cache entry each.
- **`ShapeDiscussionSection`'s "All" tab is now its OWN `useTopicsInfinite` call
  with no `type` filter**, not a client-side merge of two per-type queries. The
  "Topics"/"Questions" tabs are separate, LAZY per-type queries (`enabled`
  gated on `activeTab === "topics" | "questions"`) — a visitor who never opens
  either tab never fires that request. A `bundleForActiveTab()` helper routes
  upvote/edit/delete/toggle-feature to whichever query backs the active tab
  (all/featured → the merged query; topics/questions → their own), because
  once the per-type queries are lazy, routing by item TYPE alone (the old
  approach) could optimistically update an empty, never-fetched per-type cache
  while the visible list stayed stale. Guest (`prefetchedTopicData`) mode is
  untouched — it still merges its two prefetched arrays client-side, same as
  before.
- **Per-type tab-label counts before that tab has ever been opened are an
  ESTIMATE, not the real total.** Once "Topics"/"Questions" has been opened at
  least once, its own query's `totalCount` (a real server count) takes over;
  until then, the label counts rows of that type within the already-loaded
  merged page (no extra fetch). A podcast with many topics of one type
  entirely outside the first `TOPICS_PAGE_SIZE` (5) merged rows will
  undercount that tab's label until it's opened. Threading the RPC's real
  `total_statements`/`total_questions` through SSR props instead (so the label
  is exact from first paint) was considered and deferred — no consumer needs
  it today and it would mean a third prop path down `V3PodcastPage` ->
  `ShapeDiscussionSection` for a label-only refinement.
- **`get_topics_with_stats` ai-tiebreak reordered** (same migration file,
  `20260905035905_get_podcast_page_bundle.sql`): AI-ness moved from the LEADING
  ORDER BY term to a late tiebreak (after the sort's own metric and recency,
  before `id`) — matches the literal ask ("first votes, then most recent, then
  non-ai-suggested stuff") and keeps this function's `most_upvoted` branch
  byte-identical to the bundle's merged `topics` ordering, since the bundle is
  page 1 of this list and this function serves page 2. `mocks/demo/supabase/
  rpcs/topics.ts`'s comparator was updated to match (verified in
  `mocks/demo/__tests__/rpcHandlers.test.ts`'s "ordering: votes -> recency ->
  non-AI preferred -> id" cases, which hand-build ties at every level since the
  shared fixtures don't happen to collide on votes/date).

- **`search-sync` treats a short PostgREST page as end-of-data, so an oversized
  batch size silently truncates a full rebuild.** `streamRowsById` ends with
  `if (rows.length < currentBatchSize) break;`. PostgREST caps a response at
  `max-rows` (1000), so any `ELASTICSEARCH_SYNC_BATCH_SIZE` above that makes the
  *first* page come back short, the stream stops, and the sync builds a
  1000-document index, swaps the alias onto it and logs success. Observed live:
  batch 5000 produced `totalProcessed: 1000, successfullyIndexed: 1000` for both
  podcasts and speakers. On a live cluster that quietly replaces a 2.8M-document
  index with a thousand rows. This change clamps `batchSize` to 1000 so it cannot
  be triggered by config, but the underlying loop is still wrong: it cannot tell
  "the server capped me" from "there is no more data". The real fix is to page
  until a request returns zero rows, or to compare against the count we now
  already fetch. Left out of this change to keep it reviewable.

## [S2][bug] Auto-seeding a podcast/speaker's missing tag regenerates its categories too (2026-09-02)

`legacy/to-port/api/v2/autoseed.ts` and `services/seeding/missing.ts` (ops-runner's checks since 2026-10-16)
now require "at least one category AND at least one tag" for podcast/speaker taxonomy
(`isTaxonomySatisfied`, `constants/taxonomy.ts`). There's no tags-only prompt for
podcast/speaker (only `nomination.tags` is tags-only, since a nomination has no
categories column to protect), so a categorized-but-tagless podcast/speaker still
re-fires the combined `podcast.categories`/`speaker.categories` section, which
regenerates the categories from a fresh LLM call alongside the new tag. Low risk in
practice (the same prompt over the same unchanged description/bio tends to converge
on the same categories), but a genuinely hand-picked category on an entity nobody has
viewed since it was picked could be silently overwritten the first time someone lands
on the page. Fix, if it ever bites: a tags-only `podcast.tags`/`speaker.tags` prompt +
section mirroring `nomination.tags` (schema/write-policy support already exists —
`podcastsUpdateSchema`/`profilesUpdateSchema` are `.partial()` and a bare
`{tags: [...]}` update only touches that column — it would need a new `PromptKey` +
`ai_prompts` migration).

## [S2][bug] Nominate flow live search - categories and trending windows (2026-08-10)

- **`/api/v2/podcasts` accepts a `category` param but ignores it on the list branch.**
  The param is only forwarded to the Elasticsearch *search* path, so without a `search`
  term it does nothing. Verified against prod: `?category=technology`, `politics`,
  `health` and `comedy` all return the identical first four podcasts. The nominate
  rail therefore filters client-side over a 100-row pool (the endpoint's cap) rather
  than a 12-row page, which is honest but wasteful. The real fix is to apply the
  category to the list branch's query server-side, then the rail can drop the pool.
- **Speaker categories have zero coverage, so no speaker-side category filter exists.**
  Measured on prod 2026-08-10 via the /speakers SSR payload: 84 speaker rows carry a
  `categories` array and all 84 are empty. `get_user_list` does not return categories
  at all (the browse loader does a separate `profiles.select("id, categories")`
  lookup). The filter lights up for speakers the moment the speaker-taxonomy seeding
  backfill runs - the section already exists from the categories/tags work; nothing
  new needs building, it just needs running.
- **Podcast `categories` values are dirty and must go through the normalizer.** The
  column holds a mix of canonical slugs, display LABELS written where slugs belong
  ("Artificial Intelligence", "Film & Media"), and values that were never in the
  registry ("comedy", "true crime"). `normalizeCategorySlug` rescues the first two and
  drops the third. Never read the column raw: an off-registry value mapped onto a
  near-miss slug misfiles the show, which is worse than not filing it.

## [S2][bug] `nomination.catalysts` prompt outage (FIXED) + what still isn't guarded (2026-08-04)

**Fixed:** `20260804130000_fix_catalysts_prompt_undeclared_x_handle.sql`. All three
2026-07-29 catalyst migrations rewrote `ai_prompts.user_prompt` **wholesale** from a copy
taken before `20260727140000` removed `{{x_handle}}`, so each reintroduced a token
`constants/ai_prompt_registry.ts` no longer declares. `interpolate()`
(`ops-runner/src/services/prompts/index.ts`) throws on any template token missing from the
hydrated map, so **`nomination.catalysts` failed 100% of generations in production** —
campaign-activate and the admin Seeding modal alike — with "Missing template variable:
x_handle". Both live activations of 2026-07-31 show it. The same overwrite also silently
dropped `{{guest_identity}}` and `{{campaign_context}}`, reverting two earlier
prompt-quality fixes. An audit replaying every `user_prompt` write across all migrations
against the registry (18 prompt keys) found **no other key affected**. That audit is
conclusive for the wholesale-`UPDATE` writes, which parse exactly; for the multi-key
`INSERT` seeds it is indicative only — see the guard's scope gaps below.

**Rule this establishes:** a migration that touches `user_prompt` must assert its own
outcome in SQL (`DO $$ … RAISE EXCEPTION`). `20260727140000`/`20260727160000` both did and
were safe; the 07-29 trio didn't and shipped a broken prompt unnoticed, because a `SET`
cannot fail — the damage only appears at generation time, in production.

**Remaining debt — the new guard's deliberate scope gaps.**
`constants/__tests__/aiPromptTemplateTokens.test.ts` checks, per prompt key, that the
**last wholesale assignment** (`SET user_prompt = E'…' WHERE … key = '<one key>'`) uses
exactly the tokens that key declares. It deliberately does **not**:

- **parse multi-key INSERT seeds** — picking the `user_prompt` literal out of a
  multi-column tuple needs a heuristic, and a draft using one silently misread two keys.
  A guard that misreads is worse than no guard, so those are skipped.
- **follow incremental writes** (`|| '…'` appends, `replace(...)` splices) — same reason.
  Both existing ones carry their own in-migration assertions; that convention is the
  primary defense and this test is only the backstop for the overwrite case.
- **read the database.** The admin API upserts the active row in place, so a hand-edited
  prod prompt can still drift from what the migrations say. Closing that needs a
  runtime/CI check against the live row, not a repo test.

**Related, already fixed by someone else:**
`constants/__tests__/aiPromptRegistry.test.ts` asserted a flat 5-var `declaredVars` list
for `nomination.embedded_media`/`updates`/`catalysts`, but catalysts gained a 6th
(`catalyst_kind_instruction`) on 2026-07-29 — so the one suite guarding that key's
variables sat **red from the day the breaking migrations landed** and nobody read the
failure. `feature/bld-2419` (PR #2002) relaxed it to `expect.arrayContaining(BASE)` while
this fix was in flight, which un-reds it but also means the assertion no longer notices a
key's variable set *changing* — only that the base five are still present. Living with
that: the fatal direction (a template token the registry doesn't declare) is now covered
by `aiPromptTemplateTokens.test.ts` instead, which is where it belongs.

**Not code:** the same 2026-07-31 runs show 8 sections failing across all three pages with
"the provider is out of credits or quota" — every one of them a **claude**-backed prompt
(every grok-backed section ran). The fail-fast/no-retry credit path worked as designed;
the Anthropic balance needs topping up and someone should own that alert.

## [S2][bug] Categories + tags taxonomy (2026-08-01)

- **The ops-runner response envelope has no `message` field.** The [api playbook](../api/playbook.md) ("Helpers") states "The same
  `{success, data, message, error}` shape is used by the `ops-runner` worker responses",
  but `ops-runner/src/http/respond.ts` defines only `{success, error, data}`. Found while
  adding `POST /seeding/ensure`, which therefore cannot return a user-facing `message`
  the way an app route does. Adding the field is additive and small, but it changes the
  shape every worker route returns and the app-side client types, so it was not folded
  into this feature. Either add `message` to the worker envelope or correct the api playbook.
- **`checkMissing*Sections` cannot express "has categories but no tags".** The generalized
  `POST /seeding/ensure` route works around this with its explicit `sections` list, which
  bypasses the missing-check entirely — that is how a tags backfill is requested. A
  cleaner fix would be per-COLUMN missing-checks so a gap-fill could add tags without
  replacing hand-picked categories, at which point the backfill would need no special
  casing.

- **Tag synonym fragmentation is accepted, not solved.** Tags have no registry, and
  dedupe is normalization-only (`tagDedupeKey` in `constants/taxonomy.ts`): trim,
  collapse whitespace, fold case and punctuation. So `"AI Safety"`, `"ai safety"` and
  `"AI-Safety"` collapse, but `"AI Safety"` and `"AI Alignment"` do not — and **cannot be
  reconciled later**, because nothing records that two labels meant the same thing. The
  alternative considered and declined was injecting the distinct tags already in use
  into the prompt ("reuse an existing tag if it fits"), which converges the vocabulary
  at the cost of one query per generation. Revisit if the tag set gets noisy: the
  cheapest retrofit is that prompt injection, since it needs no schema change.
- **`podcast.categories` prompt key and the `categories` section id both now carry
  tags.** The names are imprecise (a `speaker.categories` / `nomination.tags` pair was
  added alongside them). Deliberate: renaming the prompt key rewrites the live
  `ai_prompts` row's primary key, and any deploy window where the app requests a key the
  DB lacks 404s every generation; the section id is additionally the admin-tracker RPC
  flag and the `checkMissingPodcastSections` key, so renaming ripples into another
  migration. The admin-facing labels say "Categories & Tags". Collapse the names if/when
  section_id == prompt_key (already tracked below).
- **Podcasts and speakers that already have categories will not auto-acquire tags.**
  `checkMissingPodcastSections` / `checkMissingSpeakerSections` gate on categories only,
  because the taxonomy section is an `update` that REPLACES both columns — treating a
  categorised-but-untagged subject as "missing" would overwrite an admin's hand-picked
  categories with fresh model output just to add tags. Backfill is therefore an explicit
  request, which is what the planned generalized `POST /seeding/ensure` (sections filter)
  is for. Nominations have no such conflict (tags are all they seed), so they are gated
  on tags directly.
- **The tag cap is enforced at the write step, not in the schema.** Categories hard-fail
  a generation when over the cap; tags do not, because a schema max counts RAW entries
  while the meaningful count is post-dedupe — four tags that dedupe to three are fine,
  and failing there would lose the good categories with them. `filterToValidTags` is the
  single authority. Consequence: a systematically over-generating tag prompt is silently
  truncated rather than surfaced. Acceptable while the cap wording is generated from the
  same `TAXONOMY_CAPS` entry the schema uses; revisit if prompts are ever hand-edited
  away from it.
- **`resolveNominationCategories` changed behavior (2026-08).** Fallback when podcast and
  guest share no categories went from "the speaker's own" to their UNION, capped at
  `NOMINATION_DISPLAY_MAX_CATEGORIES`; and a guest with no categories now inherits the
  show's rather than rendering blank. This changes what live v3 leaderboard cards and the
  pinned nomination display. Pinned by tests in `constants/__tests__/categories.test.ts`.

## [S2][bug] X-less nominee seeding in ops-runner (2026-07-27)

- **[RESOLVED] The nominee-identity re-key was only half-applied, so ALL
  nominee-scoped campaign seeding was failing — not just X-less.** `8cfdfd1c6`
  re-keyed `ops-runner/src/campaigns/seeding/sections.ts` onto
  `nominee_profile_id`/`speaker_profile_id` but left the write contract untouched.
  The `.strict()` insert schemas in `schemas/admin-ops/` had no such field, so
  `validateOperations` rejected every row with `Unrecognized key(s) in object:
  'nominee_profile_id'` — all 5 nomination sections plus `speaker_embedded_media`,
  for handled and X-less nominees alike. It read as "sometimes fails" only because
  the 7 podcast-scope sections have no nominee and `runCampaignSeeding` is
  best-effort per section, so activation reported partial success. Fixed by adding
  the identity fields to the shared schemas (+ `requireNomineeIdentity`),
  `matchableColumns` in `services/writes/policy.ts`, and migration `20260727120000`
  (x_handle nullable + widened CHECK on the 3 tables that had no storable value for
  an X-less nominee). **Lesson:** `sections.ts` and `schemas/admin-ops/` are two
  halves of one contract; the existing `campaignRunSeeding.test.ts` asserted
  `status: "seeded"` and did NOT mock `validateOperations`, so it should have caught
  this — it was presumably left red. Keep that test unmocked at the validate layer.
- **[RESOLVED] `ops-runner`'s `similar_podcasts` campaign section had never worked**
  (found while verifying the above; pre-existing and unrelated to X-less).
  `sections.ts` declared it `action: "update"` writing a top-level
  `podcasts.similar_pods` column, but similar pods live inside
  `podcasts.page_config` — the app writes them with `action: "merge"` and
  `patch: { similar_pods }` (`constants/seedSectionRegistry.ts`), and
  `checkMissingPodcastSections` reads `page_config.similar_pods`. So the section was
  reported "missing" on every activation, attempted, and always failed validation
  with `Unrecognized key(s) in object: 'similar_pods'; non-updatable column(s):
  similar_pods`. Fixed by adding `merge` to `CampaignSeedSection["action"]` and a
  `buildMergeOp` branch in `runCampaignSeeding.seedOneSection` (`{id, ...patch}`
  split, mirroring `buildUpdateOp`) — merge, not update, so the sibling
  `page_config` keys other sections write are not clobbered. It went unnoticed
  because no test in `campaignRunSeeding.test.ts` puts `similar_podcasts` in the
  missing-sections list; `campaignSeedSections.test.ts` now asserts the action
  directly. **Lesson:** a section's `action` is part of its contract with the write
  policy — assert it, since `formatRows` tests alone pass happily while the op the
  row ends up in is rejected.
- **[RESOLVED] The app's admin save path is now profile-keyed.** Nomination sections
  in `constants/seedSectionRegistry.ts` wrote `x_handle` only and upserted on
  `onConflict: "podcast_id,x_handle"` / `"podcast_id,x_handle,name"` — targets that
  can never match an X-less row once `x_handle` is nullable (Postgres NULLs are
  distinct), so the upsert would silently insert a duplicate instead of updating.
  All five now go through one `nomineeIdentity(ctx)` helper (plus
  `topicSpeakerIdentity` for `topics`) that returns the identity fields AND the
  matching conflict column together, preferring the profile id and falling back to
  the handle — so legacy handle-only nominees produce byte-identical ops.
  `requireHandleForSection`/`requireProfileIdForSection` were collapsed into
  `sectionContextRequirements`; the old pair was error-prone because "profile id
  required" also silently meant "podcast id NOT required". `SpeakerInfo` gained an
  optional `id`. NOTE: the nomination page must pass `nominee.id ?? resolvedNominee.id`
  — `nominee.id` ALONE is always undefined (see the next entry), which silently made
  this entire path dead on first attempt.
- ~~**The nomination review/manage READS are still handle-keyed — and fail UNSAFELY.**~~
  **Resolved 2026-10-01:** the routes now resolve a slug / profile id, and the Manage
  loaders name the nominee through `nomineeRef` / `nomineeFilter` (throwing when there
  is nothing to name them by); Manage is un-gated for X-less nominees. The history:
  This is why "Manage page" stays gated on `speaker?.x_handle` while "Seed with AI"
  is un-gated for X-less nominees: the seeding flow never reads existing rows, but
  every nomination section's `manage.loadRows`
  (`components/admin/sections/registry/nomination/*`) does, via
  `/api/v2/podcasts/[id]/nominations/[xHandle]/{catalysts,updates,metadata}`,
  `/api/v2/embedded-media`, and `/api/v2/topics`. None resolve a profile id or slug
  (the first two are pure `.eq("x_handle", …)`; `/topics` passes
  `speaker_x_handle || null` into an RPC). With an empty handle they do NOT error —
  they drop the nominee filter and return **podcast-level or another nominee's**
  rows, which an admin could then edit or delete from the Manage modal. Migrating
  them to accept `nominee_profile_id`/slug (and pointing `nominationBase` /
  `loadRows` at it) is the remaining chunk; un-gate Manage in the same change, not
  before.
- ~~**`constants/seedSectionRegistry.ts`'s dead `formatRows` is now also identity-stale.**~~
  **Resolved 2026-10-01:** deleted, with the handle-keyed section `onConflict` values. The history:
  It still writes `x_handle: ctx.x_handle` / `speaker_x_handle: ctx.x_handle` with
  handle-keyed `onConflict`, i.e. it would fail for an X-less nominee if it were ever
  wired up. Left untouched deliberately (it has no live caller — see the entry above
  — and its unit tests assert the current shape), but this is one more reason to
  delete it rather than revive it.
- **`nomination_videos` still has the `x_handle NOT NULL` + `LIKE '@%'` CHECK wall**
  that `20260727120000` cleared on the other three tables (already logged at
  `7304d765c`). Deliberately excluded — it is not part of any seeding path. Relax it
  the same way when X-less recording matters.

## [S2][bug] DeepSeek / Google LLM providers (2026-07-27)

- **`worker/`'s DeepSeek model id is retired and the episode pipeline is broken.**
  `worker/src/jobs/llm.ts:27` hardcodes `model: "deepseek-chat"`. DeepSeek retired
  `deepseek-chat` / `deepseek-reasoner` on **2026-07-24 15:59 UTC**; both now return
  HTTP 400, so every breakdown job on the Railway `episode-worker` fails at the LLM
  call. **Fix:** swap to `deepseek-v4-flash` (or `-v4-pro`) and update
  `worker/src/__tests__/llm.test.ts`. Left out of the ops-runner provider change only
  to keep that diff scoped — this is a live prod outage, not cosmetic debt, so it
  should be the next thing anyone picks up.
- **`worker/` duplicates provider/model knowledge.** It has its own `pickProvider`
  with inline URLs and model ids, unaware of `constants/providers.ts` +
  `constants/aiModels.ts` (both zero-dep shared contracts it could import the same way
  ops-runner does, through `@/constants`). That duplication is exactly why the retired id sat
  unnoticed. Collapse when `worker/` is next touched — or when its loop is absorbed
  into ops-runner behind `RUN_MODE`, whichever lands first.
- **Three near-identical chat.completions provider bodies.** `providers/openai.ts`,
  `providers/grok.ts` (non-search path) and the new `providers/deepseek.ts` build the
  same messages array, the same `temperature`/`max_tokens` spreads, and the same
  usage-mapping return. Deliberately left as three files to match the existing
  one-file-per-vendor shape rather than reorganize outside this task. Factor a shared
  `openAiCompatible(generate)` helper (base URL + key + default model as the only
  inputs) when a fourth OpenAI-compatible vendor shows up.
- **`params.timeout_ms` is honored only by `providers/google.ts`.** The SDK-based
  providers set their timeout once at client construction from
  `config.llmRequestTimeoutMs`, so a caller cannot ask for a shorter deadline on a
  single call the way `webPeopleSearch` does for Gemini. Promote it to a real
  `GenerateRequest` field and support it everywhere if a second caller needs it.
- **`AI_MODELS.deepseek` breaks the most-capable-first ordering.** `defaultModelFor`
  returns `AI_MODELS[p][0]`, and deepseek lists `v4-flash` before `v4-pro` on purpose
  (it is `DEFAULT_PROVIDER`, so cost dominates). If a future entry needs both "newest
  first" and "cheapest default", the ordering convention has to become an explicit
  `default: true` flag instead of array position.

## [S2][bug] Seeding hardening audit (2026-06-28)

Architecture: [`docs/features/seeding/architecture.md`](architecture.md). Audit of the
ops-runner seeding + admin-management pipeline. Resolved this pass:

- [x] **Stuck-job lifecycle (C1–C3).** `markRunning` moved inside the handler try;
  status writes retry with backoff (`runStatusWrite`); Supabase request timeout
  (`makeTimeoutFetch` + `config.supabaseRequestTimeoutMs`); terminal `markFailed`
  failure is logged-and-swallowed (no silent queue rejection), reaper still backstops.
- [x] **No retry on out-of-credits.** `isOutOfCreditsError` → fail fast with
  `OUT_OF_CREDITS_MESSAGE` instead of burning generation attempts.
- [x] **Catalysts contract mismatch.** `schemas/admin-ops/nominationCatalysts.ts`
  relaxed from `.url()` to `.max(500)` to match the seeding schema / `formatRows`.
- [x] **Env-gated guardrails + debug mode.** `services/appConfig` (gated by
  `app_configs.environment`) + `seed.ts`/`manage.ts`; ops-runner debug generation
  (`debugGenerate`/`debugFixtures`). Non-prod only. Keys: `admin_management_disabled`,
  `ops_runner_seeding_debug` (default ON in non-prod). No seeding kill-switch — debug
  covers it.
- [x] **`pollError` parity.** The SeedingModal flow (`useSeedingFlow`) now toasts a
  save-poll give-up like the Manage modal already did.

Still owed:

- [x] **[RESOLVED] Hydration is now surface/section-aware.**
  `services/seeding/hydrateVariables.ts` `buildSeedVariables` derives the needed vars
  from the section's `declaredVars` via one resolver map (each var declares its data
  source: `podcast` row / nominee `profile` / none) and fetches only those sources — so
  podcast sections never trigger a profile lookup and the returned map is exactly the
  declared vars. One shared framework, not two copies. (TDD: `hydrateVariables.test.ts`.)
- [x] **[RESOLVED] Podcast seed pipeline pieces landed.** `podcast.{description,categories,
  host_and_socials}` now have `ai_prompt_registry` entries, seed schemas
  (`schemas/seeding/podcast*`), admin-ops write schema (`schemas/admin-ops/podcasts.ts`
  → `podcasts` UPDATE policy, allowlisted columns matched by id), `SEED_SECTIONS`
  formatRows/buildWriteOps (server-stamped), `SECTION_ADAPTERS`, `debugFixtures`, an
  `ai_prompts` migration, and a podcast-page mount of `SeedingModal`/`ManageModal`
  (`surface="podcast"`). The legacy `ManualEditModal`-wired podcast sections were
  removed from the active `PODCAST_SECTIONS` (see "legacy podcast registry sections"
  below).
- [x] **[RESOLVED] `podcast_description` now on `PodcastInfo`.** `PodcastInfo` carries
  `description`/`host`/`host_x_handle`/`categories`/`social_links`; the podcast V2/V3
  mounts pass them, and the modal context + `promptPaste.buildPromptVars` fill
  `{{podcast_description}}` and the `{{category_registry}}` taxonomy block.
- [x] ~~**`SeedSection.formatRows` is a no-op for page_config/merge sections.**~~ **Resolved 2026-10-01:** `formatRows` was removed from the app's `SeedSection`. The
  `SeedSection` contract's `formatRows` ("map generation output → table rows for
  insert") doesn't fit page_config sections (`similar_podcasts`, `host_and_socials`,
  `page_layout`), whose real write is the `merge`-action `buildWriteOps`; their
  `formatRows` returns a synthetic `[{id, ...patch}]` the new save path never uses
  (kept only for the legacy seed-save path + tests). *Fix later:* make `formatRows`
  optional on `SeedSection`, or split the interface into insert-shaped vs
  merge/update-shaped sections.
- [ ] **Podcast admin-modal full consolidation (in progress).** Spec:
  `docs/archive/superpowers/specs/2026-06-29-podcast-admin-modal-feature-parity.md`. Goal:
  ONE Seed + ONE Manage modal for every podcast-page editable. **Landed:**
  description, categories, multiple hosts (`page_config.additional_hosts`), similar
  podcasts, and the `page_config` shallow-merge write primitive (worker `merge`
  action + `merge_podcast_page_config` RPC + `PodcastPageConfigSchema`).
  **Remaining (all specced):** the **Layout card** (`page_config` visibility/order,
  hero toggles, hide-page, pledge/boost — the "can't edit page_config from Manage"
  gap) + a podcast section manifest; `clips_highlights` / `deep_dives` (relax
  `podcast_embedded_media.x_handle` to allow podcast-level rows); podcast
  `topics_questions` (distinct `section_id` to avoid the SEED_SECTIONS collision
  with nomination); and `featured_episode` (episode-picker SetupComponent +
  transcript hydration). **Do NOT delete** the legacy surfaces below until the new
  modal reaches parity and is proven in prod — they remain the working path for the
  not-yet-migrated capabilities; flag `@deprecated` only as each capability moves.
- [ ] **Legacy podcast edit surfaces to retire (after parity, not now).** Keep
  working; flag + remove later: `components/admin/SeedPageModal/*` (page seeder),
  `components/podcast/v2/EditPageLayoutModal.tsx` (layout — still the ONLY page_config
  editor until the Layout card lands), `components/podcast/PodcastEmbeddedMediaManager.tsx`,
  `components/admin/SetHostsPodcastModal.tsx` (note: that one is a profile→podcast
  "hosts" link, a different concern — may stay).
- [x] **Legacy podcast registry duplicates deleted (2026-06-29).** The dead
  `registry/podcast/{similarPodcasts,categories,clipsHighlights,topicsQuestions,deepDives}.ts`
  files (old `ManualEditModal`/`SaveOperation` versions, superseded by the shipped
  `*Section.ts` ports) have been removed. **Still owed:** `episode_breakdown` is the
  one unported podcast section — its legacy `registry/podcast/episodeBreakdown.ts`
  (+ `EpisodeBreakdownReview`/`EpisodeBreakdownSetup`) is kept as the porting scaffold;
  port it onto the new pipeline (11-step recipe, transcript-backed Setup) then delete
  the scaffold. The orphaned `CategoriesReview`/`SimilarPodsReview`-style shared review
  components no longer referenced by any section can also be swept.
- [ ] **`seed.save.test` mocks the wrong opsRunner path (pre-existing).** 5 cases in
  `legacy/pages-router/__tests__/app-api/admin/seed.save.test.ts` fail on `develop` because the test
  mocks `@/services/opsRunner` (index) but `runSaveJob` calls `submitWrite` from
  `@/services/opsRunner/client`; the mock never applies, so the real client runs and the
  ops come back undefined. Fix the mock to target `@/services/opsRunner/client` (or have
  runSaveJob import from the index). Not touched by the podcast-seeding work.
- [ ] **Remove the dead `POST /jobs/:type` route** (`ops-runner/src/http/routes/jobs.ts`).
  It enqueues straight to `InMemoryQueue` **bypassing the DB** (no row, no jobId, handler
  expects `payload.jobId`), violating the `defineBackgroundJob` SOP. Unused — the app
  submits via `/ai/generate` + `/admin/write` and polls `GET /jobs/:id`. It's a latent
  landmine (someone will copy it as "the pattern"). Delete it (keep the `GET /jobs/:id`).
- [ ] **No periodic stale-job sweep.** Only the boot reaper fails orphaned non-terminal
  rows; a job stranded mid-process (now far less likely after the hardening above) isn't
  swept until the next restart. Consider a periodic sweep / per-instance scoping if
  ops-runner is ever horizontally scaled.
- [ ] **`section_id → prompt_key` registry collapse.** `seedSectionRegistry` keys on
  `section_id` and maps to `prompt_key`; once they're unified the bridge map disappears.
- [ ] **`adminWrite` route raw error shape.** `ops-runner/src/http/routes/adminWrite.ts`
  returns a hand-built `{success:false,...}` instead of `errorResponse()`.
- [ ] **Seed/manage routes omit user-facing `message`** on the happy path
  (`successResponse(data)` without a message) — minor envelope-adoption gap.

## [S2][perf] Ops-runner — debug/stub seeding gate (no AI credits) (undated)

*(Revisit when wiring podcast-page seeding — see note above.)*

- [ ] **Add a gate to ops-runner that stubs LLM generation for debugging.** When enabled
  (env flag, e.g. `SEED_DEBUG_STUB`), the AI-generate path **skips the real provider call**
  and returns **dummy data shaped exactly like a real result** (schema-valid per the
  prompt key's `outputSchema`), as if it came from the LLM. Lets us exercise the full
  seeding flow on **testnet/staging without burning AI credits**. **Emulate real latency:**
  wait a randomized delay (a few dozen seconds up to ~1 minute) before returning so the
  modal's queue/poll/timer behavior matches a real run. Keep it fail-closed (off by default;
  never stub in production). — `ops-runner/src/queue/handlers/aiGenerate.ts` (or the LLM
  service seam), `ops-runner/src/config.ts`.

## [S3][cleanup] The hub's Key Catalysts editor still writes catalysts through /admin/write (2026-10-21)

What: research, campaign seeding, the hub's invite and Rally's + add catalysts through one core
(`services/catalysts` `addCatalysts`, since 2026-10-21); the seeding/manage modal's Key Catalysts save
(`components/admin/sections/registry/nomination/catalysts.ts`, `services/seeding/saves.ts` → ops-runner
`/admin/write`) still inserts, edits, reorders and deletes rows through the generic executor, so its inserts
skip the core's one-row-per-person rule. Fix: a catalysts save over the core for inserts (edits and deletes
stay row writes), then drop `nomination_catalysts` inserts from `WRITE_TABLE_POLICY`. Changes an admin tool:
the lead reviews.

## [S3][gap] Taxonomy auto-seed: the existence check lives in the app, not ops-runner (2026-10-03)

`POST /seeding/ensure` seeds an explicitly named section whether or not it already has data,
so every caller has to check first or it regenerates (and overwrites) categories/tags that
exist. Today that check is in the app, in three places: the App Router pages decide during SSR
from the row they already read (`app/_shared/lib/seedMissingTaxonomy.ts`; the podcast,
profile and nomination-core reads must keep selecting `categories`/`tags`), the vote route
re-reads podcast, guest and nomination taxonomy on a new vote
(`services/seeding` `missingTaxonomyAfterVote`), and the podcast page's suggest dialog reads it
(`autoseedMissing`). All three use `services/seeding/taxonomy.ts`. Fix: ops-runner checks existence
itself for the taxonomy sections (skip a section whose target already has categories AND
tags, `isTaxonomySatisfied`), then drop the app-side reads and send the ensure on every vote,
not only a new one, and on every page view.

Bulk vote imports (`POST /api/v2/external/upload-votes`) seed nomination tags only on a
nomination's FIRST vote (`importVotes` `firstVotes`: a new signature numbered 1), with no read, since a nomination with no earlier votes has no tags.
So an imported vote on an existing nomination that still has no tags does not seed it (a page
view does), and the show's and guest's categories/tags are not seeded from an import. Fix: the
ops-runner check above, then one bulk seed per import (one job over the import's (podcast,
nominee) pairs, covering show and guest too).

## [S3][gap] ops-runner Gemini calls with search may not be searching (2026-09-28)

`ops-runner/src/services/llm/providers/google.ts` sends one `generateContent` call carrying the
prompt's full output spec plus `google_search`. The app measured on 2026-08-18 that such a call
makes ZERO search queries and answers from training data (comment in
`services/webPeopleSearch/provider.ts`), which is why the web search uses two calls. Polls'
grounded probe (`polls.trending_probe`, `services/polls/generate.ts`) goes through this single
call, so "has there been news about X" may be answered from memory. The provider also still
calls AI Studio with `GEMINI_API_KEY`, which answers 402. Fix: the catalyst-research work adds
an Agent Platform endpoint and a two-call mode keyed on a registry `researchBrief`
(docs/archive/superpowers/specs/2026-09-28-catalyst-research-design.md); give `polls.trending_probe` a
brief and check `searches > 0` in its stats.

## [S3][gap] correction: `RecentVotes`'s `isMounted` gate is not a CLS source (2026-09-17)

An earlier pass on this page's layout shift ranked `components/RecentVotes.tsx`'s
`isMounted` gate (`!isMounted || isLoadingNominations ? <RecentVotesSkeleton /> : …`,
added to dodge a hydration mismatch from the carousel's old `window.innerWidth` dependency
— since fixed, see the carousel entry above) as **"the biggest remaining shift."** Traced
further before acting on it: it isn't one, and removing it would have been a no-op change
mistaken for a fix.

`isMounted` and `isLoadingNominations` are OR'd into the same skeleton condition. This
component has **no SSR seed at all** — its `useSWR` call has no `fallbackData` — so
`isLoadingNominations` is `true` from first paint through however long the client fetch
takes, on every render regardless of `isMounted`. `isMounted` flips `true` on the very
first effect pass, essentially immediately, well before the fetch resolves. So the
skeleton shows for exactly the same duration either way; there is no extra transition,
no extra shift, and no visible difference between having the gate and not having it.

**What an actual fix would require** is out of scope for a nomination-page CLS pass:
`RecentVotes` is not nomination-scoped data (it's a global "recent votes across dLogos"
feed) and is rendered from three separate pages (`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/
index.tsx`, `legacy/pages-router/components/podcast/v2/PodcastPageV2.tsx`, `legacy/pages-router/components/ui/pages/
ExplorePage.tsx`). SSR-seeding it for real would mean adding the same server-side fetch +
`fallbackData` wiring to all three call sites consistently, not a one-line change on this
page alone — logged here rather than done as a drive-by on the wrong page.

## [S3][gap] nominate flow's rails ignore Most Votes / Categories while searching (2026-09-09)

- **`SelectRail`'s "Most Votes" tab and Categories filter are inert once a query is
  typed, for both rails, and it isn't fixable client-side.** `useSpeakerRail` /
  `useShowRail` (`prototypes/nominate/components/useLiveRails.ts:190-273`) switch to
  the search endpoints the moment `query` is non-empty, and those endpoints don't take
  a sort/tab param at all — clicking a tab while searching just re-fetches the same
  search results under a different cache key. Worse, the data to sort by client-side
  isn't in the response either: `profileToSpeaker` (speaker search rows) explicitly
  nulls `openCount`/`totalVotes` — *"Counts stay null DELIBERATELY: this endpoint
  selects identity columns only... Zero would be a claim; null is the truth"*
  (`liveData.ts:380-389`) — and `podcastToShow`'s doc comment says show search is
  "Elasticsearch-backed and returns basic details only, so totals are absent there"
  (`liveData.ts:403-408`). Speaker categories are explicitly nulled during search too
  (`activeDomain = searching ? null : domain`, `useLiveRails.ts:186`, rows carry no
  `categories` field at all). Show categories are NOT nulled during search
  (`useLiveRails.ts:254,271` keep filtering by domain) — implying it's meant to work —
  but whether the ES-backed show-search route actually returns `categories` per row
  was not verified.
- **A real fix means changing what the search APIs return** (vote counts on speaker
  search rows, totals + confirmed categories on show search rows), which is backend
  scope shared with `/nominate` and the modal, not something to do inside a
  landing-hero styling pass. Flagged rather than worked around in the UI (e.g. hiding
  the controls while searching) per Ankit's call — noticed while building the landing
  hero's `hideControlsUntilHover` peek mode (`legacy/pages-router/prototypes/delphi-landing/components/HeroVote.tsx`),
  but pre-existing on `/nominate` too.

## [S3][dx] Seeding poll — chatty per-section status polling (undated)

**[RESOLVED — Phase C]** The batch `GET /api/v2/admin/seed?jobIds=a,b,c` endpoint
was added and `useSectionSaves` (`hooks/queries/useSectionSaves.ts`) drives a single
shared TanStack query that polls all in-flight job IDs in one request per tick
(1 req/tick regardless of N sections). The per-section `pollJob` loop in
`seedClient.ts` and the `useSeedRunner.runSave` path are gone from the save path.
Rate-limit pressure removed; elevated 600/min ceiling can be revisited.

> **The ops-runner debug gate (below) is still open — revisit when wiring podcast-page
> seeding (Phase 7).** The accordion-card and modal primitives were delivered in Phase B.

## [S3][gap] Seeding service (ops-runner) — Phases 1–2 (undated)

### LLM / AI Core (Phase 1)
- [ ] **Claude sampling-param support is a model-family heuristic.** `claudeSupportsSamplingParams`
  (`ops-runner/src/services/llm/providers/claude.ts`) drops `temperature` for Opus >= 4.7 / Fable /
  Mythos (they 400: "temperature is deprecated for this model") because `ai_prompts.model_params`
  rows still carry `temperature` (valid for openai/grok). The check is a string heuristic, not a
  real capability lookup — a new family that also removes sampling params but doesn't match the
  pattern would 400 again. *Fix:* drive off a per-model capability map (or the Models API) if the
  set of providers/models grows.
- [ ] **Web-search citations are dropped — only the model text is kept.** Both providers return real
  sources (Claude `web_search_tool_result` blocks; grok `response.citations` under
  `return_citations: true`) but `generate()` keeps only the text. Generation quality benefits from
  search, yet we can't surface/verify the cited URLs. — `ops-runner/src/services/llm/providers/{claude,grok}.ts`.
  *Fix:* thread citations through `LLMResult` if a section needs verifiable sourcing.
- [ ] **grok search runs on the Agent Tools API (`/v1/responses`) with a fixed tool set.** x.ai
  deprecated Live Search (`search_parameters` → 410) and the chat-completions search tools; the grok
  provider now routes the `web_search` marker to `client.responses.create` with `web_search` +
  `x_search` (`providers/grok.ts`). Non-search grok calls still use chat.completions. The tool set /
  per-section knobs (force-on, sources, max results) aren't configurable, and the response parsing
  relies on the OpenAI Responses `output_text`/`usage` shape x.ai mirrors — both unverified against a
  live key in CI. *Fix:* parameterize the marker + add a smoke test when an x.ai key is available.
- [ ] **`getLLM` re-wraps middleware on every call** (new closure chain per call). Fine at current
  call rate; revisit if it becomes hot or callers compare provider identity. — `providerRegistry.ts`.
- [ ] **`withTiming` wraps `withLogging`**, so `elapsed_ms` includes logging time (negligible while
  logging is synchronous; would matter if logging becomes async). — `services/llm/middleware.ts`.
- [ ] **`ToolConfig` union (`Record | array`) is asymmetric** vs SDKs that expect arrays; tool casts
  use `as unknown as`. *Fix:* narrow to `unknown[]` or model per-provider. — `services/llm/types.ts`.
- [ ] **`enqueueJob` 23505 race message:** if the racing job already finished by the re-read, the
  caller gets a generic "insert failed" rather than a dedupe note. — `services/jobs/backgroundJobs.ts`.
- `ai_prompts.output_structure` column is intentionally unused (Zod in code is the source of truth) — by design, not debt.

### Admin Write API (Phase 2)
- [ ] **`upsert` without `onConflict` resolves on PK (`id`)** — for seeding (no `id` supplied) it
  behaves like a plain insert and can violate the natural unique constraint. The orchestrator must
  pass `onConflict` for `nomination_catalysts` / `podcast_nomination_metadata`. — `services/writes/execute.ts`.
- [ ] **`schemas/admin-ops/*` cover a conservative column subset** (`.strict()` rejects others).
  Extend per table as Phase 3/4 needs more fields (e.g. catalysts `comment`/`social_links`;
  metadata sources representation). — `schemas/admin-ops/*`.
- [ ] **`defineBackgroundJob` type gaps:** `body as Record<string, unknown>` cast at `enqueueJob`
  and `as unknown as TPayload` in the default `toPayload`. Safe at runtime; loses some static
  safety for richer body types. — `queue/defineBackgroundJob.ts`.
- [ ] **`defineBackgroundJob.test` `lastQueue()`** depends on the `InMemoryQueue` mock call order;
  fragile if test order changes (low risk). — `__tests__/defineBackgroundJob.test.ts`.
- [ ] **Abstract `JobTransport` interface deferred** until a durable message queue (BullMQ/pg-boss/
  SQS) is introduced. `defineBackgroundJob` is the single swap point. — `queue/defineBackgroundJob.ts`.
- [x] **[RESOLVED Phase 5] `create_ai_prompt_version` RPC** — function removed; prompt management moved to Next admin API (in-place update only, no versioning/branching).

### Seeding Orchestrator (Phase 3)
- [ ] **Consolidate `section_id` / `prompt_key` / section-config into ONE canonical key.** A seedable
  section is identified redundantly: the manage registry's `section.id` (`why_this_matters`), its
  `ai.promptKey` (`nomination.why_this_matters`), the seeding output schema, and the legacy
  section-config used for show/hide/reorder/scroll-focus/title. Phase 3 keys the seed API by
  **`section_id`** and carries a NEXT-side registry mapping `section_id → { promptKey, table,
  formatRows }` to bridge the gap. *Fix (soon):* make `section_id` **be** the `prompt_key` (one
  canonical key) and drive seeding, show/hide, reordering, scroll/focus, and titles from it — then
  the seed API's section→{promptKey,table} registry collapses entirely. — `components/admin/sections/registry/*`,
  `constants/ai_prompt_registry.ts`, `legacy/pages-router/api/v2/admin/seed.ts` section registry.
  - **Also use this canonical key as the analytics `surface`.** The same section key
    (pod/nom/speaker pages — already used for page_config order/hide + URL scroll-to) should be
    the value passed as `surface` into the analytics chokepoints (`useShare`/`performShare`, and
    later the vote/comment/boost hooks). Then a PostHog `surface` breakdown maps 1:1 to real page
    sections — no separate, hand-maintained surface-string list to drift. Today `surface` is an
    ad-hoc free string per call site (`"v3_share_modal"`, `"universal_rally"`, `"episode_rating"`,
    …); once the canonical section registry exists, source `surface` from it. Cross-ref:
    [`docs/features/analytics/architecture.md`](../analytics/architecture.md).
- [ ] **Re-seed idempotency is deferred (Phase 3 does the natural per-section write only).** Re-seeding
  semantics vary by section: *replace* (delete the current admin's prior rows, then insert), *append*
  (add new AI rows), or *update* (mutate the existing row). Phase 3 ships the natural action per
  section (`why_this_matters` → upsert on `(podcast_id,x_handle)`; `topics_questions` → insert/append)
  and does **not** implement delete-then-insert replace. *Fix:* model per-section re-seed mode when
  the review UI (Phase 4) needs replace/update. — `legacy/pages-router/api/v2/admin/seed.ts` section registry.
- [ ] **`why_this_matters.sources` is dropped on save.** The generator can return `sources[]`
  (`WhyThisMattersSchema`), but `podcast_nomination_metadata` (Phase 2 schema) has no sources column,
  so the formatter writes only `why_this_matters`. *Fix:* decide on a sources representation/column
  and extend the admin-ops schema + formatter. — `legacy/pages-router/api/v2/admin/seed.ts`, `schemas/admin-ops/podcastNominationMetadata.ts`.
- [ ] **`buildSeedVariables` output keys must match the seeded prompt template.** The Next app finalizes
  the prompt variables and sends them complete to ops-runner (the worker injects, never fetches). The
  variable keys must match the `{{tokens}}` / `declaredVars` of the seeded `ai_prompts` rows (camelCase
  vs snake_case mismatch exists today: `nominationVars` emits `podcastName` while the registry declares
  `podcast_name`). *Fix:* reconcile at implementation and keep the seeded rows + hydration in sync.
  — `services/seeding/hydrateVariables.ts`, `constants/ai_prompt_registry.ts`, seeded `ai_prompts` rows.
- [x] **[RESOLVED Phase 5] Prompt-management proxy** — implemented as the Next admin API `app/api/v2/admin/ai-prompts/*` (not a worker proxy); worker `PATCH /ai/prompts/:key` was removed in Phase 5.

### Legacy seeding system — superseded by the new system; DELETE in Phase 6
The new system (worker AI Core + Admin Write API + Phase-3 `admin/seed` seam) supersedes the entire
legacy seeding stack below. **Do not build on it.** Note especially: the new `seedSectionRegistry`
reshapes the worker's *already-validated* JSON into table rows — it is unrelated to the legacy parsers
that parse *raw LLM text*. Phases 4–5 ship the new one-modal seeding (nomination, then podcast) on top
of `admin/seed`; Phase 6 adds section-specific wiring and **deletes** this stack.
- [ ] `utils/ai/` — `templates.ts`, `assembleFullPrompt.ts`, `parsers/index.ts`, `parsers/parseOutput.ts`,
  `parsers/_extractJson.ts`, `parsers/schemas/*` (11 per-section LLM-text parsers).
- [ ] Legacy app routes — `legacy/to-port/api/v2/admin/why-this-matters/generate.ts`, `seed-page/prompts.ts`,
  `seed-nomination/*`, `seed-page/*`.
- [ ] `utils/ai/templates.ts` runtime template fill — superseded by
  `ai_prompts` rows + worker assembly.

### Cross-cutting
- [x] **[RESOLVED] Admin layout toggles showed a stale `page_config` (page + Customize Layout modal).** Two compounding causes: (1) the podcast detail page sets `Cache-Control: s-maxage=300, stale-while-revalidate=600` and `usePodcast` uses `revalidateOnMount: !fallbackData` (false when SSR seeds it) with no `focus` event on a fresh load — so after an admin edited layout, a refresh re-rendered the *pre-edit* edge-cached config; (2) `EditPageLayoutModal` is mounted eagerly (gated on `showEditLayout && podcast`, not `open`) and its `useState(initializer)` froze the toggles to the first-mount snapshot. *Fixes:* the page now revalidates `podcast` once `useIsAdmin` resolves true (anonymous viewers keep the cached fast path); the modal re-derives `sections`/`hero`/`heroSections`/`pledgeEnabled` from `page_config` via a `useEffect` keyed on `[open, page_config]`. Also fixed missing-section toggles fabricating `visible:true` (now fall back to canonical defaults). — `legacy/pages-router/pages/podcasts/[slug]/index.tsx`, `components/podcast/v2/EditPageLayoutModal.tsx`, `components/admin/AdminEditButton.tsx:561`.
- [ ] **`EditNominationLayoutModal` shares the same eager-mount + `useState`-once pattern.** It already falls back to canonical defaults for missing sections, but it does not re-sync from `page_config` on open, so it can show a stale snapshot the same way `EditPageLayoutModal` did before the fix above. *Fix:* mirror the `useEffect`-keyed-on-`open` resync. — `components/nomination/EditNominationLayoutModal.tsx`.
- [ ] **API response standard not yet adopted everywhere.** The standard envelope
  (`{success, data, message, error}` with `message` = user-facing, `error` = developer-facing)
  is documented in the [api playbook](../api/playbook.md) → "API Response Format", but many existing routes don't fill a
  user-facing `message`, conflate `error`/`message`, or have client callers that silently drop
  failures (no toast/feedback). *Incremental adoption:* whenever you touch an API route or its
  client and it doesn't conform, bring it up to standard — populate `message` for the user
  action, split it from the technical `error`, and ensure the client surfaces both success and
  failure feedback (no silent failures). Also check the route isn't leaking internals through
  `error` (raw DB/exception messages, stack traces, paths/secrets) — sanitize to a safe
  code/summary and keep the detail in server logs. Don't do a big-bang refactor; fix on contact.
- [ ] **Shared schemas are resolved by relative import (worker) + `@/` alias (Next app).** If the
  shared surface (`schemas/seeding`, `schemas/admin-ops`, `constants/ai_prompt_registry`) keeps
  growing, consider a proper shared package. Deferred — current approach is intentional.
- [ ] **Legacy per-section seed endpoints still exist** (`legacy/to-port/api/v2/admin/seed-nomination/*`,
  `seed-page/*`). To be superseded by the worker AI Core + Admin Write API and removed in/after
  Phase 4.
- [ ] **Legacy raw `<img>` tags should migrate to `next/image`.** Several components still render
  plain `<img>` (e.g. `components/admin/SeedPageModal/SeedPageModal.tsx`, various admin pickers).
  Whenever you touch one, replace it with `Image` from `next/image`, with the stored src through
  `imageUrlOr` (`lib/images/renderable.ts`; docs/playbooks/page.md §9). Fix on contact; no
  big-bang sweep.
- [ ] **ops-runner droplet transport is plaintext HTTP + a shared symmetric key.**
  The DO droplet exposes ports 8080 (prod) **and 8081 (staging)** to `0.0.0.0` (Vercel
  egress IPs are dynamic and can't be ufw-allowlisted), with no TLS, so each app's
  `WORKER_API_KEY` crosses the public internet in cleartext on every Vercel→droplet call
  and is replayable if observed. Two apps now means two open ports and two keys.
  — `deploy.md`, `.github/workflows/deploy-ops-runner*.yml`. *Fix:* terminate TLS
  (nginx/Caddy or a managed LB) and move to asymmetric (RSA) request signing or
  mTLS so no shared symmetric secret transits in clear.

### ops-runner two-environment deploy (staging + prod on one droplet)
- [ ] **PR-to-main staging gate is health-only (no functional smoke).** `staging-health-gate.yml`
  only curls the unauthenticated `:8081/health`; it proves the process is up, not that the
  auth + queue + generation/write path actually works against staging. *Fix (when worth it):*
  add an authenticated smoke job (POST a tiny no-op/echo job with the staging
  `WORKER_API_KEY` as a CI secret, assert the `{success,...}` envelope and a terminal
  `background_jobs` status). — `.github/workflows/staging-health-gate.yml`.
- [ ] **Two apps share one droplet (no resource isolation).** prod and staging run as two
  PM2 fork processes on the same box, CPU/RAM/disk unbounded between them — a staging
  load/LLM spike can starve prod. Acceptable at current volume; revisit (separate droplet,
  or cgroup/`max_memory_restart` limits) if staging traffic grows. — `ops-runner/ecosystem.config.cjs`.
- [ ] **PM2 app name is coupled to an env var (`OPS_RUNNER_APP_NAME`).** `ecosystem.config.cjs`
  reads the process name from env so one file yields two apps; if a deploy ever sources the
  *wrong* base dir's env, `pm2 startOrReload` would reload the wrong process. Guarded by
  per-base `OPS_RUNNER_BASE` in the workflows + the health gate on the expected port, but
  there's no hard assertion that name↔port↔branch agree. *Fix (optional):* assert the trio
  in `deploy.sh` before reload. — `ops-runner/deploy/deploy.sh`, `ecosystem.config.cjs`.

### Nomination Seeding UI (Phase 4)
- [x] **[RESOLVED] nomination_catalysts `comment` in admin-ops schema** (Phase 4) — `catalystsInsertSchema` now accepts `comment`; catalysts seeding writes the rationale.
- [ ] **seeding variable key reconciliation** (Phase 4, mostly resolved) — canonical seeding prompt variables for the new pipeline are snake_case: `podcast_name`, `podcast_description`, `nominee_name`, `x_handle` (bare), produced solely by `buildSeedVariables` server-side. The client-side camelCase `nominationVars` (`registry/nomination/_shared.ts`) still exists for the legacy paste / `ManualEditModal` path and retires with `utils/ai/*` in Phase 7.
- [ ] **embedded_media re-seed idempotency** (Phase 4, deferred) — `podcast_embedded_media` lost its `(podcast_id, x_handle, asset_url)` unique key in migration `20251217180633`, so the seed write is INSERT-only; re-seeding appends duplicates. Re-add a unique key (data-collision risk on existing rows) or add a scoped purge-before-insert to restore idempotency.
- [x] **Live web/X search for seeding generation** — DONE (migration `20260623120000`). Providers translate a canonical `{"type":"web_search"}` tool marker into Claude `web_search_20260209` (+ pause_turn loop) and grok's Agent Tools API (`/v1/responses` with `web_search` + `x_search`); OpenAI drops the marker. `tools` set on `why_this_matters`/`embedded_media`/`catalysts`/`updates`. Remaining follow-ups tracked under "LLM / AI Core (Phase 1)" above (citations, per-section search knobs).
- [ ] **seed_comments dependent write** (Phase 4, deferred) — still disabled; needs a dependent two-step write (resolve/create the topic, then insert `topic_comments`) the generic `/admin/write` can't express.
- [ ] **Legacy seeding stack retirement** (Phase 7) — `utils/ai/*`, `legacy/to-port/api/v2/admin/seed-nomination/*`, `SaveOperation`/`buildPayload`. Paste-from-Claude is **commented out** (not deleted) in `useSeedingFlow.ts` + `ReviewStep.tsx` as of Phase 4 (behind `TODO(Phase 7)` markers); delete those blocks + `components/admin/manage/paste/*` here. (`SaveOperation`/`buildPayload` and `ManualEditModal` were removed 2026-10-01.)
- [x] **[RESOLVED Phase 5] Inert prompt-editor + regenerate controls in SeedingModal** — the prompt editor in `ConfigureStep.tsx` now reads/writes via the Next admin API (`app/api/v2/admin/ai-prompts/*`; TanStack Query, in-place update). Deferred by design (not debt): versioning (in-place update only, no branch/fork), API-insert of new prompt keys (migration only), per-run prompt-text override to `/api/v2/admin/seed`, and `sectionInputs` wiring for Phase-6 podcast `episode_breakdown`.

### Prompt Management (Phase 5)
- [ ] **Podcast-page section identity is split across incompatible keys** — a podcast page section is independently identified by: the manage-registry `section.id` (e.g. `episode_breakdown`), its `ai.promptKey` (e.g. `podcast.episode_breakdown`), a URL-query scroll-to token, and the legacy page-config show/hide key. Provider-name duplication was collapsed this phase via `constants/providers.ts`; section-id duplication is deferred. *Fix (Phase 6 or after):* designate `section_id` as the single canonical key and drive seeding, page config, reordering, scroll-focus, and titles from one registry — the seed API's `section → { promptKey, table }` bridge collapses. — `components/admin/sections/registry/*`, `constants/ai_prompt_registry.ts`, `legacy/pages-router/api/v2/admin/seed.ts`.
- [x] **[RESOLVED Phase 6] Nomination-seeding data layer** — migrated to TanStack Query (`useBatchJobs` + `useSeedRunner`). Note: paths corrected — files live at `components/admin/seeding/seedClient.ts` + `…/useSeedingFlow.ts` (not `services/opsRunner/` + `hooks/seeding/`). Migration landed ahead of podcast seeding (dependency was inverted from original plan).

### Nomination Seeding UI — TanStack migration (Phase 6)
- [ ] **Declarative polling model deferred.** `useBatchJobs` drives a batch-gated flow imperatively (submit → await all → proceed); a `refetchInterval`/`useQueries` polling model is cleaner declaratively but harder to gate on batch completion. Deferred — current imperative flow is intentional. — `hooks/queries/useBatchJobs.ts`.
- [ ] **`useBatchJobs` client concurrency cap.** Fan-out is currently unbounded (all N tasks run in parallel). Must add a cap before any large-N op reuses `useBatchJobs`. — `hooks/queries/useBatchJobs.ts`.
- [ ] **Cross-mount draft/generation persistence.** Reducer state in `useBatchJobs` is per-mount; draft rows and generation results are lost if the modal unmounts mid-flow. No `localStorage initialData`. — `hooks/queries/useBatchJobs.ts`, `components/admin/seeding/useSeedingFlow.ts`.
- [ ] **Minor — `useBatchJobs` `runBatch` `useCallback` dep is `[mutation]`.** `mutation` is a new object reference each render. Harden the dep to `[mutation.mutateAsync]` if a caller ever puts `runBatch` in a `useEffect` dependency array. — `hooks/queries/useBatchJobs.ts` line 76–79.
- **`window.location.reload()` after save-close** — intentional decoupling, not debt. The modal has no callback into the caller page; reload picks up newly seeded content cleanly. — `useSeedingFlow.ts`.
- [ ] **Legacy per-section save routes superseded by `action=save` queue (Phase C).** The
  individual admin save routes — `legacy/to-port/api/v2/admin/seed-nomination/*`,
  `legacy/to-port/api/v2/admin/why-this-matters/`, and any other per-section write endpoints
  previously called by `seedClient.submitSave` — are now superseded by the unified
  `POST /api/v2/admin/seed?action=save` queue path (which routes through
  `buildWriteOps` → ops-runner `/admin/write`). Flag for deletion once all callers
  are confirmed gone; confirm no non-seeding surfaces depend on them first.
- [x] ~~**Dead code: `SeedSection.formatRows` and `seedClient.submitSave` have no callers
  (Phase C).**~~ **Resolved 2026-10-01:** both removed (their tests reworked onto `buildWriteOps` or dropped). `formatRows` (interface field + implementations in the five
  `constants/seedSectionRegistry.ts` sections) was replaced by `buildWriteOps`; the
  `seedClient.submitSave` transport call was replaced by `useSectionSaves`. Remove
  both in a follow-up; note that `ops-runner/src/__tests__/seedSectionRegistry.test.ts`
  has `formatRows`-based tests that will need to be updated or removed alongside the
  deletion.

### Vote/nomination counts keyed on legacy `x_handle` (BLD-2233)
- [ ] **`get_podcast_list` still counts nominations as `COUNT(DISTINCT ns.x_handle)`** (migration `20260313000001`). Same root cause as BLD-2233: `x_handle` is nullable (NULL = X-less nominee) and `nominee_profile_id` is the canonical identity, so the podcast-listing/homepage nomination counts (`total_nominations`, `period_nominations`) undercount any podcast with X-less nominees and sort them lower. BLD-2233 fixed the same bug in `get_nomination_field_counts` (overview stat) only; `get_podcast_counts_v2`/leaderboard was already fixed in `20260610100004`. *Fix:* drop-and-recreate `get_podcast_list` with `COUNT(DISTINCT ns.nominee_profile_id)` (verify the popularity sort/pagination semantics are unchanged). Out of scope for BLD-2233 (different surface, larger blast radius on homepage ranking).
- [ ] **Two parallel "guest nominations" count sources** — the overview hero stat reads `get_nomination_field_counts` (now profile-keyed), while the leaderboard already exposes the same number as `get_nomination_counts_v2.total_nominees`. Per the single-canonical-source SOP, the hero stat could read the leaderboard RPC's window count instead of a second RPC. Deferred: `useNominationFieldCounts` also supplies per-field category counts, so it can't simply be deleted. — `hooks/useNominationFieldCounts.ts`, `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx`.

### Speaker & Nomination Categories
- [ ] **`nomination_signatures.field` is retained but no longer read for display — remove later.** The leaderboard "Category" column now derives its value on read as `podcasts.categories ∩ profiles.categories` (falling back to the speaker's own `profiles.categories`) via `resolveNominationCategories()` — see the header flags in `components/podcast/v3/v3DataMappers.ts`, `legacy/pages-router/components/podcast/v3/V3NominationLeaderboard.tsx`, and the type note in `legacy/app-router/api/v2/podcasts/[id]/nominations/handler.ts`. The `field` column, its CHECK/`valid_signature_field` constraint, the dynamic-field-taxonomy table, the `field` query-param filter + response on the nominations API, and the `get_nomination_field_counts` / `get_podcast_*votes` field plumbing are all still live but unused for the displayed category. **Out of scope now (deliberate):** drop `field` once nothing reads it — the two taxonomies are incompatible (`Bio/History/Econ/Math/Physics/AI/Other` vs the 75 `constants/categories.ts` slugs) so existing `field` data is not migratable and is simply dropped.
- [ ] **Nomination page category display is deferred (needs data path the request scoped out).** The leaderboard ships; the nomination page (`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`) does **not** yet show categories. Its nominee comes from the `get_podcast_nomination_votes` RPC's nominee JSONB (which does not include `categories`), and the page doesn't carry `podcast.categories`. Lighting it up requires **either** adding `categories` to that RPC's nominee JSONB **or** an extra profile query — both intentionally avoided per the "compute on read, no RPC, no extra queries" directive. *Follow-up:* add `'categories', <profiles>.categories` to the nominee JSONB in `get_podcast_nomination_votes` (drop-and-recreate migration) and ensure `podcast.categories` is in scope on the page, then render via `resolveNominationCategories(podcast.categories, nominee.categories)` (`UserIdentity.categories` already exists).
- [ ] **`scripts/categorize-profiles` must repoint to write `profiles.categories` (array).** The one-off classifier (parked on branch `chore/categorize-profiles-script`) writes a single `profiles.category` (string) that never existed. Post `reserved_profiles`→`profiles` merge, speakers live in `profiles`; the new column is `categories TEXT[]`. Update the script to write a single-element array into `categories` before running it to populate speaker categories.
