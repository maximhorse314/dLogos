# Resend Contact Sync & Segmentation

How a campaign action (Phase 1: a **vote**) becomes a Resend **contact + segment
membership + event**, driven by one registry and one helper running in ops-runner.
Email itself is fully delegated to Resend (see CLAUDE.md → Standalone Backend Services);
we only sync *who did what*.

Companion docs: design spec
[`docs/superpowers/specs/2026-06-24-resend-contact-sync-phase1-design.md`](../../superpowers/specs/2026-06-24-resend-contact-sync-phase1-design.md)
(the how/why detail + phasing); **CLAUDE.md** is the rules;
[`tech-debt.md`](../../tech-debt.md) is what's owed;
[`docs/runbooks/resend-maintainers.md`](../../runbooks/resend-maintainers.md) is the marketing/outreach guide.

## Design pillars

1. **One canonical registry per concept.** Events, properties, and segments are each
   defined once in `constants/resend/` and imported everywhere — never an inline event
   name or property key at a call site (same single-source rule as the rest of the app).
2. **One caller-stable helper.** `recordSupporterEvent(eventKey, payload)` is the entire
   public surface. The registry entry for `eventKey` decides which segments to ensure,
   which properties to set, and which event to emit. Internals can change freely; callers
   pass a key + payload and never change.
3. **Resend's go-forward model.** Global contacts (no audience) + named segments + (later)
   topics. Grouping is segment membership we set explicitly, not dashboard filters.
4. **Never block the user action.** The API fires-and-forgets a payload to ops-runner
   (`runInBackground`); the worker's serial queue handles Resend. The sync is best-effort
   and can never fail or slow a vote.
5. **Our DB is the source of truth; Resend ids are a cache.** `resend_segments` is
   rebuildable; drift is repaired by an idempotent reconcile, not trusted blindly.

## Key considerations

- **Provisioning ordering.** A property/segment/event must exist in Resend before a
  contact write references it. Runtime property-ensure was dropped in Phase 2 — property
  definitions are owned solely by `bootstrap-resend.ts`. **Provisioning auto-runs on every
  prod ops-runner deploy** (`deploy.sh` → `bootstrap-resend`, best-effort/non-fatal) — so
  the registry self-provisions on every merge to `main`. It does **not** run on `develop`:
  there is a **single Resend workspace**, so a staging run would duplicate segments and
  needlessly populate staging's `resend_segments`. Testnet/staging is provisioned
  **manually** (run the script locally) when debugging. Segments stay **cache-first** (our
  DB/registry is source of truth; rare cold-cache dups are accepted rather than requiring
  live pagination on every contact write — see `tech-debt.md`). A **registry-validation
  test** (`ops-runner/src/__tests__/resendRegistry.test.ts`) runs in CI on every PR via
  the existing `ci-ops-runner.yml` (`constants/**` filter covers `constants/resend`).
- **Environment safety.** `DEBUG_RESEND_SYNC` is **optional, OFF by default, debug-only** —
  lives in the **ops-runner droplet env** (not Vercel). Set `"true"` ONLY on testnet to
  debug the integration. The worker route short-circuits when it's off (no job created).
  Unset / not-`"true"` ⇒ zero Resend writes from campaign actions.
- **Idempotency.** Contact upsert (create→update-on-exists), segment ensure
  (cache → create-if-missing), and the reconcile are all safe to re-run.
- **Action-scoped campaign segments.** A vote joins `Campaign Voters` for the nomination,
  not a generic "everyone for this nomination" segment, so "email all Saylor JRE voters"
  stays possible as later actions add their own per-nomination segments.

## Core components

