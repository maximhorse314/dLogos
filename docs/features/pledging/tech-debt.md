# Tech debt: pledging

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S2][gap] Develop's admin-only pledging controls are offline until /admin is ported (2026-10-15)

What: develop's `/admin` Pledges screens (the "Pledging on for every show by default" toggle in Settings, the
Switches pane, the Beneficiaries pane's picked targets, the organization image editor's fifteen cause backdrops)
came over into `legacy/to-port/` with `/admin`, which v2 does not serve. Until it is ported,
`app_configs.pledge_enabled_by_default` is set by SQL on a preview branch and the backdrops cannot be picked. The
hub covers causes and a nomination's override. Fix: the /admin port (docs/tech-debt.md).

## [S3][gap] Per-nomination pledging switch: what still reads the show's switch alone (2026-10-08)

- The retired Pages screens (`legacy/pages-router/**`) and legacy `components/nomination/*` /
  `components/podcast/v2/*` controls read `page_config.pledge_enabled` directly; the server gate refuses what
  they start, so they may only draw a button the server refuses. Retire with them.
- `listBeneficiaryAssignments` reports `pledge_enabled` as the show's switch (as labelled); the hub's Causes
  section combines it with the overview's override, the `/admin` Beneficiaries pane does not.
- The `/admin` Switches list is capped at 500 rows per list and says so; no paging.

## [S3][cleanup] Causes have two admin clients over one service (2026-10-08)

The hub's Causes section (Server Actions) and `/admin` → Pledges → Beneficiaries (`useAdminBeneficiaries` over
the to-port route) both write through `services/pledges/beneficiaryAdmin.ts` and share the slot model and list.
Left: the pane's "Current assignments" still draws its own row badges; its podcast filter is a raw UUID input;
`causeChosenBy` restates `deriveChosenBy` (lib/pledging/beneficiary.ts) because that module must not enter a
client bundle; the Pages-era inline `components/nomination/NominationBeneficiaryAdminControl.tsx` still exists.

## [S1][bug] Pledging: live defects found in the production-implementation discovery pass (2026-08-10)

Full inventory with evidence lives in the spec
(`docs/archive/superpowers/specs/2026-08-10-pledging-production-design.md`, §4) and
`docs/features/pledging/architecture.md`; the plan's P0–P3 phases fix these. Recorded here
so the debt is visible outside that doc pair. All verified against
origin/develop 2026-08-10/11 (pledging is dark in prod — both gates off, zero
pledges recorded — so none of these is currently user-facing):

- **Charge paths ungated.** `chargeLaterPledge` and the admin charge-later route
  invoke Stripe with no environment gate at all; the only creation-side gate is
  per-podcast `page_config.pledge_enabled`. "Charging is off" is an operational
  assumption, not an enforced property.
- **Attempt-counter idempotency key can double-charge.**
  `conditional_charge_${id}_${attempt}` increments the attempt BEFORE the Stripe
  call (then `lib/pledging/service.ts`; the Drizzle engine reserves the key first,
  `services/pledges/attempts.ts`: confirm and close this item), so a timeout after remote success
  mints a fresh key on retry. The initial route creates intents with no
  idempotency key at all, before the DB draft exists.
- **Draft overwrite keeps stale consent.** `createOrUpdatePendingPledgeDraft`
  rewrites consent text/hash/amounts without clearing `consent_confirmed_at`
  (service.ts:240-290), so an affirmed-then-redrafted pledge passes a
  non-null-confirmed_at check against different terms. And nothing reads
  `consent_confirmed_at` before charging anywhere.
- **Partial refunds invisible, then misattributed.** The webhook's
  `charge.refunded` handler returns early unless `charge.refunded` is true
  (full refund only), then records the CUMULATIVE `amount_refunded` as one row
  keyed to the FIRST refund's id (webhook.ts:322-355). Needs
  `refund.created/updated/failed`, one ledger row per refund id.
- **Compliance records are CASCADE-deletable.** `podcast_pledges.podcast_id`
  is ON DELETE CASCADE, and transactions + events CASCADE from the pledge —
  deleting a podcast erases the money ledger and audit trail transitively.
  `nominee_profile_id` is ON DELETE SET NULL, erasing the target of an active
  pledge.
- **`podcast_pledge_events` is append-only by convention only** —
  `20260407000003` grants UPDATE and DELETE to service_role. The consent-archive
  design depends on this table being immutable.
- **`is_501c3_verified` is never enforced** on any pledge path — the resolver
  filters `is_active` only (service.ts:85/:100); the flag is only set by the
  every.org import.
