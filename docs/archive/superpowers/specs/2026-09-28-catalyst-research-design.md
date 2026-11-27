# Catalyst research: verified people to tag, found on demand

**Date:** 2026-09-28 · **Owner:** @ankit · **Status:** Design approved in chat, spec awaiting review
**Architecture doc:** [docs/features/nominations-discovery/architecture-catalyst-research.md](../../../features/nominations-discovery/architecture-catalyst-research.md)

## 1. Goal

When a fan shares a nomination, offer them real people worth tagging: people with an
audience who would plausibly care about this guest on this show. Every handle offered is a
real, checked X account, because a wrong handle @-mentions a stranger from the fan's own
account.

Success looks like:

- Most nominations that fans actually share end up with 3 or more taggable catalysts.
- No catalyst is ever saved on the strength of an unchecked, model-supplied handle.
- Nothing is spent on nominations nobody engages with.

## 2. Rulings (Ankit, 2026-09-28)

1. **On demand only.** Research runs the first time a fan commits a vote (or opens the share
   step directly) on a nomination with fewer than 3 taggable catalysts. Once per nomination,
   under a daily cap. No backfill. ("I don't want costs for no reason.")
2. **Upgrade the existing generator (approach A).** The `nomination.catalysts` prompt moves to
   Gemini with Google Search grounding, and every result is checked before it is saved. Admin
   seeding, campaign activation and the on-demand trigger all use the same pipeline.
3. **Catalysts link to profiles.** `nomination_catalysts.catalyst_profile_id` points at the
   person's `profiles` row, which holds their handle, photo, bio and follower count. No
   `x_verified_handle` or `x_followers` columns.
4. **Our database before the internet.** Each candidate is matched against `profiles` (handle,
   then name, with bio as a tiebreaker) before any paid lookup. People we do not have are
   created as reserved profiles, like the web search does.
5. **Hover card data is stored.** Photo, name, handle, followers and bio on the profile; role
   and "why this pairing" on the catalyst row.

## 3. What exists today (origin/develop, da7e43e8c)

- `nomination_catalysts` (migrations `20260116000001`, `20260415190000`, `20260610100010`,
  `20260727120000`): keyed by `(podcast_id, nominee_profile_id)`, unique on
  `(podcast_id, nominee_profile_id, name)`. Its `x_handle` column is the **nominee's** handle,
  not the catalyst's. The catalyst's handle lives only inside `social_links` / `social_url`.
  Read by the public Key Catalysts section, the rally step's tag pills and the catalyst share
  card, all through `GET /api/v2/podcasts/[id]/nominations/[xHandle]/catalysts`.
- The `nomination.catalysts` prompt runs on `claude` / `claude-opus-4-8` with `web_search`
  (migrations `20260617000000`, `20260623120000`, `20260804130000`). It asks for 3 to 5
  catalysts and accepts an empty or non-X `social_url`. Nothing checks the handle.
- On prod (2026-09-28) only 5 of the 16 featured nominations had any catalysts at all.
- Tag pills (PR #2117): `prototypes/nominate/components/Steps.tsx` (RallyStep), fed by
  `useNominationCatalysts` in `useLiveRails.ts` and `taggableCatalysts` in `liveData.ts`. They
  sit inside the collapsed Customize panel. Toggling a tag fires no analytics.
- ops-runner's only Gemini path, `ops-runner/src/services/llm/providers/google.ts`, makes one
  call to AI Studio with `GEMINI_API_KEY`. That key answers HTTP 402 (depleted, j863). The app
  moved to Google Agent Platform in PR #2258 (`services/webPeopleSearch/provider.ts`,
  `geminiEndpoint()`).