| Concern | File | Role |
|---|---|---|
| **Registry — single source** | `constants/resend/{properties,segments,events,index}.ts` | property catalog (key/type/fallback); global + dynamic segment descriptors (slug **key** + readable **name**); event definitions + per-event effects (supporterType, segments, properties, resendEvent) |
| **The one helper** | `ops-runner/src/services/resend/index.ts` | `recordSupporterEvent(eventKey, payload, deps)` — reads the registry, upserts contact + memberships in one `create` call (update fallback on exists), emits the event; swallows all errors |
| Durable job | `ops-runner/src/queue/jobs/resendSupporterEvent.ts` | `resend-supporter-event` job (concurrency 1 — serial Resend lane); `defineBackgroundJob` factory |
| Throttle + retry | `ops-runner/src/services/resend/callResend.ts` | `RESEND_MIN_INTERVAL_MS = 250` (≈4/s) token-bucket + 429-retry; backoff `[500,1000,2000]` ms, `MAX_RETRIES = 3`; wraps every Resend call |
| ops-runner route | `ops-runner/src/http/routes/resend.ts` | `POST /resend/supporter-event`; single gate (`DEBUG_RESEND_SYNC`); returns 202 (new job) / 200 (deduped or skipped / gate-off) |
| Contact enricher | `ops-runner/src/services/resend/enrich.ts` | `buildSupporterResendContactProperties(email, profileId, deps)` — one DB round-trip (RPC `build_supporter_resend_contact_properties`) → full 14-property map; called for every event |
| Contact upsert | `ops-runner/src/services/resend/contacts.ts` | one `resend.post('/contacts', {properties, segments:[{id}]})` call; `update` + segment-add fallback on "already exists" |
| Segment cache + ensure | `ops-runner/src/services/resend/segments.ts` + `resend_segments` table | `ensureSegment(key,name)`: cache → `segments.create` → upsert row; `addToSegments` |
| Event emit | `ops-runner/src/services/resend/events.ts` | `events.send(resendEvent, email, payload)` |
| Client / gate | `ops-runner/src/services/resend/client.ts` | `getResendClient`; `RESEND_API_KEY` + `DEBUG_RESEND_SYNC` from ops-runner droplet env |
| Next API caller | `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` | new-vote path: respond 201, then `runInBackground(submitSupporterEvent("campaign.voted", payload))` |
| Fire-and-forget client | `services/opsRunner/submitSupporterEvent.ts` | server-side `POST /resend/supporter-event` to ops-runner; never called from the browser |
| Provisioning/reconcile | `ops-runner/src/scripts/bootstrap-resend.ts` | provisions whole registry + repairs segment drift; run `cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts`; **prod run on `main` ONLY** (single workspace; testnet provisioned manually) |
| Legacy email disable | migration `20260625120000` recreating `call_nomination_signature_notifications()` | drops only the email `net.http_post`; keeps Slack + in-app |

### Universal contact enrichment (Phase 4 Foundation)

Every event — regardless of type — calls `buildSupporterResendContactProperties` before
the contact write. One RPC (`build_supporter_resend_contact_properties(p_email,
p_profile_id)`) returns the full snapshot: identity fields (`display_name`, `user_id`,
`first_name`, `last_name`), six action counts (`total_votes`, `total_boosts`,
`total_shares`, `total_comments`, `total_questions`, `total_topics_suggested`), and
four first/last campaign fields. All 14 properties are written to Resend on every
contact upsert — no partial writes.

`deriveSupporterType(counts)` derives the `supporter_type` from those counts at write
time — a **pure linear ranking** of the single most-significant action taken (monotonic:
counts only grow, so a later lower-ranked action can never downgrade a richer supporter):

1. **`booster`** — any boost
2. **`question_asker`** — any question
3. **`topic_suggester`** — any topic suggested
4. **`commenter`** — any comment
5. **`sharer`** — any share
6. **`voter`** — any vote
7. **`newsletter_subscriber`** — fallback (no campaign action yet)

Note: **"High Intent Supporters"** remains as a **segment** (fed by boost/comment/share/
question/topic events in the event registry), distinct from the `supporter_type` property.