- ~~**`legacy/pages-router/pages/terms.tsx` and `legacy/pages-router/pages/privacy.tsx` contain zero pledge language**
  (no payment, charity, fee, or saved-card terms), while Stripe requires the
  terms to state the anticipated timing and frequency of payments.~~
  **RESOLVED (P2):** `/terms` §6 and `/privacy` §5, composing their operative
  sentences from `lib/pledging/copy.ts`. Timing is stated as a single charge if
  and when the episode is confirmed, inside the stated window.
- **Expiry is duplicated in TS**: `PLEDGE_EXPIRY_WINDOW_DAYS = 90`
  (lib/pledging/shared.ts:3) + a derived "within N months" copy string, parallel
  to the DB default — a renewal that extends a row must render from the ROW,
  never the constant.
- ~~**Three pledging docs contradict the agent/earmark model** and each other:
  docs/product/pledging_explained.md, docs/Pledging.md, docs/Pledging-post-test.md.~~
  **RESOLVED (P2):** `pledging_explained.md` rewritten to the agent/earmark
  model with its unbuilt features enumerated rather than described as working;
  the other two deleted and the README index row repointed.
- **A pledge's beneficiary assignment is reachable only through jsonb.** The
  assignment id (`nomination_beneficiaries.id`) that the consent text names is
  stored ONLY inside `podcast_pledges.consent_render_snapshot ->>
  'beneficiary_assignment_id'`, because P2's shared contract added no column for
  it. Consequences: nothing can FK or index pledges to the assignment they were
  written against, so the DB cannot stop a pledge pointing at an assignment that
  no longer exists; the redraft comparison reads it out of jsonb; and P7's
  remittance work has to dig through jsonb to group pledges by the assignment
  that authorized them, which is neither indexable nor type-checked. Fix is a
  real `beneficiary_assignment_id uuid references nomination_beneficiaries(id)`
  column on `podcast_pledges`, backfilled from the snapshot, with the resolver
  writing both until the jsonb read is retired.

## [S2][bug] The user-pledges read answers 500 to a shallow session (2026-10-07)

- `GET /api/v2/pledges` answers 500 "Auth error: verified account required" to an email-only
  (shallow) session: `getAuthenticatedProfileId` throws and the route maps every error to 500. The
  signed-in home dashboard and `OwnerPledges` read it for any session through `loadMyPledges`
  (PR 19), which answers `authentication_required` without the 500, and ignore the failure. Answer 401/403 with a user-facing message, or skip the read for
  shallow sessions.

## [S2][seo] The old personal pledge card family is now deck-less (2026-10-07)

The rally deck's pledge slide is the three new templates (`nomination-pledge-{cause,figure,pair}`,
`lib/share-templates/pledge/draw-pledge-card.ts`). `nomination-pledge-backer` (the dark
`draw-backer.ts` card with a vertical pair) still exists in the register, the catalog and the hub
gallery, and `draw-backer.ts` still draws the BOOST slide. Retire the pledge half once the boost
card gets its own treatment, or fold it into the new set; until then two pledge looks coexist in
the admin gallery. Also owed: the deck's three pledge templates share one `pledge-{code}` object
in storage, so a recipient of a link sees whichever card was on screen when the fan shared; a
per-template param would need the og:image chain's regex (`backerShareParam.ts`) widened.

## [S2][perf] App Router cutover leftovers (2026-09-29)

From `perf/app-router-cutover` (App Router default, Pages parked under `/pages/`):

- **Parked Pages routes still build and prerender.** `legacy/pages-router/pages/**` keeps its
  `getStaticProps` (landing, profiles, nominate, spin), so builds still pay for pages nobody
  visits. Drop the parked tree (and the Pages-only components) after production QA.
- **Two copies of the money/UI code.** The nominate flow's pledge / boost steps and hooks, the
  share dialogs, the page dialogs and the claim dialog now exist in `app/` and in the parked
  Pages tree; a fix must land in both until the parked tree is dropped.
  `app/_shared/styles/explore.module.css` duplicates `components/explore-delphi/explore.module.css`
  (the palette test guards only the Pages copy).
- **Pages components import CSS from `app/`.** The CSS modules the App uses were moved into
  `app/` and the parked Pages components import them from there (reverse coupling, harmless
  while Pages is parked).
- **Stale App Router wording in code comments** under `app/` (paths in comments were rewritten;
  prose such as "every App Router route" was not).
- **Account actions are not captured in PostHog** on either router: mark-read, mark-all-read,
  revoke, renew / reaffirm / reactivate, retry charge, update card, settings saves. Add
  `ANALYTICS_EVENTS` keys and capture at the chokepoints.
- **Settings writes `profiles` straight from the browser (RLS)** — no service or route
  chokepoint. The account pages render private data client-side because the identity cookie
  is not a trusted session; a Supabase SSR session cookie would let them render server-side.
- **Blog index read exists twice** (Pages GSSP inline + `loadBlogIndex`); collapse when the
  parked route goes.
