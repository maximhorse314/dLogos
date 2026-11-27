# Architecture — Seeding

Admin-driven AI generation + persistence of nomination/podcast page sections. An
admin picks sections, generates drafts via an LLM, reviews/edits, and saves them to
seeded tables. Long-running, mission-critical work runs in **ops-runner**, not the
Next serverless functions.

## Design pillars

- **Three tiers, one async contract.** Client → Next API → ops-runner; every hop
  speaks the `{success, data, message, error}` envelope and the durable-job model
  (submit → poll).
- **Single canonical source per section.** A section's identity, output shape, prompt,
  and table mapping are defined once and shared (see registries) — never duplicated
  per layer.
- **Generate and write are separate, policied steps.** Generation never touches the
  DB; writes go through a server-owned whitelist (table + action + zod schema).
- **Server owns trust.** Variable hydration and row attribution/constants are stamped
  server-side; the client is never trusted for them.
- **Durable record, ephemeral scheduler.** The in-memory queue schedules; the
  `background_jobs` table is the source of truth for status/result/error.

## Flow

### Tiers & the data boundary

The Next app owns **all domain-data access and trust**; ops-runner is a stateless
template-filler + LLM/write executor. The one subtlety the boundary turns on:
**variable hydration happens in the Next app and the resolved values travel in the
request payload.** ops-runner reads the DB only for the prompt *template* row — it
**never queries Supabase for domain data**.

```mermaid
flowchart LR
  subgraph Next["Next app — owns domain data + trust"]
    Modal[SeedingModal<br/>useSeedingFlow]
    API[submitGenerateAction]
    Hyd[buildSeedVariables<br/>hydrateVariables.ts]
    Fmt[buildWriteOps<br/>stamp attribution/constants]
  end
  subgraph OR["ops-runner — no domain-data access"]
    AIR[/ai/generate/]
    Tmpl[fetch ai_prompts row<br/>fillTemplate with payload vars]
    LLM[LLM provider<br/>deepseek default · claude/openai/grok/google]
    AWR[/admin/write/]
    Pol[WRITE_TABLE_POLICY<br/>validate + execute]
  end
  DB[(Supabase)]

  Modal -->|generate| API --> Hyd
  Hyd -->|reads podcasts + profiles| DB
  Hyd ==>|"payload: {promptKey, variables: VALUES}"| AIR
  AIR --> Tmpl
  Tmpl -.->|reads TEMPLATE row only| DB
  Tmpl --> LLM

  Modal -->|save queue per dirty section| API --> BW[buildWriteOps<br/>stamp attribution/constants]
  BW ==>|"payload: {operations[]}"| AWR
  AWR --> Pol -->|insert/upsert/update/delete| DB
```

- **Generate** — modal sends selected sections; `seed.ts` calls `buildSeedVariables`
  (**surface/section-aware**: it derives the needed vars from the prompt's `declaredVars`
  via one resolver map — each var declares its source: `podcast` row / nominee `profile` /
  none — and fetches only those, so a **podcast** section never queries `profiles` while a
  **nomination** section still reads both), then submits `/ai/generate` (one job per prompt
  key) with those **values in the payload**. ops-runner fetches the active `ai_prompts` template,
  `fillTemplate`s the supplied values into its `{{tokens}}`, calls the provider with the
  section's structured-output schema, and stores the result in `background_jobs`. Client
  polls, then maps result → editable review rows.
- **Save (Phase C — batched, optimistic)** — the review UI keeps a row-array draft;
  rows are marked `_deleted` (soft-delete overlay + Restore) or `_tempId` (new). At
  Save, `deriveOpsQueue` (`utils/admin/saveTargets/opsQueue.ts`) builds a per-section
  `OpsQueue` (inserts / updates / deletes) from the diff of originals vs edited rows.
  `useSectionSaves` (`hooks/queries/useSectionSaves.ts`) submits one batched
  admin-write job per dirty section via `submitManageSaveAction` with
  `{ section_id, queue, postAsDlogos }`. The server calls `buildWriteOps(queue, ctx)`
  (stamping attribution/constants server-side — the client is never trusted for them)
  and forwards the resulting `WriteOp[]` to ops-runner `/admin/write`. A single shared
  TanStack query inside `useSectionSaves` polls all in-flight job IDs in one request
  per tick via `manageJobStatusesAction(ids)`; each `SectionCard` shows its
  own status as soon as that job is terminal (no waiting on the slowest section).

### Surfaces: nomination, podcast & speaker

The same pipeline serves all three surfaces (`Surface = 'nomination' | 'podcast' |
'speaker'`); a section's `SeedSection.scope` picks the behavior:

