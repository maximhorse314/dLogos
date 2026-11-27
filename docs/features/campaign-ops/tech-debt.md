# Tech debt: campaign-ops

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S2][bug] campaign-activate mode flag + seeding-ping upgrade (2026-08-03)

**`nomination.catalysts` prompt is broken in production; nothing in CI catches
the class of bug.** The three 2026-07-29 catalyst migrations
(`20260729150000_catalysts_prompt_email_company`,
`20260729160000_catalysts_prompt_kind_instruction`,
`20260729180000_catalysts_prompt_drop_attio_fields`) each do
`SET user_prompt = E'<whole template>'` using a header copied from a
pre-2026-07-27 version, which reintroduced `{{x_handle}}` — a token
`20260727140000_seeding_prompts_guest_identity.sql` deliberately removed and that
`constants/ai_prompt_registry.ts` no longer declares for that key. Since
`ops-runner/src/services/prompts/index.ts::interpolate` throws
`PromptVarError` on any template token absent from the hydrated vars (extra
hydrated vars are harmless; missing template tokens are fatal), that section
fails **100% of generations** — campaign-activate and the admin Seeding modal
alike. Confirmed on both live activations of 2026-07-31 (`❌ catalysts: Missing
template variable: x_handle`). The same wholesale overwrite also dropped the
`{{guest_identity}}` block and the `{{campaign_context}}` research block that
two earlier migrations had added, so catalysts also lost both grounding fixes.
Owed: (a) a migration restoring the template, carrying a `DO $$` assertion on
the final token set — the pattern that made the 07-27 migrations safe; (b) a
build-enforced test parsing `{{tokens}}` out of every `ai_prompts` template in
`supabase/migrations/**` (last writer per key wins, by timestamp) and comparing
to `declaredVars` — caveat, the admin PUT edits the active row in place, so a
migration-derived check can still drift from live prod; it catches the migration
class, which is the one that happened; (c) **rule going forward:** edit prompt
templates with `replace()` on a needle, or assert the token set after a
wholesale `SET`. Deliberately NOT fixed in this PR — a prod content migration
plus a CI guard shouldn't ride along with a behaviour change. **Fixed separately in
PR #2022** (`20260804130000_fix_catalysts_prompt_undeclared_x_handle.sql` +
`constants/__tests__/aiPromptTemplateTokens.test.ts`); see that PR's tech-debt entry
for the guard's deliberate scope gaps.

**`constants/__tests__/aiPromptRegistry.test.ts:15` is red on `develop`.** It
asserts `toEqual` a 5-element `declaredVars` for
`nomination.embedded_media`/`updates`/`catalysts`, but catalysts gained a 6th
(`catalyst_kind_instruction`) on 2026-07-29 and the assertion was never updated.
Verified locally: 4 pass / 1 fail. The one suite that exists to guard this key's
declared vars has been failing unnoticed. Bundled with the fix above.

**`nomination.embedded_media` returned `no_content` on both live 2026-07-31
activations.** Grok + Live Search found no demand posts for either guest. That's
the honest `no_content` path working as designed, but two-for-two on a section
whose entire job is finding real X posts suggests the prompt or the search
configuration needs a look, not just the reporting.

**No per-leg retry or resume in `runCampaignActivate`.** A single failed leg
means re-running the whole activation, which duplicates every leg that already
succeeded (Linear project, Slack channel, PostHog dashboard are all
non-idempotent). Today the only mitigation is that `mode` lets you re-run a
narrower slice. A resume keyed on what the `background_jobs` row already
recorded is the real fix.

**A vote-only activation leaves almost no trace on the Airtable row.** It writes
CONTACTS' `dLogos URL` and nothing else — `Lifecycle` is deliberately full-only
(it would claim "Live" for a campaign with no channel/project/dashboard), and
there is still no Airtable status field for "activation ran and failed" (logs
only, via pm2). A per-run status field would cover both gaps.