- **About page:** some Tailwind arbitrary classes (`text-[clamp(...)]`, `md:pt-[120px]`,
  `hidden lg:flex` on the dot nav) produce no CSS on either route; its illustrations double the
  document (HTML + RSC payload).
- **Polls:** `legacy/pages-router/components/polls/PollDetail.tsx` uses six undefined classes (permalink hero
  unstyled on Pages); the index ships every poll twice (HTML + island props).
- **Share rally sheet:** Text / Instagram / WhatsApp / Facebook open their intents directly
  and fire no `share_v1:*` event (parity with the original); route them through `useShare`.
- **podcastshaper.com** still rewrites its root to the parked legacy wizard
  (`/pages/podcasts/nominate`); its end step links into dlogos.xyz paths the wizard no longer
  owns. Decide its future (point it at `/nominate`, or retire the domain).
- **Vercel `<Analytics />`** records a pageview, and `<SpeedInsights />` its web vitals, for the `/og`
  screenshot bot.

## [S2][bug] App Router server code calls services, not our own API (2026-09-24)

Every App Router loader and Server Action now calls the service its `/api/v2/*` route runs
(`services/<feature>`, `ServiceResult`; page-rpc-redesign.md §8), fixing the shared
`<server ip>:<path>` rate-limit bucket, the `/nominate` slug-vs-username speaker drop, the
flow's production-proxied supporter faces, and demo mode's dashboard (favorites fixtures,
`or()` in-lists, empty handlers for the two pledge read RPCs). Left over:

- **Routes not yet on services** still inline their logic (topics GET, comments, engagement,
  pledges, signatures GET, …). An App Router page may call such a route over HTTP
  (accepted, 2026-09-24); extract it into a service when it is a hot path (the shared
  `<ip>:<path>` rate-limit bucket).