- **Nomination** sections write rows keyed by `(podcast_id, nominee_profile_id)` to
  the nomination tables (`topics`, `podcast_embedded_media`, `nomination_*`, …).
  See **Nominee identity** below — the app's save path is still handle-keyed.
- **Speaker** sections write to two homes, keyed by `ctx.profile_id` (no nominee —
  a speaker page has no podcast):
  - **`profiles` columns** (single-row UPDATE matched by `id`): `bio` (`speaker_bio`),
    `social_links` (`speaker_socials`, a bare `[{name,url}]` array — the review UI
    wraps it as a single-item `{items:[...]}` payload; `buildWriteOps` unwraps it). Via
    the `profiles` `WRITE_TABLE_POLICY` entry (`schemas/admin-ops/profiles.ts`).
  - **`profiles.page_config` (JSONB)** via the **`merge`** write action (below): the
    manage-only `speaker_page_layout` card → `sections` (visibility/order/title for
    the page's 6 real rendered regions — topics/nominations/media/dive-deeper/
    activity/fans; `hero` is pinned, not in the manifest). No `hidden`/hero/pledge/
    boost keys (unlike podcast) — the speaker page is ISR and can't SSR-bypass a
    hide-for-visitors check for admins; see `docs/tech-debt.md`.
  - **`podcast_embedded_media`** ("What People Are Saying", `speaker_embedded_media`):
    same table nomination/podcast use, with `podcast_id` NULL, `x_handle` set to the
    speaker's handle, `show_on_speaker: true`.

  `lib/profile/sections.ts` is the speaker analog of `lib/nomination/sections.ts` /
  `lib/podcast/sections.ts` (manifest + row-building + reset helpers). Because
  speaker sections have no nominee, `sectionContextRequirements` (`services/seeding/saves.ts`)
  asks no handle for `scope: 'speaker'` (same as podcast) — but it DOES ask for `ctx.profile_id`,
  which podcast/nomination don't use.