**The campaign channel now carries its three page links twice** — once in the
`*Pages*` message, once beside the seeding status dots (the status lines were
hyperlinked in this PR at the team's request). Collapsing the `*Pages*` message
is the tidy follow-up; left alone here because dropping a message people already
read wasn't asked for.

**`ops-runner`'s response envelope only just gained `message`.** `http/respond.ts`
now takes an optional user-facing `message` alongside the developer-facing
`error` (the standard envelope, [api playbook](../api/playbook.md)), but it is **optional** so existing
responses keep their exact serialized shape — only `POST /campaigns/activate`
populates it so far. Every other ops-runner route still returns
`{success, error, data}` and should be brought up to the standard as it's
touched.

Verified: `bun ../node_modules/typescript/bin/tsc --noEmit` clean across
`ops-runner` (production **and** tests), after sanity-checking the runner with a
deliberate injected type error. `campaignSeedingReport.test.ts` +
`writeSeedingStatusToAirtable.test.ts` = 33/33 under bun.
`campaignsRoute.test.ts` and `campaignActivate.test.ts` use
`jest.mock`/`jest.requireActual` and **cannot execute under bun's runner**
(`jest.requireActual is not a function`) — they are CI-only, and the original
`campaignsRoute.test.ts` already failed 3/4 here before this change, so that is a
pre-existing harness limitation, not a regression.
---

## [S2][bug] Campaign Ops activation job — vote resolution (2026-07-23)

- **No `DEBUG_CAMPAIGN_ACTIVATION_SYNC`-style gate on the new vote-resolution leg
  either** — `resolveCampaignVote` (ES search, Apify scrape/web-search, and the
  `nomination_signatures` write) runs unconditionally like the rest of
  `runCampaignActivate`, for the same "stay consistent with the already-ungated Linear
  step" reason noted above. Covered by the same future `DEBUG_CAMPAIGN_ACTIVATION_SYNC`
  fix.
- **No Airtable status write-back on vote-resolution failure** — per explicit user
  decision (2026-07-23): a failed podcast/guest/vote resolution fails the whole
  `campaign-activate` job (visible via pm2 logs / `background_jobs.status`), but nothing
  is written back to the NOMINATIONS row yet. A status field write-back is planned as
  separate future work — do not build it opportunistically as part of unrelated changes
  to this job; it needs its own field-name confirmation (see the write-back item above)
  and design.
- **`campaigns/vote/index.ts` takes the Elasticsearch top hit unattended, with no
  confidence threshold** — mirrors how in-app search ranks results (including the
  signature-count rerank), but there's no human eyeballing the match here. A
  low-relevance top hit could resolve to the wrong podcast silently succeeding instead
  of failing loud. If this turns out to matter in practice, add a minimum-score/
  relative-margin check that throws (fails the activation) instead of guessing.
- **Linear and PostHog legs are not idempotent — re-activating an already-activated
  record creates DUPLICATE real artifacts.** Confirmed live 2026-07-23 (g39): re-running
  `campaign-activate` for the same NOMINATIONS row created a second real Linear project
  and a second real PostHog dashboard alongside the first. Neither leg checks the row's
  existing `"Linear Record"` field (or an equivalent PostHog marker — none exists yet)
  before creating. Slack incidentally fails on retry (`name_taken`) rather than
  duplicating, and the vote leg is genuinely idempotent (`nomination_signatures` unique
  constraint) — Linear/PostHog have neither protection. Fix: each leg should check for
  (and reuse or skip) an existing artifact before creating one, the same way the vote
  leg already does.

## [S3][gap] Campaign tiers: promotion has no per-step retry/resume (2026-08-10)

`runCampaignPromote` (`ops-runner/src/queue/jobs/campaignPromote.ts`) runs its steps as a
straight-line sequence (Simple-tier issues → re-seed → Slack channel → PostHog dashboard →
resources → overview re-render → canvas/messages/subscription → `Campaign Tier`/
`Lifecycle`), not `Promise.allSettled` legs like activation. If any step throws — Slack
succeeds but PostHog throws, say — everything after it (resource attachment, the overview
banner, the canvas update, and both Airtable write-backs) never runs, and the only recovery
today is re-running the whole job. `buildSlackCampaignChannel` and
`buildPostHogCampaignFromTemplate` are exactly as non-idempotent on a second promotion
attempt as they are on a second activation (gotcha g39) — a naive retry mints a second
channel and a second dashboard. No pre-check exists for "does this campaign already have a
Slack Channel URL" before calling `buildSlackCampaignChannel` again.

Fix, when it matters: either make each step idempotent (check the Airtable field before
creating; skip if already set) or persist enough state to resume from the failed step
rather than the top. Deferred because promotion isn't triggered automatically yet (see
`docs/features/campaign-ops/architecture.md` "Tiers: Lite → Simple") — there's no real-world retry
pressure until the Linear webhook + Airtable automations that call `/campaigns/promote`
exist.