- **`GlobalActivity` stays two types on purpose:** the hook's is a superset (client-injected boost
  rows, a `comment` type); the service's is the route's payload. `WatchlistItem` and
  `HottestNomination` are one definition now (the hooks re-export the services').
- **Catalysts:** the list is `services/catalysts`, used by the nomination page, the
  nominate flow and the catalysts route's GET (`withProfile`, every row; 2026-10-15). The GET still
  runs a background Apify image scrape on every read, through an RLS client that probably can't
  write.
- **Fixed on the App Router side, still wrong on the Pages side** (Pages is not edited): the show's
  nomination total (legacy `podcast_nominations` count, always 0, plus a fabricated 0 votes),
  the show rail's "trending" tab (no window, so it ranked all-time), and an X-less speaker's pair
  count (first 100 rows matched by slug). App Router uses the Drizzle show gate and counts, a
  30-day window, and `getNominationCounts` (by profile id).
- **`hottestNominations` still aggregates the whole signatures table per call** (2,688 rows,
  ~270 kB on staging, growing with every vote); the dashboard's copy is cached 5 min. Only a DB
  aggregate (v2, page-rpc-redesign.md §7) removes it. The "10 s" seen locally was that payload
  over a slow laptop-to-staging link (~30 kB/s), not query time.

## [S2][bug] LazyMount withheld ten sections from the SSR HTML (2026-09-17)

Reported as "with JS disabled I don't see all the sections", and it was exactly that.
`components/nomination/LazyMount.tsx` rendered `{show ? children : null}` with `show`
initialised `false` and flipped only inside a `useEffect`, so every section in
`LAZY_MOUNT_SECTIONS` — voices, pledges, catalysts, updates, supporters,
featured_videos, deep_dive, related, share, sponsor — shipped as
`<div style="min-height:320px"></div>`. Ten of the page's seventeen sections existed
only after hydration.

Fixed by making the deferral CSS (`content-visibility: auto` +
`contain-intrinsic-size: auto <h>`): the browser still skips style/layout/paint for
off-screen subtrees, but the content is in the document and needs no JavaScript.
Guarded by `components/nomination/__tests__/lazyMountSsr.test.tsx`.

**What this trades, and what is still owed.** `content-visibility` does not defer React
hydration — everything in the HTML is hydrated, so the TBT that the old mount gate was
buying back is partly returned. That cost has to come out of *how much of the page is
interactive*, not out of hiding content: fewer client components, more dynamic-imported
modals, and eventually server components. Worth measuring the TBT delta on a real
Lighthouse run before deciding how hard to push on it.

**Also worth re-checking:** this bug silently discarded the SSR first-page data for all
ten sections, so the four bundle RPCs were doing work nothing consumed below the fold.
Anything measured about that payload before this fix understates its value.

## [S2][bug] the Pledges section server-rendered as an empty div (2026-09-17)

`<section id="pledges">` shipped 174 bytes of nothing: one `content-visibility` wrapper
with no children. On the one page that asks people for money, a crawler was told nothing
about the total, the backers or the recipient, and a reader watched the whole section
appear after hydration.

**Four gates, all failing silently.** Each one renders fine and only costs you the server
pass, which is why none of them showed up in a browser:

1. `usePledgingUiEnabled` read `window.location.hostname` in an effect and returned false
   until it had one, so `NominationPledgesSection` hit its `if (!pledgeEnabled) return null`.
   That guard was right when it was written — the hook's docstring says "these pages are
   prerendered and CDN-cached" — but this page has sent `private, no-store` since the bundle
   rewrite, so the server can safely answer for itself.
2. The pledge **stats** were never seeded, though `get_nomination_page_core` has computed
   them all along for the bot-only SEO sentence.
3. The **board** was never seeded, so the fan stack would have rendered empty.
4. The **beneficiary** was never seeded, so `defaultSubtitleFor` returned null and the cause
   window did not render — nothing on the page named who the money was for.

Fixed by seeding all four: `_app` mounts a `PledgingUiHostProvider` fed from
`pageProps.ssrHostname` (opt-in; every page that returns nothing keeps the old behaviour),
and gSSP seeds `nominationPledgeKeys.stats` / `.leaderboard` and passes `initialBeneficiary`.

**The constraint this creates.** Edge caching on this route is now blocked on more than a
freshness decision: one deployment answers to several hostnames and they resolve pledging
differently, so a cross-host cache entry would show or hide every pledging surface wrongly.
See `docs/archive/2026-10-app-router-docs/nomination-page-ssr.md` → Freshness & caching.
`legacy/pages-router/__tests__/podcasts/nominationPledgesSsr.test.ts` fails if `s-maxage` appears while
the seed is in place.

**Resolved along the way:** `nominationPledgeKeys` moved from
`components/nomination/useNominationPledgeData.ts` to `lib/queryKeys.ts` (it was logged as a
scheduling compromise; SSR seeding forced the issue), and two response mappings that had
already drifted once became shared — `toPledgeLeaderboard` and `toPublicBeneficiary`.

**Still owed on this page's SSR:**

- **The hero carousel renders one slide of four.** A bot sees a single share image where
  there are four templates. Same class of defect, different component.
- **`usePledgingUiEnabled` is seeded on this page only.** Every other route still returns
  false through SSR, so `TopNavbar`, `legacy/pages-router/pages/pledges.tsx`, the profile views and the explore
  surfaces keep their post-hydration flash. Extending it is a one-line `ssrHostname` in each
  page's gSSP — but only for routes that are not cached across hostnames, and most of the
  others are.
- **`resolveBeneficiary` can cost up to three sequential queries** (nominee assignment →
  podcast default → global default) inside the parallel wave. One for a nomination with an
  assignment, which is the case whenever pledging is actually on.

## [S2][perf] correction: `beneficiary` was chained, not parallel, in the single wave (2026-09-17)

Caught in review of the single-wave merge above: `beneficiaryPromise` was built as
`pledgingPromise.then((...) => resolveBeneficiary(...))`, reusing the
`podcast_id`/`nominee_profile_id` `get_nomination_page_pledging` had already resolved
rather than resolving its own. That saved a small amount of code, but it meant
`beneficiary`'s network round trip could not begin until `pledging`'s had fully
completed — even though `pledging`'s own DB-side work is ~free (two indexed single-row
lookups). At this page's cross-region latency the round trip itself is the expensive
part, and it was being paid twice, in series, for a value a second independent query
could resolve just as cheaply.

Fixed with `resolveBeneficiaryBySlug` (`lib/pledging/beneficiary.ts`): resolves
`podcast_id` + `pledge_enabled` (one query — both live on `podcasts`) and the nominee id
(a second, parallel query) via `Promise.all`, self-gates on `pledge_enabled` the same way
`pledging` does, then delegates to the existing `resolveBeneficiary` — completely
unmodified. `beneficiaryPromise` and `pledgingPromise` now both start at the same instant.
Same general lesson as the `pledging` RPC's own design: **when something looks like a
convenient shortcut for reusing a sibling's already-resolved data, check whether it also
reintroduces a round-trip dependency the parallel design was built to avoid** — a few
bytes of duplicated resolution logic is cheap; an extra network hop at this page's latency
is not.

## [S2][bug] payload trimming (A3) and the shared resolver (A4): investigated, low payoff (2026-09-17)

Both were planned follow-ups to the SSR latency work above. Investigated properly before
writing more SQL, and both turned out to have less to offer than assumed — worth recording
so the next pass doesn't re-derive the same dead end.