- **Podcast** sections write to three homes:
  - **`podcasts` columns** (single-row UPDATE matched by `id`): `description`,
    `categories` (TEXT[] of taxonomy slugs), `host_and_socials` (labelled "Podcast
    Socials": `social_links` only — the prompt's `hosts` are ignored). Via the `podcasts`
    `WRITE_TABLE_POLICY` entry (`.strict()` `schemas/admin-ops/podcasts.ts`,
    allowlisted columns).
  - **`podcasts.page_config` (JSONB)** via the **`merge`** write action (below):
    `similar_podcasts` →
    `similar_pods`; the manage-only `page_layout` card → `hidden`/`sections`/`hero`/
    `pledge_enabled`/`boost_enabled`; (planned) `featured_episode` →
    `spotlight_data`/`featured_episode_*`.
  - **`podcast_hosts`** rows: the manage-only `podcast_hosts` section ("Podcast Hosts",
    no `ai` slot) inserts / reorders (`position`) / deletes links to profiles; see
    [podcast-hosts.md](../podcast-hosts/architecture.md).
  - **Existing child tables**: podcast-level `topics` (`podcast_topics_questions`,
    `speaker_x_handle` NULL) and `podcast_embedded_media` (`clips_highlights` =
    media, `deep_dives` = link, `show_on_podcast`, `x_handle` NULL).

  `categories` returns canonical taxonomy **slugs** (the prompt injects the
  `{{category_registry}}` `slug (Label)` block; `buildWriteOps` filters
  to valid slugs). The **`page_layout`** section is **manage-only** (no `ai` slot →
  excluded from the Seed flow) — `SeedSection.promptKey` is optional for it.

**The `merge` write action (page_config single-column, many writers).** `page_config`
is one JSONB column but several sections own **distinct top-level keys**. To avoid
cross-section clobber, the worker has a **`merge`** action
(`ops-runner/src/services/writes/{validate,execute,policy}.ts`) that shallow-merges a
patch into the column at the DB via the `merge_podcast_page_config` SECURITY DEFINER
RPC (`page_config = page_config || patch`, atomic). Each page_config section emits
`{ table:'podcasts', action:'merge', patch:{<its key(s)>}, match:{id} }`; the patch is
validated against `PodcastPageConfigSchema` (`schemas/admin-ops/podcastPageConfig.ts`,
a subset of known keys, incl. a new `hidden` flag). The Save Mermaid path's
insert/upsert/update/delete set thus gains **merge** for `podcasts`. Array keys
(`similar_pods`) are modeled as **single-item** sections whose
`items[0]` carries the FULL array (merge replaces the key wholesale, never a diff).
`profiles` has the same `merge` action for `page_config`, validated against
`ProfilePageConfigSchema` (`schemas/admin-ops/profilePageConfig.ts`) — a much smaller
patch shape (`sections` only) since the speaker page has just one page_config writer.

Because podcast and speaker sections have no nominee, the generate/save routes drop
the `x_handle` requirement for them: `parseSaveContext(context, sectionContextRequirements(sectionId))`
asks no handle for `scope: 'podcast' | 'speaker'`; speaker sections instead require
`ctx.profile_id`. All three
modals mount from `AdminEditButton` (podcast page → "Seed Content (AI)" / "Manage
Content"; speaker page → "Seed with AI" / "Manage page", ctx built from the page's
already-loaded `Profile` row: `profile_id`/`profile_slug`/`speaker_name`/`x_handle`);
`useManageDrafts`/`ManageModal` are surface-aware (podcast and speaker each use their
whole `*_SECTIONS` registry and skip the nomination metadata fetch + nomination
page-layout/title cards — their own `page_layout`/`speaker_page_layout` cards are
normal sections rendered through the generic section list, not the nomination-only
`pageConfigDraft` state machine).

### Nominee identity: profile id, not handle

A nominee's identity is **`nominee_profile_id`** (`speaker_profile_id` on `topics`).
The `x_handle` / `speaker_x_handle` column beside it is a **derived display
attribute**, filled in by a BEFORE trigger — `tg_sync_content_nominee_profile` (the
7 nomination-content tables) and `tg_sync_topic_speaker_profile` (`topics`) — which
resolves it from the profile and leaves it **NULL when the nominee has no X account**.

**Writers send the profile id and omit the handle.** Sending both forces the
trigger's "they must agree" branch, which turns any stale cached handle into a hard
write failure for no benefit. `SeedWriteCtx`
(`ops-runner/src/campaigns/seeding/sections.ts`) therefore carries **no** `x_handle`
at all, so the invariant is structural rather than a convention; a registry-wide test
asserts no section emits a handle column. The handle still reaches prompt hydration
via the separate `SeedContext` (`hydrateVariables.ts`), where `""` means "X-less".

Why this matters — an X-less nominee previously had **no storable handle value** on
`podcast_nomination_metadata` / `nomination_catalysts` / `nomination_updates`: the
column was `NOT NULL` *and* carried `CHECK (x_handle = lower(x_handle) AND x_handle
LIKE '@%')`, so `''` failed the CHECK and `NULL` failed `NOT NULL`. Migration
`20260727120000` drops `NOT NULL` and widens the CHECK to the `x_handle IS NULL OR
(…)` form already used by `topics`, `podcast_embedded_media`, and `profiles`.

`podcast_embedded_media` needed a **second, separate** fix — worth reading as a warning.
Its `x_handle` was already nullable and its canonicalization CHECK already
NULL-tolerant, so it looked finished. But it also carries three **flag-driven** CHECKs
written when the handle *was* the identity: `_nomination_requires_both`,
`_speaker_requires_handle`, `_requires_podcast_or_handle`. CHECKs are evaluated **after**
the BEFORE-trigger derives a NULL handle, so nomination- and speaker-scoped media for an
X-less nominee violated them — a speaker-scoped row was outright unrepresentable.
`20260727180000` widens all three to accept `nominee_profile_id`. The lesson:
**relaxing a column is not enough — audit every constraint that mentions it.** This one
stayed hidden because those prompts were returning empty item lists, so no row was ever
attempted; fixing the prompts alone would have converted `no_content` into a hard CHECK
violation.

Two consequences worth remembering:

- **Upserts must target the profile-keyed constraints** added in `20260724010000`
  (`(podcast_id, nominee_profile_id)`, `(podcast_id, nominee_profile_id, name)`).
  Postgres treats NULLs as distinct, so an `ON CONFLICT (podcast_id, x_handle)`
  upsert can never match an X-less row — it would attempt a duplicate insert.
- **Reads must not filter by handle.** `services/seeding/missing.ts` (was ops-runner's `checkMissingSections.ts`) keys every
  nomination/speaker check on the profile id; a handle filter silently misses
  X-less rows. Distinguishing a *podcast-level* topic still requires BOTH
  `speaker_x_handle IS NULL` **and** `speaker_profile_id IS NULL`.

The shared write contract (`schemas/admin-ops/`) accepts **either** identity and
enforces "at least one" via `requireNomineeIdentity`
(`schemas/admin-ops/nomineeIdentity.ts`). Both are optional because
`ResolvedNominee.id` is nullable: a legacy "handle with no profiles row" nominee has
only a handle, so the profile id cannot be *required*. `topics` and
`podcast_embedded_media` are deliberately exempt from the refine — a row with
neither identity is a legitimate podcast-level row there.

The app's save path resolves that choice through **one** helper,
`nomineeIdentity(ctx)` (`constants/seedSectionRegistry.ts`), which returns the
identity fields **and** the matching upsert conflict column together — choosing them
separately is how you get an upsert whose conflict target doesn't match the columns
it wrote. `topicSpeakerIdentity` is its `topics` counterpart
(`speaker_profile_id` / `speaker_x_handle`). Both prefer the profile id and fall back
to the handle, so the legacy nominee's write ops are byte-identical to before.

Which ids a request must carry is likewise derived in one place from the section's
scope — `sectionContextRequirements` (`services/seeding/saves.ts`), consumed by
both generation and the saves (`services/seeding/jobs.ts`):

| scope | `podcast_id` | `profile_id` | nominee identity |
|---|---|---|---|
| podcast | required | — | — |
| speaker | — | required | — |
| nomination | required | — | `profile_id` **or** `x_handle` |

This replaced a `requireHandle` / `requireProfileId` pair where "profile id
required" also silently meant "podcast id NOT required", and each caller had to
combine the two correctly for every surface (including page_config bundles).

**X-less nominees can Seed and Manage.** The seeding flow never reads existing rows.
Manage's nomination `manage.loadRows` (and the page-layout load) name the nominee through
two helpers in `components/admin/sections/registry/nomination/_shared.ts`: `nomineeRef`
(the show and the nominee's profile id, for the hub's nomination reads such as
`hubNominationMetadataAction`) and `nomineeFilter` (the profile id, else the handle, for
`hubTopicsAction`). Both **throw** when the context has neither: those reads treat a
missing filter as none and would return **another nominee's** rows to edit. So Manage is
gated on something to name the nominee by — a handle, or profile id + slug
(`manageAvailableFor` in the hub, `hasNomineeLookup` on the pencil).

### Prompt grounding: composed variable blocks

Two hydrated variables are **composed blocks**, not scalars, both built in
`ops-runner/src/campaigns/seeding/hydrateVariables.ts`:

| Var | Contents | Empty allowed? |
|---|---|---|
| `guest_identity` | name · X handle · website · Wikidata summary · follower count | **No** — hydration fails |
| `campaign_context` | Airtable NOMINATIONS research, **selected per section** (`campaignContext.ts`) | **Yes** |

**Why blocks and not scalars.** Every guest-identifying prompt used to interpolate a
bare `{{x_handle}}`, which rendered `(@)` for an X-less guest — and
`nomination.embedded_media` asked for "posts about @{{x_handle}}", i.e. "posts about
@". The model was told to search for a handle that does not exist and correctly
returned `{items: []}`, which the pipeline then reported as seeded. A block keeps that
formatting decision in hydration, states an absent handle **explicitly** ("NONE — do
not guess"), and means a new signal never requires touching a template.

`guest_identity` also carries the **"at least one identity signal"** rule for free: the
composer returns `""` when nothing substantive is known, tripping the existing
declared-vars non-empty check, so hydration fails loudly instead of sending an
unanswerable prompt.

`campaign_context` is **per-section, not blanket** — each prompt receives only the fields
its task needs (`FIELDS_BY_PROMPT`): rationale + timeliness for `why_this_matters`,
angles + risk guardrails for `topics_questions`, demand/news/reference evidence for
`embedded_media`, dateable why-now for `updates`, and the STP segment analysis for
`catalysts` **and nowhere else**. Irrelevant context is not free: it costs tokens on
every generation and dilutes the instructions that do apply. That is also why the raw
Airtable fields (not a pre-composed string) are threaded through `SeedContext` — a
single formatted block cannot serve catalysts and updates alike.

**Catalysts are resolved after generation.** `nomination.catalysts` runs on Gemini in two calls (a short grounded research brief from the prompt registry, then the admin-editable prompt with the notes). Every candidate then goes through `ops-runner/src/services/catalysts` (our `profiles` by handle, then name, then one X lookup) via `services/structured/postGenerate.ts`, in the admin review flow and campaign seeding alike, and catalyst writes are add-only. Campaign seeding writes them through the catalysts core (`addCatalysts`, section `action: "service"`), the one rule research, the hub's invite and the share step's + also use; it sets the nominee's legacy `x_handle` from the profile it reads in the same call, so the trigger's "must agree" branch always agrees. See [catalyst-research.md](../nominations-discovery/architecture-catalyst-research.md).

`campaign_context` is the grounding fix. Prompts previously knew only a name and a
podcast, and invented the rest — staging produced a "why this matters" describing
California's Legislative Analyst as a housing/zoning expert for a campaign about a
SaaS tax. The Airtable row already held the researched brief (why-now hook,
conversation angles, news + public-demand evidence), so `campaignActivate` passes
`formatCampaignContext(record.fields)` through `runCampaignSeeding`. It is
**allowEmpty and must stay that way**: only campaign-activate has an Airtable record —
the admin Seeding modal has none — so every template says the section may be empty.
Composition is curated (operational/scoring fields excluded) and truncated per-field
and per-block, because one field (`[AI] STP Analysis`) can otherwise dominate the
prompt.

### Non-prod guardrails & debug generation

The Next routes read **env-gated guardrails** from `app_configs` via
`services/appConfig` (`getSeedingGuardrails`). "Env-gated" = gated by the
`app_configs.environment` **value** (`production` / `testnet` / `development`),
not `NODE_ENV`. **Production (or a missing/unreadable config) ignores all of them** —
seeding on with the real LLM, admin-management on, no overrides. **Non-production**
(e.g. testnet) applies optional overrides on top of these defaults: seeding **always
on, in DEBUG by default**, admin-management **enabled by default**. Keys (all `'true'`/
`'false'`): `admin_management_disabled`, `ops_runner_seeding_debug` (default ON in
non-prod). There is intentionally **no seeding kill-switch** — debug already gives a
zero-cost path. The read **fails safe**, so it can never block a real seed/save.

- When `admin_management_disabled`, the route returns a user-facing `errorResponse`
  and **never calls ops-runner** (the chokepoint).
- When `ops_runner_seeding_debug` is on, `seed.ts` passes `debug:true` to
  `/ai/generate`; ops-runner's `runDebugGenerate` sleeps a random 5–30s and returns a
  **schema-valid dummy fixture** (`services/structured/debugFixtures.ts`) instead of
  calling the LLM — emulating the full Generate→Review→Save flow with zero cost.
  `debugFixtures.test.ts` build-enforces a valid fixture per `PromptKey`.

### Copy-prompt / Paste-from-LLM (manual fallback)

Every section in BOTH modals (seed review + manage) and the Admin Hub gets a "Paste
from AI" footer button that expands a panel inside the section card (`PasteFromAIPanel`
via `SectionEditorCard`'s footer panels — no popover, which would portal under the hub's
dialog; a section's own `review.panels`, e.g. taxonomy's Add category / Add tags, work the
same way). The button's click (1) **copies the section's prompt** — first, before the
panel opens, because the clipboard write needs the click's user activation (Safari):
`usePromptCopy` starts it synchronously via `copyTextWhenReady` (`utils/clipboard.ts`,
a promised `ClipboardItem` while any DB-sourced var is fetched) — with `{{tokens}}`
filled from the modal context — same templates the Configure step edits
(`useAdminPromptsQuery`), hydrated **client-side** from `ModalContext` (no server
round-trip; acceptable because the admin pastes into an external LLM and verifies
manually), and (2) **parses pasted JSON output** back into review rows via the
section's existing `sectionAdapters.resultToRows`, appended as marker-less "new"
rows. Pure logic lives in `promptPaste.ts` (`buildPromptVars` / `fillTemplate` /
`formatPromptForClipboard` / `extractJson` / `parseLLMOutput`). Single-item sections
(why_this_matters) are copy-only. Unresolved tokens (e.g. `podcast_description`,
absent from `PodcastInfo`) are left visible in the copied text.

### Provider + model selection

One canonical provider set lives in `constants/providers.ts` (`PROVIDER_NAMES`, the
alias map, `PROVIDER_LABELS`, `DEFAULT_PROVIDER`); one canonical model list in
`constants/aiModels.ts` keyed by the same type, so a provider without models is a
compile error. Both are shared contracts, so the app and ops-runner agree by
construction — the Configure step's provider dropdown, the `ai-prompts` PUT `z.enum`,
and the worker's `resolveProviderName` all derive from them rather than repeating a
literal list.

| provider | transport | default model | web search |
|---|---|---|---|
| `deepseek` | OpenAI SDK @ `api.deepseek.com` | `deepseek-v4-flash` | — |
| `claude` | `@anthropic-ai/sdk` | `claude-sonnet-5-5` | dated `web_search` server tool |
| `openai` | OpenAI SDK, chat.completions | `gpt-5` | — |
| `grok` | OpenAI SDK @ `api.x.ai/v1` | `grok-4` | Agent Tools API (`/v1/responses`) |
| `google` | native `:generateContent` REST | `gemini-3.5-flash-lite` | Google Search grounding |

**`ai_prompts.provider` is free text and NOT NULL, so "no provider" is stored as `''`.**
`providerOrDefault` maps blank → `DEFAULT_PROVIDER` (**deepseek** — `v4-flash` is ~3×
cheaper than its Pro tier at the same 1M context, the right choice for a fallback); an
unknown *non-blank* name still throws, so a typo fails loud instead of silently
generating on the house default. Every seeded row names a provider explicitly, so this
only affects blank rows and prompts newly authored in the modal.

Each provider owns the translation of the one canonical tool marker
(`{ type: "web_search" }`, from `constants/seedTools.ts`) into its own shape; providers
with no server-side search **drop** the marker rather than send it, and
`toolsForProvider` hides the toggle for them so the UI never offers a no-op.
`services/webPeopleSearch` is a second consumer of the `google` provider — it calls
`getLLM("google")` with its own pinned model and a 45s `params.timeout_ms` (the
registry-wide `llmRequestTimeoutMs` of 12min is sized for slow seeding, not a
user-facing search). There is deliberately **one** Gemini call path.

### Generation retries (and what we never retry)

`generateStructured` re-prompts up to 3× **only** on JSON-parse/validation failures.
A thrown **provider** error is never retried; an **out-of-credits / quota / billing**
error (`isOutOfCreditsError`) fails fast with a clear user-facing message
(`OUT_OF_CREDITS_MESSAGE`) rather than burning attempts (and money).

### Durable-job lifecycle (queue & background_jobs)

The in-memory queue is only the **scheduler** (bounded concurrency, in-process,
lost on restart). `background_jobs` is the **durable record** clients submit to and
poll. Dedup is enforced at the DB by a unique index on active `(type, dedupe_key)`,
so identical concurrent requests collapse to one job before anything is scheduled.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client (modal)
  participant API as Next /admin/seed
  participant R as ops-runner route
  participant BJ as background_jobs (durable)
  participant Q as InMemoryQueue (scheduler)
  participant W as work() handler

  C->>API: generate / save
  API->>R: POST /ai/generate | /admin/write
  R->>BJ: enqueueJob(type, dedupeKey)
  alt active (type,dedupeKey) exists
    BJ-->>R: existing job — deduped=true (200)
  else new row inserted (status=queued)
    BJ-->>R: new job — deduped=false (202)
    R->>Q: enqueue(jobId, payload)
  end
  R-->>API: {jobId, deduped}
  API-->>C: {jobId}
  Note over Q,W: drain() runs ≤ concurrency handlers
  Q->>W: handler(payload)
  W->>BJ: markRunning → work() → markSucceeded / markFailed
  loop poll until succeeded/failed
    C->>API: poll
    API->>R: GET /jobs/:id (or /ai/generations/:id)
    R->>BJ: read status/result/error
    BJ-->>C: {status, result, error}
  end
```

Jobs are declared via `defineBackgroundJob({type, work, concurrency})`, which owns
queue creation, registration, the `background_jobs` lifecycle, and `submit()` —
callers never construct `InMemoryQueue` directly.

**Failure-safety: a job can never stay non-terminal in-process.** The lifecycle is
hardened against the ways a poll used to hang forever (within a single process,
between reaper runs):
- `markRunning` runs **inside** the handler's try/catch — a transient DB blip on
  the very first status write drives the row to `failed` instead of stranding it at
  `queued` (and permanently blocking its dedup slot).
- The three status writes (`markRunning`/`markSucceeded`/`markFailed`) **retry with
  backoff** (`runStatusWrite` in `services/jobs/backgroundJobs.ts`), so a brief blip
  self-heals rather than waiting for the next boot reaper.
- The Supabase client has a **request timeout** (`makeTimeoutFetch`,
  `config.supabaseRequestTimeoutMs`), so no DB call — including the terminal write —
  can hang the handler indefinitely.
- If the terminal `markFailed` still fails (true DB outage), the handler **logs and
  resolves** (never an unhandled rejection silently swallowed by the queue); the boot
  reaper remains the last-resort backstop.

**Boot-time orphan reaper.** The scheduler is lost on restart, but a job left
`queued`/`running` keeps its row — and because the active-dedup unique index treats
those states as live, that orphan becomes a permanent dedup magnet: the next
identical submit collapses onto it and its client polls a job that can never finish
(→ a "stuck" modal until the 15-min client timeout). On startup `main.ts` calls
`reapOrphanedJobs()` (`services/jobs/backgroundJobs.ts`), which fails every
non-terminal row before the server accepts traffic. This frees the dedup slot and
turns any still-polling client's hang into a real failure. *Correct only for the
single-instance droplet deployment* — with multiple workers it would fail another
instance's in-flight jobs (see tech-debt: no periodic stale sweep / per-instance scoping).

**Tracing a seed.** The Next route logs the submit/poll lifecycle server-side as
structured `seed <event>` lines through `logEvent` (`services/seeding/jobs.ts`): `generate.submitted`
/ `save.submitted` (a **`deduped`** submit — the usual stuck-poll signature — is logged at
`warn`), terminal polls (`poll.succeeded` / `poll.failed` with the worker error), and
`ops_runner.error` / `unexpected.error`. ids/status/shapes only — never secrets or row
payloads.

### Passive auto-seed on page view

A second, **unauthenticated** entry point into the same section registries, for
"required, currently missing" content rather than admin-curated content: topics on
the nomination/podcast pages, and categories/tags on the podcast, nomination and
speaker pages (the platform requires at least one of each — `isTaxonomySatisfied`,
`constants/taxonomy.ts`).

`hooks/useAutoSeedMissingInfo.ts` fires once per mount (ref-guarded) when there's a
reason to believe something's missing, POSTing `legacy/to-port/api/v2/autoseed.ts`, which
resolves the podcast/nominee/speaker, does its own authoritative check per scope
(existing AI topics; `podcasts.categories/tags`; `podcast_nomination_metadata.tags`;
`profiles.categories/tags`), and hands whatever's actually missing to
`submitSeedingEnsure` (`POST /seeding/ensure`) as **explicit** `sections` — never an
omitted-sections gap-fill, which would also pull in `why_this_matters`/updates/
catalysts off a bare page view. Same dedup, same `background_jobs` lifecycle as the
admin path above; no separate prompts — it reuses `podcast.categories`,
`speaker.categories` and `nomination.tags` verbatim.

The App Router pages (podcast, nomination, speaker view) make the taxonomy half of this
call during SSR instead: `app/_shared/lib/seedMissingTaxonomy.ts` decides from the row the
page already read and posts the ensure from `after()`, so a crawler's visit is enough and
a page that has its taxonomy costs nothing. Both callers decide with one function,
`services/seeding/taxonomy.ts` (`missingTaxonomySection` / `taxonomySeedRequest`).

A **new vote** does the same from the server: the signatures POST route runs
`services/seeding` `missingTaxonomyAfterVote` (it returns the ensure bodies; the caller sends them off the response path), which reads the show's, the
guest's and the nomination's taxonomy and seeds only what is missing. The checks sit in the
app because ops-runner seeds a named section even when it has data (`docs/tech-debt.md`,
2026-10-03); once ops-runner checks for itself, every vote sends the ensure. Bulk imports
(`/api/v2/external/upload-votes`) seed nomination tags only, on a nomination's first vote:
`services/votes` `importVotes` returns the nominations whose first vote it wrote (`firstVotes`:
a new signature numbered 1), and the route's `effects` send one `nomination_tags` ensure for each,
after the response. No read: a nomination with no earlier votes has no tags.

`services/seeding/missing.ts` (`missingPodcastSections`, run by ops-runner) runs the equivalent check
for **campaign-activate's** gap-fill (`runCampaignSeeding`, no explicit `sections`)
— a different caller, same "categories AND tags, not categories alone" rule via the
same `isTaxonomySatisfied` helper (`constants/taxonomy.ts`, used by `services/seeding` `missing.ts`). Podcast/
speaker taxonomy has no tags-only prompt (only nomination does, since it has no
categories column to protect), so re-seeding for a missing tag regenerates the
category too — accepted, see the comments in both files.

## Core components & files

> The **frontend modal framework** — shell (`AdminFullScreenShell`), capability-slot
> `ManageSection` registry, operation modes (`SeedingModal` / `ManageModal`), and
> the `useSeedRunner` / `useBatchJobs` data layer — is documented in
> [admin-ops-modal.md](../admin-ops/architecture.md). This doc covers the **backend pipeline**
> only.

**Client** — `components/admin/seeding/`: `SeedingModal.tsx` (shell wiring),
`useSeedingFlow.ts` (state machine, consumes `useSeedRunner`), `steps/{Configure,Generate,Review}Step.tsx`,
`seedClient.ts` (submit→poll transport), `promptVars.ts`.
`components/admin/sections/sectionAdapters.ts` (result↔rows). Data layer:
`hooks/queries/useSeedRunner.ts` (over `useBatchJobs`),
`hooks/queries/useSectionSaves.ts` (batched save + shared poll).
Optimistic editing: `utils/admin/saveTargets/opsQueue.ts` (`deriveOpsQueue`, `OpsQueue`),
`components/admin/ui/shared/RowListEditor.tsx` (soft-delete overlay + Restore; the
dashed "New (unsaved)" card renders BELOW existing rows, so footer "Add" and paste
append to the bottom and scroll the newest row into view).
Section registries: `components/admin/sections/registry/{nomination,podcast,speaker}/`.
Copy-prompt / paste-from-AI (both modals + hub): `components/admin/sections/PasteFromAIPanel.tsx`
+ `promptPaste.ts` (pure helpers).

**Next app** — `services/seeding` (`jobs.ts`: generate, save, poll, the hub grant through the actor; `prompts.ts`: prompt read/in-place upsert), called by the Server Actions in
`app/_shared/admin/seedingActions.ts` (the routes were retired 2026-10-15);
`services/opsRunner/` (server-only ops-runner client; failures are `AppError("unavailable")`);
`services/seeding` `saves.ts` (write ops, `authorFor`), `overview.ts` (the tracker's page list, the
`get_admin_seeding_overview` port), `taxonomy.ts` / `autoseed.ts` (the ensure bodies callers send);
`services/appConfig/` (`readConfig` core; env-gated seeding/admin guardrails + debug flag).

**Shared contracts** (imported by the app and ops-runner through `@/`) —
`schemas/seeding/*` (generation output), `schemas/admin-ops/*` (`.strict()` write
schemas), `constants/ai_prompt_registry.ts` (`PromptKey → {outputSchema, declaredVars}`),
`constants/seedSectionRegistry.ts` (`SeedSection → {promptKey, table, action, buildWriteOps}`),
`constants/providers.ts` (canonical provider set + aliases + `DEFAULT_PROVIDER`),
`constants/aiModels.ts` (model ids per provider), `constants/seedTools.ts` (tool markers).

**ops-runner** — `http/routes/{ai,adminWrite}.ts`; `queue/defineBackgroundJob.ts` +
`queue/jobs/{aiGenerate,adminWrite}.ts`; `services/writes/{policy,validate,execute}.ts`;
`services/llm/` (provider registry + middleware + `providers/{claude,openai,grok,google,deepseek}.ts`);
`services/prompts/` (active-row fetch + render);
`services/structured/` (`index.ts` generate+retry, `creditErrors.ts`, `debugGenerate.ts`,
`debugFixtures.ts`); `services/timeoutFetch.ts` (Supabase request timeout).

**DB** — `background_jobs` (job status/payload/result/error/stats), `ai_prompts`
(active prompt template + provider/model/params, in-place edited, no versioning).

Adding a section: see [playbook.md](playbook.md) → "Adding a new seeding section" (12-step checklist).

## Trade-offs

- **In-memory queue, not a broker.** Simple + fast; **not durable across
  restart/redeploy** and not shared across instances. `defineBackgroundJob` is the
  single swap point if/when a real queue is needed.
- **In-place prompt edits, no versioning.** Lower complexity; no history/rollback or
  A/B of prompts.
- **Generate/write split = two round-trips + two polls.** More client choreography in
  exchange for a clean review-before-write step and a policied write boundary.
- **Railway shared-monorepo deploy** (no Root Directory) so the worker can import
  repo-root contracts — at the cost of a `watchPatterns` list kept in sync three ways.

## Strengths

- Clean tier separation; one envelope and one durable-job model everywhere.
- Every section's shape/prompt/table is single-sourced and worker-shareable.
- Writes are whitelisted and schema-validated; attribution is server-stamped.
- All jobs are inspectable/replayable rows in `background_jobs`.

## Weaknesses

- Job loss on worker restart (no durable delivery); clients must re-submit.
- ops-runner runs the app's seeding data functions (`services/seeding`: `missing.ts`, `hydration.ts`,
  `listCandidatePodcasts`, `platformProfileId`) since 2026-10-16; nothing to sync by hand, but a
  change to them reaches ops-runner too (its CI runs on PRs into `main`; the local Stop hook checks work into `develop`).
- No prompt versioning/rollback.
- Multi-step flow has more moving parts on the client to keep correct.

## Feedback & improvements

Lessons from bugs and candidate improvements; promote concrete debt to
[tech-debt.md](../../tech-debt.md) and cross-reference here.

- **Stuck-job hardening (2026-06-28 audit).** `markRunning` sat outside the handler
  try, the terminal `markFailed` could be silently swallowed by the queue, and Supabase
  calls had no timeout — together these could leave a row non-terminal for a whole
  process lifetime (the reaper only runs on boot), hanging the client poll until its
  15-min ceiling. Fixed by moving `markRunning` into the try, adding `runStatusWrite`
  retry, a Supabase request timeout, and a swallow-and-log terminal fallback. See the
  "Failure-safety" note above.
- **Out-of-credits no longer burns retries.** Credit/quota/billing errors now fail
  fast with a clear message instead of consuming generation attempts.
- **Catalysts contract mismatch fixed.** The write schema demanded `.url()` while the
  seeding schema allowed any ≤500-char string — a generated catalyst could pass
  generation then fail the save. Write schema relaxed to match.
- **Remaining debt** (see [tech-debt.md](../../tech-debt.md)): the dead/broken
  `POST /jobs/:type` route (bypasses the DB — unused, should be removed), no periodic
  stale-job sweep (only the boot reaper), and `section_id → prompt_key` registry
  collapse.