- **Grounding needs two calls.** Measured 2026-08-18 (comment in the app's `provider.ts`): a
  Gemini call that carries a detailed output spec makes zero `google_search` queries. The app's
  web search does call 1 (short prompt, grounded, prose notes) then call 2 (format, no tools).
  ops-runner does one call, so anything it runs on Gemini with search may be answering from
  training data (polls' probe included, see tech-debt 2026-09-28).
- Profile creation in ops-runner: `people/profileResolver.ts::getOrCreateProfile` (by handle:
  profiles lookup, else Apify `danek/twitter-profile`, insert reserved profile; no name check,
  raw X avatar, no Elasticsearch index) and `people/createProfileFromWebPerson.ts` (by name:
  same-name dedupe, verify, `persistWebPersonImage` into `speaker-profile-images`,
  `indexSpeaker`).
- `reparent_nominee_content` (migration `20260610100012`) moves nominee-keyed rows on profile
  merge and claim (`pages/api/v2/auth/index.ts`, `profiles/claim.ts`, `profiles/index.ts`).

## 4. Design

**Taggable** throughout means: a `nomination_catalysts` row whose `catalyst_profile_id` points
at a profile with an X handle. Nothing else becomes a pill.

```mermaid
flowchart TD
  F[Fan commits a vote, or opens the share step directly] --> R[POST .../catalysts/research]
  R -->|fewer than 3 taggable| C{claim_catalyst_research}
  R -->|3 or more| X[ready: nothing spent]
  C -->|claimed| J[ops-runner job catalyst-research]
  C -->|running / done / cooldown / capped| X2[nothing spent]
  J --> L[Link existing catalysts that carry an X link]
  L -->|still fewer than 3| G1[Gemini call 1: short brief, Google Search on, prose notes]
  G1 --> G2[Gemini call 2: nomination.catalysts prompt + notes, JSON, no tools]
  G2 --> V[Resolve each candidate: handle in DB, name in DB, then X lookup]
  V --> W[Insert up to 6, link catalyst_profile_id, never overwrite]
  W --> D[Finalize the research row: found, rejected, searches]
  P[Share step polls GET .../catalysts every 5s for up to 90s] --> Pills[Tag pills with hover card]
```

### 4.1 Storage (one migration, needs @arnob's review per n13)

- `nomination_catalysts.catalyst_profile_id uuid null references profiles(id) on delete set null`,
  plus a partial unique index on `(podcast_id, nominee_profile_id, catalyst_profile_id)` where
  it is not null. That also stops the same person appearing twice (today's duplicate
  @rpnickson on Elon's nomination).
- New table `nomination_catalyst_research`, one row per nomination: `podcast_id`,
  `nominee_profile_id` (FK profiles, RESTRICT), `status` (`running` | `done` | `failed` |
  `skipped`), `found`, `rejected`, `rejections jsonb` (name + reason), `searches` (call 1's
  query count), `started_at`, `finished_at`, `error`. Unique on the pair. Service-role only
  (`REVOKE ... FROM public, anon, authenticated; GRANT ... TO service_role`).
- New function `claim_catalyst_research(p_podcast_id, p_nominee_profile_id, p_daily_cap)
  returns text`, service-role only. Under `pg_advisory_xact_lock` so the cap is exact:
  - no row: if 24h starts are at the cap, `capped`; else insert `running`, return `claimed`;
  - `running` and started under 15 minutes ago: `running`; older (the in-memory queue lost it
    on a restart): reclaim, `claimed`;
  - `failed` or `skipped`: reclaim after 6 hours, else `cooldown`;
  - `done` with `found = 0`: reclaim after 30 days, else `done`;
  - `done` with results: `done`.
  Every reclaim counts against the daily cap.
- `reparent_nominee_content` is recreated to also move `nomination_catalyst_research` rows and
  `nomination_catalysts.catalyst_profile_id`, deleting the moving row first where the target
  already has one (the unique indexes would otherwise abort the merge).
- Run `npm run migrations:check-order` after committing (g103). The existing token assertion
  pattern (g78) guards the prompt edit in 4.2.

### 4.2 Generation: two Gemini calls behind the one provider

- **Agent Platform switch.** `providers/google.ts` picks
  `https://aiplatform.googleapis.com/v1/publishers/google/models/{model}:generateContent` with
  `GOOGLE_AGENT_PLATFORM_API_KEY` when set, else AI Studio with `GEMINI_API_KEY`, mirroring the
  app's `geminiEndpoint()`. New `config.googleAgentPlatformApiKey`. The key must be set in both
  droplet env files (prod and staging) before this ships.
- **Research brief.** `PromptRegistryEntry` (`constants/ai_prompt_registry.ts`) gains an
  optional `researchBrief` template. Its tokens must be a subset of `declaredVars`. It lives in
  code, not in the admin prompt editor, so nobody can lengthen it and silently stop the
  searching. For `nomination.catalysts`: "Who could amplify a podcast conversation between
  {{nominee_name}} and {{podcast_name}}? Find people and organizations with X accounts who
  follow this guest's work or this show's subject, and say why, with their X handles."
  A registry test keeps every brief under 400 characters and free of output-format words.
- **Two calls.** `assemblePrompt` interpolates the brief into `RenderedPrompt.research`. When the
  resolved provider is `google`, the row has `web_search` and there is a brief,
  `generateStructured` makes call 1 once (fixed short research system prompt + brief, tools on)
  and then runs its existing format-and-retry loop as call 2 (the row's prompt, plus "Research
  notes from web search:" and call 1's text, no tools). Living in `generateStructured` rather
  than the provider means a formatting retry never repeats the paid grounded call. `LLMResult`
  gains `searches` (the provider reads `groundingMetadata.webSearchQueries`), surfaced as
  `stats.searches`. Other providers keep one call, so switching the row back to Claude keeps
  working. Prompts without a brief keep today's single call.
- **The prompt row.** A migration moves `nomination.catalysts` to provider `google`, model
  `gemini-3.5-flash-lite`, and rewrites the task: up to 10 candidates in relevance order, an X
  handle required for each, taken only from the research notes, a role label and one sentence
  on why this pairing (house copy rules: no em dashes, no hype words, no exclamation marks). It
  carries the DO-block token assertion. `declaredVars` do not change (the notes are appended by
  the provider, not a template token).
- **Schemas (shared contract).** `schemas/seeding/catalysts.ts`: `CatalystItemSchema` gains
  `x_handle` (bare, up to 15 chars, default "") and `catalyst_profile_id` (uuid, nullable,
  default null, filled by resolution); `CatalystsSchema` becomes `min(0).max(10)`.
  `schemas/admin-ops/nominationCatalysts.ts` gains `catalyst_profile_id`. The debug fixture in
  `ops-runner/src/services/structured/debugFixtures.ts` gains both fields (build-enforced).

### 4.3 Resolution: turning candidates into catalysts

New `ops-runner/src/services/catalysts/` (`index.ts`, `resolve.ts`, `types.ts`).
`resolveCatalystCandidates(deps, { candidates, podcastId, nomineeProfileId })` returns
`{ accepted, rejected }`. Each candidate goes through, in order:

1. **Handle in our database (free).** `profiles.x_handle` equals the candidate's handle
   (normalized with `formatTwitterHandle`, `.eq`, never `.ilike` per a14).
2. **Name in our database (free).** Exact first + last name, accent and case folded, with
   `_` and `%` escaped. Exactly one match that has an X handle: use that profile and its stored
   handle. Several matches: the one whose bio shares a word with the candidate's role wins;
   still tied, go to step 3. A name match never overwrites a profile's handle.
3. **X lookup (paid).** Apify `getUserProfile(handle)`: the account must be active, and the
   display name must contain the candidate's last name (people) or share a word of 3+ letters
   with it (organizations). That is stricter than web search's `displayNameMatches`, whose
   first-name loophole is g29. Then create the profile.

Then, for every accepted candidate: at least 10,000 followers (skipped only when a database
match has no stored count); not the nominee; not `@dlogosxyz`; not already a catalyst on this
nomination; not a duplicate within the batch. The first 6 in Gemini's order are kept.
Every rejection is recorded with its reason.

**Profile creation** reuses one path. The insert half of `getOrCreateProfile` is extracted into
`insertReservedProfileFromX(apifyData, handle)`, used by both the existing handle path and
catalysts. The image persistence in `createProfileFromWebPerson` is extracted into a shared
`persistProfileImage(slug, candidateUrls)` so catalyst photos land in `speaker-profile-images`
(X avatar links rot, g209). New profiles are indexed with `indexSpeaker`. The existing
`getOrCreateProfile` callers keep their behaviour.

**Where it runs.** A small `postGenerate` map in ops-runner, keyed by prompt key, applied after
`generateStructured` in both `queue/handlers/aiGenerate.ts` (admin review drafts) and
`campaigns/seeding/runCampaignSeeding.ts` (campaign activation), and called directly by the
research job. So every catalyst generation returns resolved, verified people. In the admin flow
profiles are created at generation time, before review; a discarded catalyst leaves a valid
profile behind.

### 4.4 The research job (ops-runner)

`defineBackgroundJob({ type: "catalyst-research", concurrency: 2 })` in
`queue/jobs/catalystResearch.ts`, with a dedicated `POST /jobs/catalyst-research` route mounted
before the generic `/jobs/:type` (see the comment in `http/server.ts`). Payload:
`{ podcast_id, nominee_profile_id }`. Steps:

1. Guardrails: `admin_management_disabled` or seeding debug mode finalizes the row as
   `skipped` and spends nothing (no dummy catalysts are ever written).
2. Link existing rows: catalysts on this nomination with an X link and no
   `catalyst_profile_id` are matched by handle in our database, else checked with one X lookup
   (active account, shares a 3+ letter word with the row's name). No follower floor here: an
   admin or an earlier seed already chose this person. Linked rows get `image_url` from the
   profile when they had none.
3. If fewer than 3 taggable catalysts remain: hydrate, generate (two calls), resolve.
4. Insert new rows: `name` and `image_url` from the profile, `social_links` =
   `[{platform: "x", url: "https://x.com/<handle>"}]`, `descriptor` and `comment` from Gemini,
   `display_order` after the existing rows, `created_by` the platform profile. Add-only: the
   write goes through the existing writes pipeline, whose `upsert` op gains an
   `ignoreDuplicates` flag, so an admin's row is never overwritten.
5. Finalize the research row (`done` / `failed`, counts, rejections, searches, error).
   Out-of-credit errors fail fast, never retried (existing rule). A run that saved nobody
   because the X lookup itself was unavailable is `failed`, not `done`, so it retries after 6
   hours instead of waiting 30 days.

The campaign seeding writer (`campaigns/seeding/sections.ts`) also gains
`catalyst_profile_id` and the add-only write.

### 4.5 The trigger (app)

- `POST /api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/research`, wrapped in
  `withPublicReadApi({ allowedMethods: ["POST", "OPTIONS"] })`. That rate limit is per
  instance (g25), so the real bound is the database: once per nomination plus the daily cap.
  With the service-role client it resolves the nominee (`resolveNomineeIdentifier`), requires
  at least one signature, counts taggable catalysts (3 or more: `ready`), calls
  `claim_catalyst_research`, and on `claimed` submits the job with `runInBackground`.
  Response: `{ success: true, data: { status } }`; `{ success: false, error:
  "nomination_not_found" }` for an unknown pair. Demo mode answers `done` without claiming.
- `services/opsRunner/client.ts` gains `submitCatalystResearch`.
- `constants/catalystResearch.ts` (a shared contract file, registered in
  `ops-runner/src/shared.ts` and the worker `tsconfig.json` `include`): `MIN_TAGGABLE = 3`,
  `MAX_SAVED = 6`, `MIN_FOLLOWERS = 10_000`, `DAILY_CAP = 50`, `RETRY_FAILED_HOURS = 6`,
  `RETRY_EMPTY_DAYS = 30`, `STALE_RUNNING_MINUTES = 15`, `POLL_INTERVAL_MS = 5_000`,
  `POLL_WINDOW_MS = 90_000`.
- `GET .../catalysts` adds, per catalyst, `profile` from
  `profiles!catalyst_profile_id(id, slug, first_name, last_name, x_handle, image_url, bio,
  x_follower_count)` (no `name` column on profiles, g140; select string without whitespace,
  g141), and adds a top-level `research_status` so the client can stop polling.

### 4.6 The share step (UI)

- **Trigger.** `NominateFlow` fires the research request once per pair per flow, when the vote
  commits (`useVoteCommit`'s `onCommitted`) or when the share step opens on a rally entry,
  whichever comes first. Never for a web pick (no nomination exists yet).
- **Taggable rule.** `taggableCatalysts` keeps a catalyst only if its linked profile has an X
  handle, and takes the handle from the profile. `TagCatalyst` gains `bio`, `followers`,
  `descriptor`, `reason` and `profileSlug`. The photo goes through the existing person-image
  path.
- **Pills out of Customize.** The tag row sits under the message, visible whenever there is at
  least one taggable catalyst or research is running. Pills stay default off, and a toggle
  keeps today's behaviour (it resets a hand edit).
- **Research running.** While `research_status` is `running`, a row reading "Finding people you
  could tag" holds the pills' space. The catalysts query refetches every 5 seconds for up to 90
  seconds, then the row turns into pills or collapses.
- **Hover card.** Pointer devices: hovering a pill (or focusing it with the keyboard) opens a
  small card: photo, name, @handle, follower count, role, the one-line reason, and the X bio
  clamped to 3 lines. Built on the existing Radix Popover (the repo has no HoverCard). Touch:
  a tap toggles the tag as today; a press-and-hold of 450 ms opens the same card. (Default,
  open to change.)
- **Analytics.** The share already goes through `useShare`; the rally step passes
  `{ catalysts_tagged: <count> }` as the `extra` properties so every share records how many
  catalysts it tagged. No new event name. Documented in `docs/analytics-events.md`.

### 4.7 Demo mode

`nomination_catalyst_research` and `claim_catalyst_research` go into
`mocks/demo/OUT_OF_DEMO_SCOPE.ts` with the reason "research spends money; demo never reaches
ops-runner", and the route short-circuits to `done` in demo. The GET route's new profile join
needs a `relations.ts` entry for `catalyst_profile_id`. `coverage.test.ts` enforces both.

## 5. Testing

- **ops-runner unit:** the resolver order (handle, name, tiebreak, X lookup), the strict name
  rule including g29's first-name case, the follower floor, every exclusion, the cap of 6 and
  the order kept; the two-call request bodies (call 1 has `google_search` and no output spec,
  call 2 has no tools and carries the notes); the Agent Platform endpoint choice; the research
  job's skip paths and add-only write; the reparent additions. Mutation-test the "never trust a
  model handle without a check" rule. Run `npm run typecheck && npm test` in ops-runner locally
  or dispatch `ci-ops-runner.yml` (it is not a PR check, g94).
- **Registry and prompt:** the brief length and token test; `aiPromptTemplateTokens.test.ts`
  covers the new row.
- **Database:** pgTAP for `claim_catalyst_research` (every state, the cap, reclaim) on a
  Supabase preview branch.
- **App:** route tests (not found, ready, each claim answer, demo); `taggableCatalysts` with
  and without a linked profile; RallyStep renders pills outside Customize, the researching row,
  and the hover card.
- **End to end:** on the PR's Supabase preview branch with seeding debug off and real keys,
  vote on a nomination that has no catalysts, watch the research row go `running` to `done`,
  check the new profiles and links, and see the pills appear. `next build` in the gate.

## 6. Rollout and prerequisites

1. `GOOGLE_AGENT_PLATFORM_API_KEY` in both ops-runner droplet env files (Ankit; the droplets
   are reached through the GitHub Actions SSH secrets, t161).
2. @arnob reviews the migration (n13).
3. Kill switches: `admin_management_disabled`, or `DAILY_CAP = 0`.
4. Testnet QA needs `app_configs.ops_runner_seeding_debug = false` on staging. Non-prod
   defaults debug ON, the job finalizes `skipped` and spends nothing, and because the tag
   pills now require a linked profile, catalysts that showed pills before this change show
   none until a real run links them.

## 7. Cost

Per research run, at most: 2 Gemini `gemini-3.5-flash-lite` calls (one grounded) and up to 10
Apify profile lookups, minus every candidate already in `profiles`. At most 50 runs a day.
Linking existing catalysts costs Apify lookups only.

## 8. Out of scope

- Tagging the guest, the show and the host (Spin's tag row).
- Keeping a hand-edited message when a tag is toggled (Spin's behaviour).
- Moving polls' grounded probe onto the two-call path (logged in `docs/tech-debt.md`).
- A backfill, and an admin view of research runs.