**A3, payload trimming.** The plan's premise was that `core`/`sections` ship `select *`-
equivalent `to_jsonb(row)` wildcards that could become explicit field lists, shrinking the
34KB/19KB payloads. Checked both functions directly: `core` already uses explicit
`jsonb_build_object(...)` field lists everywhere except one 4-field `pledge_stats` row (too
small to matter) — the premise was wrong for `core`. `sections` has exactly two real
wildcards, `to_jsonb(em)`/`to_jsonb(el)` on `podcast_embedded_media` (media + links, 16
columns each). Traced every column against `NominationEmbeddedMediaSection.tsx` before
trimming anything: **`creator_id` looked like unused admin bookkeeping and is not** — a
code comment there says it explicitly ("so MediaMetaBlock can read creator_id/created_at
and resolve submitter info — wrapping drops those fields and forces 'Anonymous User'"), so
cutting it would have shipped a real regression (every submission loses its "submitted by"
line). Only `approver_id`/`approved_at` are genuinely unused, and they're two small optional
fields — not worth a migration for the bytes saved. Separately, the earlier per-field
isolation test (tech-debt, 2026-09-17 latency entry) already showed reducing `media` alone
to `limit=1` cost *nothing* measurable (−22ms, noise) — media was never a meaningful
contributor to the payload tax in the first place. `get_topics_with_stats` (topics/
questions) is the other `to_jsonb()` site, but it's an existing `RETURNS TABLE` function
shared with other callers (the topics API route) — narrowing its columns is a cross-cutting
change to a shared function, not a page-local trim, and out of scope here.

**Conclusion: no safe, meaningfully-sized trim target survived the trace.** The measured
+250–300ms tax on `sections`'s real-data response tracks the RESPONSE'S TOTAL size
crossing some threshold, not any single field's bytes (the earlier per-field "REAL minus
X" isolation tests were inconsistent field-to-field in a way that looks like aggregate
size, not a dominant contributor) — pinning that threshold precisely needs `EXPLAIN
(ANALYZE, BUFFERS)` and payload-size sweeps against a real Postgres instance, which this
environment cannot do. Not pursuing further without that.

**A4, the shared `STABLE` slug→id resolver.** Already measured cheap: a `podcasts`/
`profiles` slug lookup costs ~0ms even against 2.83M `podcasts` rows (tech-debt, 2026-09-16
latency entry). Six bundles (`core`, `sections`, `discovery`, `viewer`, `activity`,
`pledging`) now each independently re-resolve it, and a shared resolver would collapse that
to one file — genuine DRY, zero measured latency win. Given the choice between (a) another
untestable SQL migration for a change with no confirmed performance benefit, and (b)
leaving six already-working, independently-verified functions alone, (b) wins. Revisit only
if a future profiling pass on real Postgres shows the duplicated preamble costing something
real, or if a seventh bundle joining the wave makes the duplication itself the maintenance
problem rather than the latency.

## [S2][bug] `PledgeAllowedActions` is optional on `PledgeContract`, so the client must fail closed (2026-08-12)

P5-R8 made `components/pledges/pledgeActions.ts` the one client-side reader of the server's eight
action flags. It returns an all-false set when `allowed_actions` is absent, which is correct
(offering nothing on a contract the server did not describe cannot be wrong about money) but guards a
shape the real routes never produce: `mapPledgeRowToContract` attaches the flags unconditionally.

The field is optional only because fixtures and older callers build partial contracts. Making it
required would turn every such site into a compile error, which is the honest signal, but it touches
fixtures across suites that are not one track's to change.

**Fix:** make `allowed_actions` non-optional on `PledgeContract` and let tsc name the fixtures. Then
`NO_PLEDGE_ACTIONS` becomes unreachable rather than defensive.

## [S2][bug] pledging communications: two things P3 ships knowingly incomplete (2026-08-12)

### 1. `accepted` is not delivery, and nothing observes delivery

`podcast_pledge_communications.status` reaches `accepted` when **Resend accepted the
API call**. That is the strongest true claim available, because this repo has **no
Resend webhook sink at all** — nothing observes `delivered`, `bounced` or
`complained`, and there is no suppression list. So a receipt can read "Sent to your
email" while the address is dead, and neither the fan nor an operator can tell.

The word "delivered" is therefore banned on every pledging surface, enforced by a test
in `legacy/pages-router/components/pledges/__tests__/PledgesDashboard.communications.test.tsx`. Do not
relax that wording without building the thing that would make it true.

**What closing this looks like:** a webhook endpoint for Resend's delivery events, keyed
on `provider_message_id` (already stored on every row for exactly this), writing a
delivery state and a bounce reason; plus a suppression list so a known-bad address
produces a `suppressed` row at enqueue rather than six pointless send attempts. Until
then the honest terminal states are `accepted`, `failed` and `suppressed`.