**Single gate: `DEBUG_RESEND_SYNC`.** Sync is gated solely by `DEBUG_RESEND_SYNC` (worker env), checked at both the route (short-circuit, no job) and the worker (`recordSupporterEvent` early-return) — one flag, no per-event bypass.

```mermaid
flowchart TD
  A["vote → POST /signatures"] --> R["res 201 (respond first)"]
  A --> B["runInBackground(submitSupporterEvent('campaign.voted', payload))"]
  B --> OPS["ops-runner POST /resend/supporter-event"]
  OPS --> G{DEBUG_RESEND_SYNC?}
  G -- no --> X[no-op / short-circuit]
  G -- yes --> JOB["enqueue resend-supporter-event job\n(concurrency 1 — serial lane)"]
  JOB --> THR["callResend: ≈4 req/s throttle + 429 retry"]
  THR --> REG[read registry entry]
  REG --> ENS["ensureSegments: campaignVoters, podcast, guest\n(resend_segments cache → create-if-missing)"]
  ENS --> UP["one resend.post('/contacts', {properties, segments})\nupdate + segment-add fallback on exists"]
  UP --> EV[emit campaign.voted]
  REG -. registry also feeds .-> BOOT["bootstrap-resend.ts (post-merge, main→prod ONLY;\ntestnet manual): provision all + reconcile drift/dupes"]
  BOOT <-->|key↔id, source of truth = our DB| TBL[(resend_segments)]
  ENS <--> TBL
```

## Trade-offs