## [S3][dx] Campaign Ops Attio integration — DISABLED, only list creation kept (2026-07-30)

The Attio campaign-lists + catalyst-sync feature built 2026-07-29 (list
creation per campaign, catalyst-to-Attio push from campaign-activate's
seeding leg, a standalone `POST /attio/catalysts` HTTP entry point, and the
admin/manual catalyst-add sync path) has been **disabled from every
automatic trigger and had its catalyst-push half removed entirely**, at
Arnob's request. Only the campaign LIST-CREATION capability is kept, unwired,
for potential future use.

**Kept (present in the codebase, zero callers anywhere):**
`ops-runner/src/campaigns/attio/index.ts` now exports only
`buildAttioCampaignLists`, `findCampaignAttioLists`, and
`campaignListApiSlug` (list find/create + the deterministic
podcast+guest-slug identity a list is keyed on) — nothing calls any of them.
Its unit tests (`campaignAttioBuilder.test.ts`, trimmed to match) and smoke
test (`smoke-test-attio-campaign.ts`, trimmed to just the list-creation
idempotency check) are kept alongside it. Also kept, and independent of
Attio entirely: `{{catalyst_kind_instruction}}` / `CatalystItemSchema.type`
(`"person" | "org"`, `RunCampaignSeedingInput.catalystKinds`) — this controls
what kinds of catalyst the model looks for on the PUBLIC nomination page's
catalysts section. It currently has zero consumers of its own (its only
former reader, the catalyst push's org-skip, was removed with everything
else below) but is left in place as a real, Attio-independent content
capability for a future consumer.

**Removed entirely (the catalyst-push half, not just its automatic wiring):**
`ops-runner/src/campaigns/attio/syncCatalyst.ts` (`syncCatalystToAttio`,
`resolveCampaignIdentity` — the standalone single-catalyst entry point) and
`ops-runner/src/http/routes/attio.ts` (`POST /attio/catalysts`) + its
mount in `http/server.ts`, plus `campaigns/attio/index.ts`'s
`syncCatalystToLists`/`addCatalystsToAttioLists`/`AttioCatalystInput`/
`SyncCatalystStatus`/`SyncCatalystResult` (the actual Attio-push functions —
there is no longer any way to push a catalyst to Attio, manually or
automatically). Their tests (`attioRoute.test.ts`,
`campaignAttioSyncCatalyst.test.ts`) were deleted with them.
`campaignActivate.ts` no longer builds an Attio leg, awaits `attioPromise`,
or threads `attioListIds` into `runCampaignSeeding`; `RunCampaignSeedingInput`
no longer has an `attioListIds` param, and `seedOneSection`'s catalyst-push
block is gone. On the frontend: `services/admin/syncCatalystsToAttio.ts`
(the fire-and-forget chokepoint both admin AI-seeding saves and manual
Manage-modal catalyst adds funneled through) and its call from
`runContentSaveJob`, plus `services/opsRunner/client.ts`'s
`syncCatalystToAttio`/`AttioCatalystSyncInput`/`AttioCatalystSyncResult`. The
`email`/`company`/`company_domain` fields on `CatalystItemSchema` (they
existed only to feed the push, never persisted to `nomination_catalysts`)
were dropped too, along with their inputs in `PeopleReview.tsx` /
`components/admin/sections/registry/nomination/catalysts.ts`; migration
`20260729180000_catalysts_prompt_drop_attio_fields.sql` reverts the
`nomination.catalysts` prompt content to match (keeps
`{{catalyst_kind_instruction}}` + `type`).