**Related open question for Ankit** (spec §Open questions, item 5): when a receipt
permanently fails after `maxAttempts`, D10 is satisfied because the row stays readable,
but a fan with a dead address never learns. Whether terminal failure raises anything
beyond the admin list is undecided.

### 2. `total_pledges` is provisioned but never set

`constants/resend/properties.ts` declares `PROP.TOTAL_PLEDGES` and
`bootstrap-resend` provisions it, so the property exists on every Resend contact —
**and nothing ever writes it.** `ops-runner/src/services/resend/enrich.ts:26-31,46-51`
reads six `total_*` columns and maps six `PROP.TOTAL_*` keys, with no branch for
pledges, which is outside every P3 track's ownership, so it was declared and not wired
on purpose rather than missed.

**The consequence, and it is a quiet one:** a segment defined on `total_pledges > 0`
matches nobody, and it does so without erroring — the property is real, the value is
just always its `0` fallback. Anyone building a pledger audience in the Resend
dashboard before this is wired gets an empty list and no explanation.

Wire the enricher when `CAMPAIGN_PLEDGED` starts firing (P4). The registry entry, the
`ALL_PLEDGERS` global segment and the `campaignPledgers` dynamic segment are all in
place and correct; only the counter increment is missing.

## [S3][bug] A redelivered charge outcome writes another in-app notification (2026-10-16)

`recordChargeOutcomeCommunications` (`services/pledges/webhook/shared.ts`) runs on every delivery of
a conditional charge's success or decline; the outbox row and the ledger dedupe, the in-app
`notifications` row does not, so a Stripe redelivery shows the backer the same outcome twice. A
redelivered success on a pledge revoked mid-charge also writes its anomaly event again (its key,
`conflict_stripe_event_id`, is off the dedupe index by design). The old handler behaved the same.
Fix: notify only on the first transition (the write that moved the row), and dedupe the anomaly on
`(pledge, event type, conflict_stripe_event_id)` in code.

## [S3][cleanup] The pledge SQL functions the app no longer calls are still in the database (2026-10-16)

`claim_pledge_for_charge`, `revoke_pledge`, `stage_pledges_for_confirmed_episode`, the public reads
(`get_nomination_pledge_leaderboard`, `get_nomination_page_pledging`, `get_public_podcast_pledge_stats`,
`get_podcast_pledge_stats`, `get_nomination_pledge_totals`, `get_public_nomination_pledge_totals_by_cause`,
`get_public_pledge_activity`, `get_nomination_pledged_profile_ids`, `get_nomination_page_beneficiary`,
`nomination_beneficiary_freeze_counts_by_org`), the boost reads (`get_nomination_boost_summary`,
`get_nomination_page_boosting`, `get_nomination_boosted_profile_ids`) and `refresh_verified_organization_totals`
stay by the engineer's rule (no migration). Fix: one migration dropping them (preview branch first), keeping
what pg_cron, the expiry sweeper and the drainer call (`cancel_pending_pledge_reminders`,
`claim_pledge_communications`, `drain_pledge_communications`, `expire_overdue_podcast_pledges`, the
predicates and `default_podcast_pledge_expires_at`).

## [S3][bug] drizzle-kit writes the composite consent keys in the wrong column order (2026-10-16)

`db/schema.ts` (and the demo schema SQL generated from it) declare
`podcast_pledges_current_consent_pledge_fkey` as `(id, current_consent_id) → (id, pledge_id)` and
`podcast_pledge_communications_consent_pledge_fkey` as `(pledge_id, consent_id) → (id, pledge_id)`; the
migrations say `(current_consent_id, id)` and `(consent_id, pledge_id)`. Only PGlite sees it (a consent
pointer cannot be seeded there); the pledge parity tests restore the right order
(`services/__tests__/pglite/_pledgeDb.ts`). Fix: a patch in `scripts/db-schema-fix.mjs`.
## [S3][cleanup] Two copies of the pledge flow's money hooks while the Pages flows live (2026-10-13)