- **API → ops-runner, not a DB trigger/edge function.** The Next API fires and forgets; the
  worker owns the queue, throttle, and retries. The cost is it only covers the
  signature-API path (seeding/bulk inserts aren't synced); the benefit is centralized
  Resend logic with rate-limit control ops-runner can actually enforce.
- **Serial queue (concurrency 1) + throttle.** Eliminates bursty 429s; the trade-off is
  high vote volumes queue up. Acceptable at current load; the queue is the swap point for
  a higher-throughput approach.
- **Name is the only durable handle.** Resend segments carry no metadata, so re-linking
  relies on deterministic, never-hand-edited names.

## Strengths & weaknesses

- **Strength:** adding an event later = one registry entry + (if new) a property/segment
  descriptor; the caller and helper don't change.
- **Strength:** no event/property/segment name sprawl — one registry, imported everywhere.
- **Strength:** drift is recoverable — reconcile rebuilds `resend_segments` and dedupes.
- **Weakness:** per vote still makes several Resend calls (ensure ×3 cold, upsert, emit);
  warm segment cache collapses the ensures, but the serial lane means high vote bursts queue.
- **Weakness (resolved):** `newsletter.subscribed` is now live (see Phasing below). Only `milestone.reached` (a system event, out of scope) remains undeclared/not-live. All user-action events are wired.
- **Weakness:** only the signature **API** path is synced — votes added via admin imports /
  backfills / `x`/`google` source aren't synced (planned per-event phases + backfill).
- **[Phase 4 Foundation done]** `supporter_type` precedence + all `total_*` rollups now
  derived from DB via the enricher RPC and written on every event.
- **[question.asked + topic.suggested done]** `SupporterPayload.guest`/`.podcast` are now optional; the worker filters null dynamic segments; `validate()` accepts guest/podcast-less payloads — so any event with no guest/podcast context (newsletter, milestone) can also route through the same pipeline.

## Phasing (each phase: branch off `develop` → PR to `develop` → merge → pull → next)

- **Phase 1 (done):** registry + helper + `resend_segments` + vote wiring. Legacy vote email
  left untouched.
- **Phase 1.5 (done):** E2E proof on testnet — one-off script created properties + global
  segments; one automation + email template off `campaign.voted`; legacy
  `nomination-signatures-email-sender` edge function disabled.
- **Phase 2 (done — this PR):** whole sync moved into ops-runner. Next API fires-and-forgets
  via `submitSupporterEvent`; ops-runner `POST /resend/supporter-event` enqueues
  `resend-supporter-event` (serial, throttled, 429-retry). `DEBUG_RESEND_SYNC` now lives in
  the worker env. `services/resend/` deleted from Next app. Provisioning script renamed +
  moved to `ops-runner/src/scripts/bootstrap-resend.ts`. Runtime property-ensure dropped.
- **Phase 3 — provisioning GitHub Actions workflow:** grow `bootstrap-resend.ts` to a full
  reconcile-by-name + create-if-missing (automations/templates + segment drift); wire as a
  post-merge-to-`main`-only GitHub Actions step (idempotent, prod-guarded, single workspace).
  E2E validation against prod. + registry-validation test in CI (update `CI.md`).
- **Phase 4 — all user-action events.** Foundation (done): universal contact enricher
  (RPC + `buildSupporterResendContactProperties`), `supporter_type` precedence,
  `total_*` rollups, `voted:<id>` source-id namespace. Sub-phases: **`comment.added` (done)**
  — segments All Commenters + High Intent + `{Guest} × {Podcast} — Commenters` + Guest/Podcast
  Supporters; fires from signature create-with-comment + comment-edit PUT; `sourceId`
  `comment:<sigId>`. **`campaign.boosted` (done)** — segments All Boosters + High Intent +
  `{Guest} × {Podcast} — Boosters` + Guest/Podcast Supporters; fires from Stripe
  `checkout.session.completed` on the first `pending → paid` transition; `sourceId`
  `boosted:<boostId>`; boosts only (pledges out of scope). **`campaign.shared` (done)** —
  segments All Sharers + High Intent + `{Guest} × {Podcast} — Sharers` + Guest/Podcast
  Supporters; fires from the `nomination-shares` POST route (the `useShare` chokepoint) on a
  new share row when sharer's email is resolvable (auth → `profiles.email`; anon →
  `sharer_email`; anon_id-only skipped); `sourceId` `shared:<shareId>`. **`question.asked`
  (done)** — scope-aware segments (`campaignQuestionAskers`: guest+podcast / podcast-only /
  guest-only / globals-only) + `All Question Askers` + `High Intent`; fires from the topics
  route by `topics.type === "question"`; `sourceId` `question:<topicId>`.
  **`topic.suggested` (done)** — same scope-aware pattern (`campaignTopicSuggesters`) +
  `All Topic Suggesters` + `High Intent`; fires from topics route by `topics.type ===
  "statement"`; `sourceId` `topic:<topicId>`. `SupporterPayload.guest`/`.podcast` are now
  optional; worker filters null dynamic segments; route `validate()` accepts
  guest/podcast-less payloads. **`newsletter.subscribed` (done)** — global-only event;
  joins only the **Newsletter Subscribers** global segment (no campaign context); an
  **added, gated** `runInBackground(submitSupporterEvent(...))` trigger in
  `pages/api/v2/newsletter/subscribe.ts` fires on a genuinely-new subscribe only (the
  existing direct-audience call is untouched); `sourceId` `newsletter:<email>`. **All
  user-action events are now wired.** Only `milestone.reached` (a system event, out of scope)
  remains undeclared.
- **Final phase:** one-off prod backfill (contacts only, no events); rename
  `WORKER_API_KEY` → `OPS_RUNNER_API_KEY` across the droplet + secrets.

## Feedback & improvements

Cross-referenced with [tech-debt.md](../../tech-debt.md):

- **[DONE Phase 2] Move the sync into ops-runner:** APIs fire-and-forget a payload; the
  worker owns queuing, throttle, and 429-retry. `services/resend/` removed from Next app.
- **Drift at scale:** the reconcile is the safety net for lost rows / deleted segments /
  duplicates; revisit if segment counts make the full `segments.list` snapshot costly.
- **Topics:** adopt Resend Topics for per-type unsubscribe/consent (currently
  `unsubscribed: false` only).