**Also kept, unchanged:** the generic `services/attio/` REST client
(`createList`/`upsertPerson`/`upsertCompany`/`addRecordToList`/etc.), its
test suite, `ATTIO_API_KEY`/`ATTIO_API_URL` in `config.ts`, and the generic
smoke test `ops-runner/src/scripts/smoke-test-attio.ts` — a standalone
service with no campaign-ops coupling, never touched by this change.

If campaign-ops Attio catalyst sync is rebuilt later, the resolved research
from the original 2026-07-29 build (commits `0b70342db`..`ab1052912` on
`feature/campaign-ops`, since reverted) is worth reading before redoing it
from scratch:
- `workspace_access` must be `"full-access"` (the dLogos plan 403s on
  `"read-and-write"`/`"read-only"`).
- Campaign list schema (Orgs: Stage/Estimated contract value/Projected close
  date/Close confidence/Owner; People: Status) was pulled from the real
  reference Saylor x JRE lists, which had themselves drifted from each other
  — the kept `buildAttioCampaignLists` still sets this schema up.
- Catalyst push dedupe (removed, not currently reproducible from the kept
  code): upsert-by-email for people, upsert-by-domain for companies,
  membership-checked before adding to a list (Attio doesn't dedupe list
  entries itself).
- Org-typed catalysts were never routed anywhere (the push only ever created
  People records) — that table-routing work was still undone when the
  feature was removed.
- Attio's API has no `DELETE /v2/lists/{id}` — only the UI can remove one.

## [S3][gap] Campaign Ops activation job — Slack invites, canvas fields, Linear-Slack connect (2026-07-23)