The nominate flow's pledge and boost steps and the per-pledge Stripe screens run on Server Actions
(`_lib/moneyActions.ts`, `useBackingVote`, `usePledgeCommit`; `pledges/_lib/pledgeScreen.ts`);
`hooks/usePodcastPledge.ts` and `hooks/usePledges.ts` (deprecated since 2026-10-14), the parked
`prototypes/nominate/components/use*` and `PhaseOnePledgeFlow` still call the routes over HTTP, and
those routes (prepare, consent, pledge-status, the backer's list, detail, revoke and the directory)
wait in `legacy/to-port/api/`. Fix: delete the hooks with their parked pages and admin; port a route
only if a ported caller cannot use the Server Actions.

## [S3][cleanup] Pledges section ledger: leftovers (2026-10-07)

- The legacy Pages `components/nomination/NominationPledgesSection.tsx` still renders the milestone
  design (goal rail, "Next milestone at", ticks). It is now the only reader of `nextGoalLine`,
  `goalRemaining`, `goalRailLabel` and `beneficiaryForLead` in `lib/nomination/nominationPledgeCopy.ts`.
  Delete those members with that component.
- A cause row cannot start a pledge to that cause: the pledge step has no cause pre-select. Add a
  "Pledge to this cause" link once PR B's pledge step accepts a pre-picked cause.
- "Latest pledges" reads the leaderboard: one row per public backer, at their first pledge time, with
  their total. A backer who tops up never surfaces as the newest pledge, and their row keeps the old
  time. A public per-pledge feed (privacy rules as `pledge_on_leaderboard`) would fix it.
- The nominate flow's Pledge buttons (`nominate.module.css` `.btnPledge`) set their own `box-shadow`, so
  they keep the gold gradient but lose `.pledge-gold`'s lit edge and rim, and `.btn`'s transition list
  drops `filter`, so the hover tint snaps. Decide whether the rim is part of the material (move it to
  `border-color`) or yields to a surface's shadow, and say so in `lib/nomination/backingButtonFill.ts`.
- A cause's "Pledged by N backers" line has no bold count (the spec shows it bold); split the count into
  a span if wanted.
- The section's Pledge button runs `pledge-gold-sheen` forever with `mix-blend-mode: soft-light`.
  Profile the idle frame on a mid-tier phone with PR #2036's CDP method; if it costs paint, drop the
  blend mode, not the sheen.

## [S3][gap] Boost parity with pledging (t123): what shipped knowingly incomplete (2026-08-18)

The boost takeover (`FlowEntry {kind:"boost"}`, embedded Stripe Checkout, vote-at-Continue on
shallow identity, sky celebration, boost share card in rally) replaces the slider card + hosted
redirect + `?boost=success` return path. Four things it leaves for later:

### 1. The paid poll can time out with money taken

`useBoostCommit.onComplete` polls `GET /boost-status` for ~18s waiting for the webhook to write
`paid`. Stripe has said the payment succeeded by then, so a late webhook leaves the fan on the
"Payment received. Your boost is being recorded." notice with rally offered — honest, no second
payment invited — but the celebration and the boost share card do not fire for that fan. Same
shape as pledge's `confirming` state. A push (webhook → realtime) would close it; a longer poll
would only move the edge.

### 2. `nomination_boosts.metadata.booster_name` is set from the takeover's public-name toggle,
but the row has no `is_public` column

The pledge row records `is_public`; the boost row records only the display name (null when the
fan chose to be anonymous). So "anonymous" is inferred from a missing name by every boost reader.
Adding the column and threading it through `boost-checkout` is a migration (n13 gate) and was
deferred; the vote's own listing carries the fan's choice today.

### 3. The boost mirror still has no TTL

`writeLocalBoostCents` (t123) is now the one writer and covers both key shapes, closing the
writer drift the pledging doc describes; the entry still stamps `t` that nothing reads. Give it
`localPledge`'s expiry rule when the readers are next touched.

### 4. `docs/product/pledging_explained`-style guest-page copy still describes the old boost mechanics

`components/nomination/nominationPledgeCopy.ts::boostTooltip` and `NominationBoostCard`'s info
dialog still describe boost as "funds spreading the word" — true — but nothing on the page says the
boost now also casts the vote for a first-time visitor. The takeover's own step says it at the
toggle (`publicToggleVoteNote`); a one-line mention in the tooltip is owed once the copy round
happens.

### Also deleted, deliberately

The guest page's `?boost=success|cancelled` return handler, its confetti + localStorage + auto-share
effect, and `handleBoostClick` (the scroll-to-`[data-boost-card]` hack) — the redirect that produced
them no longer exists. `NOMINATION_RAIL_COPY.boostNeedsVote` and `NominationBackingRow`'s
`boostNeedsVote` prop went with the vote gate. `ChangeOrgChipInStep` / `ChipInEmbeddedCheckout` /
`NominationThankYouOverlay variant="boost"` (the dead engage chip-in) are still in the tree, still
unreachable, and go with `components/engage` when the flag graduates.

### 5. Found while verifying, NOT introduced here: the guest nomination page hydrates with ~100 React 418/425 errors on a production build

Measured 2026-08-18 on `next build` + `next start` of BOTH this branch (103) and clean
`origin/develop` (105) at `/podcasts/dwarkesh-podcast-9e1ec162/guests/demis-hassabis-c089dd`;
`/podcasts/<slug>` and `/explore` are clean on the same server. The SSR HTML carries nine
relative-time strings ("3d ago" etc.), which is the g116 shape (a clock read during render on
an SSR'd page); the boost regions diff clean SSR-vs-DOM. Not chased in this round — it is
develop's — but it is exactly the class that turns a page into React's error boundary when
a second mismatch lands, so it wants a systematic pass (TimeAgoDisplay's mount-gated pattern
across the page's activity/voter surfaces).

## [S3][gap] `PledgeResult.expires_at` cannot express an unassigned window (2026-08-12)

P5-R7 made `PledgeContract.expires_at` nullable, because the mapper used to synthesize
`now + 90 days` for a null column and every surface then rendered that guess believing it came from
the row. `PledgeResult` (`legacy/pages-router/components/podcast/v3/universal-share/types.ts`) still types its
`expires_at` as `string`, and that file belongs to another track this phase, so `toPledgeResult`
coerces the null to `""`.

`""` is safe rather than merely tolerable: it is falsy, so `formatPledgeExpiry` returns null and
`PledgeConfirmedSummary` states that no closing date is recorded instead of printing "Invalid Date".
Pinned by a test. But it is a sentinel doing a type's job.

**Fix:** widen `PledgeResult.expires_at` to `string | null` and drop the coercion. One line plus its
readers. Track B is retiring `StepPledge` from that directory, so the natural moment is that change
or the one after it.

## [S3][cleanup] `createOrganizationSuggestion` has no caller (2026-08-12)

The fan-facing `POST /api/v2/pledges/organizations/suggest` was retired to `legacy/` on 2026-10-13
(no caller since D4 removed fan organization selection). Its writer, `createOrganizationSuggestion`
in `services/pledges/organizations.ts`, and the `organization_suggestions` table remain; the admin review route
still reads the table. Delete the writer, or reuse it when P5's suggest-a-beneficiary ships.

---

## [S3][gap] Pledging P5 (2026-08-12)

### 1. `readLocalBoostCents` cannot see its own writers

`lib/nomination/localBoost.ts` exports one reader, `readLocalBoostCents(podcastId,
xHandle)`, which builds **two handle-form keys** and takes the max. But
`components/engage/ChangeOrgChipInStep.tsx:103` writes an **id-keyed** entry
(`dlogos.boost.${podcast.id}.${nomineeProfileId}`), which that reader cannot construct.

**So a real paid boost made through the engage chip-in reads $0**, and the boosted card
never appears — the exact "the mirror is present but under a key the reader does not
build" failure the reader's own docblock (`localBoost.ts:14-21`) claims to have fixed,
reintroduced by the id key. The blind sites are
`legacy/pages-router/components/podcast/v3/universal-share/StepRally.tsx:157` and the guest page at
`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx:2848`. Only
`NominationBoostCard.tsx:95-121` reads all three key forms, which is why the card looks
right while the share copy does not.

There is also **no TTL**: one writer stamps `t: Date.now()`
(`legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx:3626`) and nothing reads it, so a mirror
outlives what it describes until the browser is cleared.

**Deliberately not fixed in P5.** `lib/pledging/localPledge.ts` is the corrected shape —
one key form built from the profile id, one reader, and a real expiry — and it was written
as a new module rather than by generalising the boost one precisely so that changing which
boosts a live share surface can see stays its own change with its own verification.
Closing this means giving `localBoost` the same single reader (id form first, the two
handle forms as legacy fallbacks, as `NominationBoostCard` already does) and an expiry.

### 2. Pledge leaderboard types live outside `interfaces/pledge.ts`

`interfaces/nominationPledgeLeaderboard.ts` holds `NominationPledgeLeaderboard` and its
entry type. They belong in `interfaces/pledge.ts` with the rest of the pledging contract;
they are separate for a scheduling reason only — P5 ran three tracks in parallel and
`interfaces/pledge.ts` belonged to the one reshaping `PledgeAllowedActions`, so an
additive type with no relationship to that change was kept where it could not collide.
Fold it in.

Same shape, same reason: the section and the rail card carry their own TanStack query-key
factory (`components/nomination/nominationPledgeKeys.ts`) instead of a `pledgeKeys`
namespace in `lib/queryKeys.ts`, which was another track's file. The two factories should
become one.

### 3. `get_public_podcast_pledge_stats` still has an `ELSE TRUE` arm

The route in front of it now refuses a request that identifies no nominee (S9), so the
show-wide fall-through is unreachable through HTTP. The RPC itself still has it, kept for
shape-consistency with its P1 signature and its existing callers. The newer
`get_nomination_pledge_leaderboard` took the other approach and RAISES 22023 instead,
because a board has no show-wide meaning at all. If a show-wide total is ever genuinely
wanted it should be an explicit `scope` parameter rather than the absence of one; until
then the arm is a trap for the next caller who forgets to pass a nominee.