- **Linear's API cannot connect a project to a Slack channel or configure its
  notifications — confirmed via the SDK, not just docs.** Checked `ProjectCreateInput`,
  `ProjectUpdateInput`, and `TeamCreateInput`: none carry any Slack/channel/notification
  field. Every mutation that DOES connect Slack (`integrationSlackProjectPost`,
  `integrationSlackOrgProjectUpdatesPost`, etc., all returning `SlackChannelConnectPayload`)
  requires a `code` param — an OAuth authorization code from Slack's interactive "Add to
  Slack" consent screen, scoped to the channel a human picks during that flow. There is no
  automatable equivalent (a fully-scripted OAuth click-through would mean impersonating a
  human's consent action — not something to build). Current mitigation: the Linear project
  overview (`campaigns/linear/template.ts` `OVERVIEW_TEMPLATE`) leads with an ACTION
  REQUIRED notice naming the real Slack channel + url (re-rendered via `enrichProject`
  once the channel exists, alongside the canvas final-links update) so a human does the
  one remaining manual step. If this needs to be fully automated later, the real path is
  Linear webhooks (plain API-key `webhookCreate`, no OAuth) → a new ops-runner receiver
  endpoint → relay relevant events to the channel via `chat.postMessage` — a real feature
  (public endpoint, signature verification, event filtering), not a quick fix.
- **`services/slack` `listWorkspaceMemberIds` needs the `users:read` OAuth scope** on
  `CAMPAIGN_OPS_SLACK_BOT_TOKEN`, which may not be granted yet (the token was previously
  scoped only for channel/canvas/chat operations — see the channels:manage/channels:read
  history above). If it's missing, every campaign-activate call will fail loud on the
  Slack leg with a `missing_scope` error the first time this runs live — verify the scope
  is added before relying on the "invite everyone" behavior in production.

## [S3][cleanup] Campaign-ops AI content seeding (2026-07-23)

- ~~**`constants/seedSectionRegistry.ts`'s `formatRows` is dead code in the app.**~~
  **Resolved 2026-10-01:** deleted with its tests. The history:
  Traced every live caller of `getSeedSection`/`SEED_SECTIONS` (`legacy/to-port/api/v2/admin/
  seed.ts`, `services/seeding/saves.ts`) — none call `.formatRows`. The admin
  review UI reads generation output straight through each section's `rowSchema`
  (`components/admin/sections/registry/*`), and the save path uses only
  `buildWriteOps`. `formatRows` is only exercised by its own unit tests
  (`constants/__tests__/seedSectionRegistry*.test.ts`). Left as-is (out of scope for
  this change) — either wire it into the actual generate→review flow or delete it
  + its tests. `ops-runner/src/campaigns/seeding/sections.ts` (the new
  campaign-activate native seeding registry) uses its OWN fresh row-formatting
  logic rather than sharing this dead code — see the [seeding playbook](../seeding/playbook.md) "Adding a new seeding
  section" step 12.
- **[2026-07-24 RESOLVED for podcast, nomination/speaker still deferred] Campaign-
  activate's seeding leg no longer skips entirely for an X-less guest.** Previously
  `runCampaignActivate`'s seeding leg (`queue/jobs/campaignActivate.ts`) returned
  `{ disabled: true, pages: [] }` whenever `vote.guestXHandle` was null — the exact
  same report shape the real `admin_management_disabled` gate uses, so the Slack
  canvas/message showed "seeding skipped (admin management disabled in this
  environment)" for an X-less guest even when the config flag was `false`. Fixed:
  `runCampaignSeeding` (`campaigns/seeding/runCampaignSeeding.ts`) now always seeds
  the podcast page (it never needed an x_handle) and marks the nomination/speaker
  `SeedPageResult`s with `skipped: "no_x_handle"` instead; `seedingReport.ts`'s
  `statusLine` renders those as "⚪ Nomination — skipped (no X handle)" instead of
  the admin-management message, and the report-level `disabled` field is now only
  ever set by the real config gate. Nomination/speaker seeding for X-less guests is
  still **not built** — `checkMissingNominationSections`/`checkMissingSpeakerSections`
  and their write-side `hydrateVariables` context are keyed on `x_handle`, so keying
  them on `nominee_profile_id` instead (matching the rest of the general-purpose-
  nominations work above) is the follow-up if this turns out to matter in practice.
- **[RESOLVED 2026-07-29] Airtable seeding-status write-back.** NOMINATIONS
  "Nomination Page Seeded?", CONTACTS/PODCASTS "Page Seeded" were unused, writable
  fields. `campaigns/seeding/writeSeedingStatusToAirtable.ts`
  now writes all three straight off the seeding leg's `CampaignSeedingReport`, once
  per page (`isPageFullySeeded` — true only when every tracked section for that page
  is `seeded`/`already_seeded`), wired into `campaignActivate.ts` right after
  `seedingReport` is computed, independent of the Slack leg and best-effort per table.
  Deliberately NOT written: NOMINATIONS' own "Podcast Page Seeded"/"Speaker Page
  Seeded" fields — those are read-only lookups off PODCASTS/CONTACTS, so writing the
  underlying row's checkbox is what populates them (writing the lookup itself 422s).
  Also not written: PODCASTS' "Page Seeding Status" (`multipleSelects`) — its option
  values were never captured live, and writing an unverified value to a
  `multipleSelects` field mints a new option into the base's taxonomy rather than
  erroring, so it's left alone until someone confirms the real choice list. The same
  write also carries the guest's real dLogos speaker-page URL onto CONTACTS' own
  "dLogos URL" field (in the same PATCH as its "Page Seeded" checkbox) — the identical
  `CampaignVars.guestPageUrl` value Linear/PostHog/Slack already use, resolved from the
  NOMINATIONS row's `Guests` link (`hydrateCampaignVars.ts`'s `guestRecordId`). PODCASTS
  has an equivalent "dLogos URL" field that isn't written yet — not asked for, flagged
  here as the obvious next symmetrical piece if wanted.
- **[RESOLVED 2026-08-31] Airtable seeding-status write-back regressed via field
  rename.** Someone renamed CONTACTS' and NOMINATIONS' checkboxes from "Page Seeded" /
  "Nomination Page Seeded?" to a shared "Page Seeding Status" name sometime after the
  2026-07-29 fix above landed; PODCASTS' own "Page Seeded" field was left as-is. The
  hardcoded field-name literals in `writeSeedingStatusToAirtable.ts` weren't updated,
  so every activation's CONTACTS/NOMINATIONS write-back silently 422'd (best-effort,
  so it never failed the activation, but Airtable was left out of sync — confirmed
  live via the Airtable base's own schema against the two failing PATCHes' target
  field names). Fixed by updating the two literals to "Page Seeding Status". Flagging
  for anyone touching this file again: there's no shared registry for these Airtable
  field names (unlike the app's `constants/` registries), so a future rename in the
  base will silently break this again unless someone adds a schema-check test or a
  runtime assertion.
- **Airtable client swallows the real error body on non-2xx responses.**
  `ops-runner/src/services/airtable/client.ts`'s `request()` throws only
  `` `Airtable API ${method} ${path} failed: ${status}` `` — the response body (which
  would have said `UNKNOWN_FIELD_NAME` and named the field, e.g. for the regression
  above) is discarded. This is deliberate ("errors are sanitized to the status code
  only", mirroring `getResendClient`) for responses that could leak toward a client,
  but `writeSeedingStatusToAirtable`'s errors only ever reach our own server logs —
  nothing external. Worth capturing the body server-side-only (still never returned
  over the API envelope) so the next Airtable write failure is diagnosable from logs
  alone instead of requiring a live schema pull to cross-check.
- **Pre-existing failing tests found, unrelated to this change.** 5 tests in
  `legacy/pages-router/__tests__/app-api/admin/seed.save.test.ts` fail on `main`/`develop` as of
  this commit (confirmed via `git stash` — same 5 failures with none of this
  change's edits applied). Not investigated or fixed here; flagging so it isn't
  mistaken for a regression from this work.

## [S3][gap] Campaign Ops activation job — Slack wiring (2026-07-22)

- **`ops-runner/src/queue/jobs/campaignActivate.ts` has no env write-gate** — every
  other external-writing job in this codebase follows the "environment-gated external
  writes" pattern (e.g. `DEBUG_RESEND_SYNC`, default off, see `ops-runner/src/services/resend`
  `isResendSyncEnabled`), but `runCampaignActivate` calls Linear and now Slack
  unconditionally whenever the job runs and a token is configured — there's no way to
  run it in staging/dev without actually creating a real Linear project + Slack channel.
  Not added as part of the Slack wiring (2026-07-22) to stay consistent with the
  already-shipped, ungated Linear step rather than gating one integration and not the
  other. Fix: add one `DEBUG_CAMPAIGN_ACTIVATION_SYNC` gate (mirroring
  `debugResendSync`) covering the whole job, applied to Linear and Slack together (and
  Drive/PostHog when they're wired in).
- **Campaign-activate write-back field names are unverified against the real Airtable
  base** — this predicted exactly what happened: the `"Slack Channel"` write-back
  (added 2026-07-22) 422'd on every real run because that field never existed on the
  real `NOMINATIONS` table (confirmed live via the meta API, 2026-07-23 — checked all
  95 fields). Resolved for Slack by removing the write-back entirely (team decision:
  no new Airtable field, no write-back — same as Drive/PostHog, which never had one).
  `"Linear Record"` is a real field and still works. No shared field-name registry
  exists for this table the way `schemas/admin-ops/` provides for Supabase writes —
  still worth building before wiring any *future* write-back (Drive/PostHog),
  so a typo'd/renamed field fails at review time instead of on every live run.
