> **Archived 2026-10-09.** Folded into `docs/playbooks/` (page, caching, services, actions) with the architecture v2 rollout. Kept for its measurements and history; not maintained. Current rules: `CLAUDE.md` and `docs/playbooks/`.

# Nomination Page SSR — slug-keyed bundle RPCs

**Status: Active.** The four original bundle RPCs (migrations `20260916110000`–
`20260916120002`) plus two more added 2026-09-17: `get_podcast_activity_feed`
(`20260917100000`, folds the activity feed's six sequential PostgREST calls into one
`SECURITY INVOKER` round trip) and `get_nomination_page_pledging` (`20260917110000`, a
slug-addressed front door that delegates to the existing, unmodified pledge-leaderboard
RPC — see "What is folded in" below). `getServerSideProps` now fires all of it — including
`core` — in a **single** `Promise.allSettled`: the two-wave shape (`core` awaited alone,
then everything else) is gone. Still owed: the SWR→TanStack migration of this page's
hooks and the single `staleTime` knob.

**Measured finding, worth stating plainly so it isn't re-derived:** this page is
**latency- and payload-bound, not query-bound**. Every individual statement inside
`get_nomination_page_sections` runs in under 10ms standalone; its ~286ms wall time tracks
its 34KB response body crossing the iad1↔us-west-1 hop, not row count or plan cost — a
plain unindexed-nothing `select *` at the same payload size shows the identical cost
cliff. Don't open another query-tuning pass on these functions without first checking the
`Server-Timing` header (below) against payload size.

Covers the server-side data path for `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`
— the guest/nomination page. Its client rendering, section registry and admin editing
are out of scope here (see [admin-hub.md](../../features/admin-hub/architecture.md), [seeding.md](../../features/seeding/architecture.md)).

## Design pillars

1. **Collapse the chain, don't just widen the fan-out.** The page was slow because
   `getServerSideProps` was ~13–15 *dependent* round trips, each waiting on an id or a
   `page_config` the previous one returned. Its two `Promise.allSettled` blocks were
   already parallel — merging those would have saved one round trip. Killing the chain
   saves twelve.
2. **Several RPCs in parallel, never one mega-bundle.** plpgsql executes a function's
   statements **serially in one backend**, so a single bundle's latency is the *sum* of
   every section. Four functions called concurrently cost the *max*. A slow signature
   aggregation on a large podcast must not be able to stall the hero.
3. **Slug is the identity, everywhere.** Every RPC takes `(p_podcast_slug,
   p_nominee_slug)` and resolves both itself via two unique-index hits — which is what
   makes them independently fireable rather than a waterfall behind an id lookup. No
   function filters, joins or falls back on `x_handle`; it survives only as a display
   attribute on returned rows, and a `WHERE` clause naming it is a bug. Handle-form URLs
   are no longer resolved or redirected: an unknown slug is a 404.
4. **Every visible section's first page ships in the SSR HTML.** Bots and first paint see
   real content. The client fetches only on a *user action* — a different tab, "show more",
   a filter or sort change.
5. **One source of truth per concept, including across the SQL boundary.** Section ids and
   their default visibility live only in `lib/nomination/sections.ts`; the RPCs receive
   them as a parameter (below).

## Core components

| File | Role |
|---|---|
| `supabase/migrations/20260916110000_nomination_sponsors_nominee_profile.sql` | Gives `nomination_sponsors` the `nominee_profile_id` FK its seven sibling tables got in `20260610100010`. Prerequisite: without it the bundles cannot read sponsors at all. |
| `supabase/migrations/20260916120000_get_nomination_page_core.sql` | `get_nomination_page_core` — above-the-fold + SEO + gating. Small indexed reads only. |
| `supabase/migrations/20260916120001_get_nomination_page_sections.sql` | `get_nomination_page_sections` — every body section's first page. The heavy aggregations. |
| `supabase/migrations/20260916120002_get_nomination_page_discovery_viewer.sql` | `get_nomination_page_discovery` + `get_nomination_page_viewer`, and the `p_nominee_profile_id` that `get_nomination_signer_stats` never received. |
| `supabase/migrations/20260917100000_get_podcast_activity_feed.sql` | `get_podcast_activity_feed` — the activity feed, one round trip. `SECURITY INVOKER` (the odd one out — see below). Accepts ids OR slugs/x_handle, ids win, because it also serves `GET /api/v2/podcasts/[id]/activity` and the podcast detail page's loader, both id-addressed. |
| `supabase/migrations/20260917120000_get_nomination_page_beneficiary.sql` | `get_nomination_page_beneficiary` — the beneficiary resolution, one round trip. `SECURITY DEFINER`; **reimplements** (does not delegate to) `resolveBeneficiary`'s multi-tier chain — no SQL sibling existed to delegate to. See "Feedback & improvements" below. |
| `lib/ssrTiming.ts` | `timed()` — wraps each RPC call to attribute gSSP's total time per-RPC (`Server-Timing` header + one structured log line), instead of one opaque number. |
| `mocks/demo/supabase/rpcs/nominationPage.ts` + `activity.ts` + `pledging.ts` + `beneficiary.ts` | Demo-mode handlers for all seven RPCs (build-enforced by `coverage.test.ts`). |
| `__tests__/pages/podcasts/[slug]/guests/[xHandle]/getServerSideProps.test.ts` | Source-level guards for the single-wave shape, slug-only addressing, and the zero-query og:image path. |
| `lib/nomination/sections.ts` | `NOMINATION_SECTION_MANIFEST` — the **only** definition of the 17 sections and their defaults. |
| `lib/queryKeys.ts` | `guestPageKeys` + `nominationPledgeKeys` — the cache keys SSR seeds and the hooks read. Must match byte-for-byte. |
| `lib/pledging/pledgingUi.ts` | The pledging display gate, plus `PledgingUiHostProvider` — the seam that lets the server answer it. |
| `lib/pledging/leaderboard.ts` | `toPledgeLeaderboard` — one row→board mapping, shared by the API route and gSSP. |
| `lib/pledging/beneficiary.ts` | `resolveBeneficiary` (id-addressed, used unmodified by the `/beneficiary` route, composed of `readAssignment`/`readEligibleOrganization`/`readGlobalDefaultOrganization`) + `resolveBeneficiaryBySlug` (slug-addressed, now a thin wrapper over `get_nomination_page_beneficiary`) + `toPublicBeneficiary` (shared mapper, applies to either path's result). Two independent implementations of the same resolution rules as of 2026-09-17 — see "Feedback & improvements". |
| `__tests__/pages/podcasts/nominationPledgesSsr.test.ts` | Guards all four pledging gates, including that this route stays uncached. |
| `lib/podcast/assembleActivity.ts` | Thin wrapper over `get_podcast_activity_feed` — one `.rpc()` call, same signature/return type every caller already had. |
| `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` | `getServerSideProps` — fires the RPCs, seeds the `QueryClient`, dehydrates. |

### The six functions, one wave

```mermaid
flowchart TD
    GSSP["getServerSideProps<br/>(podcast slug + nominee slug)"]
    GSSP --> Wave{{"ONE Promise.allSettled"}}
    Wave --> Core["get_nomination_page_core<br/>podcast · nominee · nomination ·<br/>metadata · sections · share templates ·<br/>sponsors · hosts · stat counts · pledge stats"]
    Wave --> Sec["get_nomination_page_sections<br/>topics · questions · media · links ·<br/>signatures p1 · catalysts · updates · videos"]
    Wave --> Disc["get_nomination_page_discovery<br/>other nominees (w/ vote counts) ·<br/>cross-podcast votes"]
    Wave -. only when signed in .-> View["get_nomination_page_viewer<br/>own signature · profile · signer stats"]
    Wave --> Act["get_podcast_activity_feed<br/>(anon client, SECURITY INVOKER)<br/>always fires — self-gated by render, not caller"]
    Wave --> Pledging["get_nomination_page_pledging<br/>(anon client, SECURITY DEFINER)<br/>self-gates on pledge_enabled,<br/>delegates board to the UNMODIFIED<br/>get_nomination_pledge_leaderboard"]
    Wave --> Ben["get_nomination_page_beneficiary<br/>(anon client, SECURITY DEFINER)<br/>self-gates on pledge_enabled,<br/>REIMPLEMENTS resolveBeneficiary's tiers<br/>(no SQL sibling existed to delegate to)"]
    Core --> Seed["QueryClient.setQueryData<br/>per guestPageKeys.*"]
    Sec --> Seed
    Disc --> Seed
    View --> Seed
    Pledging --> Seed
    Ben --> Props["ssrBeneficiary → page props"]
    Act --> Seed
    Seed --> Deh["dehydrate() → page props"]
```

Wall clock ≈ `max(core, sections, discovery, viewer, activity, pledging, beneficiary)` —
**one wave, genuinely concurrent**, down from the original 13–15 dependent round trips
(and down from the intermediate two-wave shape this doc described until 2026-09-17).
`core` is no longer awaited alone: the two things that used to force that — the
`notFound`/hidden-page decision, and everything else needing `podcast.id`/
`resolvedNominee.id` from it — are both gone. The 404/hidden-page check now runs *after*
the wave (see below), and nothing needs core's ids anymore: `activity`, `pledging` and
`beneficiary` are all slug-addressed and resolve their own identity, the same pattern
`sections`/`discovery` already used. **`beneficiary` briefly chained off `pledging`'s
result instead of resolving its own identity**, then briefly resolved its own identity via
two sequential-from-there PostgREST hops on top of that (`nomination_beneficiaries` →
`verified_organizations`) even after the chaining fix — both were real costs, not just
theoretical ones: Server-Timing on a live sample showed `beneficiary` at 920ms against an
858–938ms `total`, i.e. it alone was essentially the page's whole measured SSR latency.
`get_nomination_page_beneficiary` (20260917120000) is the fix: one round trip, self-gated
on `pledge_enabled` the same way `pledging` is, firing at the same instant as everything
else. The SSR shape test asserts all of this: core is inside the array, activity has no
caller-side gate, beneficiary does not chain off pledging's result, and there is exactly
one `Promise.allSettled` in the whole function.

**A 404 or hidden page now costs the whole wave (~7 queries) instead of one.** That's the
explicit price of collapsing 3 serial hops to 1 — accepted deliberately, not an oversight.

**One Supabase client for the whole wave, as of 2026-09-17.** `sections`, `discovery`,
`viewer`, `activity`, `pledging`, and now `beneficiary` all use the anon client
(`createBackendSupabaseClient()`) — that's what makes `activity`'s `SECURITY INVOKER` RLS
story work, and `pledging`/`beneficiary` each reach their own service-role-only tables via
their own `SECURITY DEFINER`. This was not always true: `beneficiary` used to require a
**separate service-role client** (`createBackendServiceRoleClient()`) because it read
`nomination_beneficiaries` directly from TypeScript — `REVOKE ALL … FROM anon,
authenticated` (payment/beneficiary data), and calling it with the anon client returned a
permission-denied error that `Promise.allSettled` swallowed into a silent `null` seed,
which is exactly what shipped for one release cycle before it was caught (tech-debt,
2026-09-17). Moving the resolution into a `SECURITY DEFINER` RPC removed the need for that
second client entirely — `createBackendServiceRoleClient()` no longer appears in this
file. If you add a new read to this wave, check which client the table or function
actually grants to before assuming the ambient `supabase` variable works, or wrap it in a
`SECURITY DEFINER` front door the way `pledging`/`beneficiary` do.

## Key considerations

**Section gating without a second source of truth.** The caller passes the manifest's
defaults in as `p_section_defaults` (`{"context": true, "stats": false, …}`); the RPC
iterates *that object* and overlays the nomination `page_config`. SQL therefore never
names a section id, so adding or renaming one stays a one-file change in TypeScript.
`get_podcast_page_bundle` does the opposite — it hardcodes its five ids and defaults in
plpgsql, which can silently drift from `DEFAULT_V3_SECTIONS`. Do not copy that pattern;
retrofitting the parameter onto it is logged in [tech-debt.md](../../tech-debt.md).

**`SECURITY DEFINER` is required, and it is the sharp edge.** `custom_share_templates`
has no anon grant, so the core RPC must be `DEFINER` — which bypasses RLS entirely.
`get_podcast_votes` (nested by `get_podcast_nomination_votes`) puts **`voter.email`** in
its JSONB and relies on the anon client's RLS to keep it out of the page. Nesting it
inside a `DEFINER` function would have published every recent voter's email into the SSR
HTML. The core RPC therefore hand-builds its `votes[]` from an explicit, public-only
field list rather than delegating. **Any field added to that list must be re-checked
against this.**

**What *is* folded in, and the two different reasons each one is its own function
rather than a statement inside `core` or `sections`.**
- `get_podcast_activity_feed` is `SECURITY INVOKER`, not `DEFINER` — the only INVOKER
  function of the six. It runs as the calling role, so `nomination_signatures`' existing
  RLS (`is_public = true` for anon) still hides non-public rows exactly as it did when
  this was six separate PostgREST calls under the same client. A `DEFINER` copy would
  bypass that RLS and serve private signatures to anonymous visitors — it has to run
  under different security semantics from everything around it, which is why it
  couldn't be a sixth statement inside `sections` or `core`. `lib/podcast/
  assembleActivity.ts` stays the one shared definition (this page's SSR, `GET
  /api/v2/podcasts/[id]/activity`, and the podcast detail page's loader all call it), now
  as a thin wrapper over the RPC rather than the query/join logic itself.
- `get_nomination_page_pledging` is `SECURITY DEFINER`, like `core`/`sections`/
  `discovery`, but it isn't a statement inside any of them for a different reason: it
  *delegates* to `get_nomination_pledge_leaderboard` (20260812100502) — a pre-existing,
  payment-critical, service-role-only function with founder-detection and per-backer
  aggregation invariants — via a plain function call. Folding its logic inline would mean
  copying that logic; calling it from a sibling function keeps it at exactly one
  definition. See "Feedback & improvements" below for the full reasoning and why this
  shape was chosen over changing the leaderboard function's own contract.
- `get_nomination_page_beneficiary` is also `SECURITY DEFINER` and also its own function
  for the same "not a statement inside a sibling" reason, but it takes the OPPOSITE
  approach from pledging: it *reimplements* `resolveBeneficiary`'s multi-tier chain
  (nomination assignment → podcast default → verified global default, S21 eligibility)
  directly in plpgsql, because no SQL equivalent existed to delegate to the way the
  leaderboard did. `resolveBeneficiary()` (`lib/pledging/beneficiary.ts`) is left
  completely unmodified and still serves the id-addressed `/beneficiary` route — this RPC
  is a second, independent implementation of the same rules, not a replacement for the TS
  one. That is real, deliberately-accepted duplication (tech-debt, 2026-09-17), not an
  oversight — see "Feedback & improvements" below.

**What is deliberately *not* folded in.**
- *Viewer-scoped reads.* They depend on cookie identity, not the slug pair, and must never
  share a cache entry with the anonymous bundle — hence a separate function, fired only
  when an identity is present.

**The og:image costs nothing.** Resolving it used to take up to four sequential
service-role queries — `readShareOverrides`, `resolveSeoDefaultVariant`, a
`custom_share_templates` slot lookup and a carousel-position-1 lookup. Every one of
those rediscovers something `core` already returns (`share_templates` is every slot
with its carousel position; `metadata.page_config` carries `share_overrides`), so they
are gone rather than parallelised, and `resolveGuestOgImage` is a pure function. An
explicit `?t=` is treated as what the sharer asked for: the URL is built directly and
overrides the configured default without consulting it.

**Cache-entry shape compatibility.** Each RPC key seeds the Tanstack entry that a hook
will later refetch from a *different* source (an API route or the original RPC). The
seeded shape must match what that refetch returns, or the first revalidation silently
reshapes the page. Two specific traps: infinite lists must be seeded as
`InfiniteData` (`{pages: […], pageParams: [1]}`), not the bare page object; and a
paginated seed's `total_count` must be the real total, not the slice length, or
`getNextPageParam` pins `total_pages` at 1 and "show more" can never reach page 2.

**Gated keys are present but empty, never absent.** Unlike `get_podcast_page_bundle`
(which omits a hidden section's key entirely), every key here is always present. A missing
key is indistinguishable from "not fetched yet", which would make the client go fetch the
very thing the admin turned off.

## Freshness & caching

Server-side edge caching on this route is **off** (`private, no-store`) for two reasons
now, and the second one is a constraint rather than a preference.

1. The uncached baseline is still being measured.
2. **The page seeds the request's own hostname into its markup.** `usePledgingUiEnabled`
   resolves differently per host — `testnet.dlogos.xyz` and `*.vercel.app` previews are on
   outright, `dlogos.xyz` falls through to a PostHog flag — and one deployment answers to
   several hostnames at once. A response cached under one host and served to another would
   show or hide every pledging surface on the page wrongly, and it would never reproduce
   locally.

So reintroducing edge caching is no longer a decision about freshness alone. Either the
cache key includes the host, or the seed goes and the pledging surfaces return to
appearing a beat after hydration (and leaving the SSR HTML). `nominationPledgesSsr.test.ts`
fails if `s-maxage` appears here while the seed is still in place.

Client freshness is a single knob — `DEFAULT_STALE_TIME_MS` (5 minutes), applied on the
`QueryClient` in `pages/_app.tsx`. Note that `staleTime` marks data stale and refetches on
the *next trigger* (remount / focus / reconnect); it is not a timer. A true periodic
refetch would be `refetchInterval`, which fires requests against an idle open tab forever
— not the default.

The SSR `QueryClient`'s own `defaultOptions` do **not** travel with the payload:
`dehydrate()` serializes query state, not options. A `staleTime` set there is dead code.

## Trade-offs

- **Seven functions instead of one** (up from the original four — `activity`, `pledging`,
  `beneficiary` joined the wave on 2026-09-17) costs seven slug resolutions (~two index
  hits each) and up to seven concurrent pooler connections per render, to buy parallel
  execution and fault isolation. At this page's read volume that is plainly the right side
  of the trade for a SINGLE request; the number to actually watch is peak connection
  concurrency under SIMULTANEOUS requests, not per-request cost — collapsing three serial
  waves into one made each individual request faster but also raised how many connections
  a burst of concurrent requests opens against the pooler at once (three waves of ~3
  connections each, staggered over time, vs. one wave of ~7 connections, all at once).
  Not yet measured against real concurrent load in this environment; watch first if
  latency looks fine in isolation but degrades under traffic.
- **Duplicated gating logic** — each RPC re-reads `podcast_nomination_metadata.page_config`
  to gate itself, rather than being told by `core`. That is the price of firing them in
  parallel instead of chaining, and the read is one indexed row.
- **`SECURITY DEFINER` everywhere** means every predicate is load-bearing; there is no RLS
  backstop underneath. Reviewed per-field rather than assumed.
- **The pledging reads sit beside the bundles rather than inside one.** plpgsql runs a
  function's statements serially in a single backend, so folding the board into
  `get_nomination_page_sections` would ADD its time to that function; a sibling in the same
  `Promise.allSettled` costs the max of the wave instead.
- **`get_nomination_page_pledging` calls `get_nomination_pledge_leaderboard` rather than
  being it.** The alternative — giving the existing leaderboard function a slug path and
  changing it from caller-gates to self-gates directly — would have meant modifying a
  payment-critical, `RAISE`-on-refusal function with founder-detection and per-backer
  aggregation invariants, in an environment with no way to execute a Postgres change to
  verify it. Delegating instead means `get_nomination_pledge_leaderboard` stays entirely
  untouched, at the cost of one extra function call and its own (cheap) slug→id
  resolution that duplicates what `core`/`sections`/`discovery` already do — the same
  "duplicated gating logic" trade-off above, paid a second time.
- **Beneficiary resolution went through three shapes before landing on one round trip.**
  (1) `resolveBeneficiary` called in-process (not over HTTP to our own `/beneficiary`
  route — a second cold function invocation for data we can read directly), but chained
  off `get_nomination_page_pledging`'s resolved ids (`pledgingPromise.then(...)`), which
  meant paying for `pledging`'s full network round trip before `beneficiary`'s could even
  start, despite `pledging`'s own DB-side work being ~free — the round trip itself was the
  cost, paid twice in series for no reason. (2) `resolveBeneficiaryBySlug` fixed the
  chaining with its own two-query (podcast + profile) slug resolution + `pledge_enabled`
  gate, firing independently — but its OWN chain (`nomination_beneficiaries` →
  `verified_organizations`, sequential, ids from the previous step) was still up to three
  hops deep, and a live Server-Timing sample showed it as the wave's long pole (920ms
  against an 858–938ms `total`). (3) `get_nomination_page_beneficiary` (20260917120000)
  collapses that into one `SECURITY DEFINER` RPC call, the same shape `pledging` already
  used — except it *reimplements* `resolveBeneficiary`'s tiers rather than delegating to
  them, because (unlike the pledge board) no SQL equivalent existed. `resolveBeneficiary()`
  itself is unmodified and still serves the `/beneficiary` route; the RPC is a second,
  independent implementation of the same rules for the slug-addressed SSR path. `toPublicBeneficiary`
  stays the one shared mapper applied to either path's result, so the seeded card and the
  fetched card still cannot drift on *that* front, even with two resolvers underneath it.
  Each step was caught during review, not planned upfront — see docs/tech-debt.md's
  2026-09-17 "beneficiary resolution now exists twice" entry for the duplication this
  final shape accepts.
- **The activity RPC accepts both ids and slugs.** Every sibling bundle is slug-only. This
  one isn't, because it has a second, id-addressed caller (`GET /api/v2/podcasts/[id]/
  activity`) that predates it and can't be made to resolve a slug it never has. Accepting
  both, ids-win, avoids forcing an extra slug round trip onto a caller that already holds
  the id — the alternative CLAUDE.md's "single canonical source" rule would otherwise flag
  as duplicated identity resolution.

## Strengths & weaknesses

**Strengths.** The latency win is structural, not a tuning pass. Section identity stays in
one file across the SQL boundary. The redirect path costs one query. Fault isolation is
real: a failed `discovery` loses the footer, not the page.

**Weaknesses.** SQL correctness cannot be unit-tested in CI — these functions are verified
on a Supabase preview branch (never against staging or production — see `deploy.md`). The
bundles are wide, so a schema change to any of ~10 tables can break one silently. And the
`sections`/`discovery` split is a judgment call about which queries are heavy; if
signatures turn out to dominate, it should move.

## Feedback & improvements

Four pre-existing gaps were found while writing `core` and are logged in
[tech-debt.md](../../tech-debt.md) (2026-09-16) rather than silently changed here:
`nomination_sponsors` missing `nominee_profile_id` (X-less nominees can never have a
sponsor); the hero overlay querying `reserved_profiles`, dropped in `20260610100016`; the
hero's recent-supporter strip not honouring `is_public` while the signatures list does;
and `get_podcast_page_bundle`'s hardcoded section ids.

Two of those four were fixed by this work rather than deferred: sponsors got their FK, and
the `reserved_profiles` read died with the old `getServerSideProps`. The remaining two, plus
what this feature set still owes — the SWR→TanStack migration, the single `staleTime` knob,
and the deliberate re-introduction of edge caching (with `Vary` alongside it) — are in
[tech-debt.md](../../tech-debt.md).

One earlier assumption turned out to be wrong and is worth recording: `resolveFirstReachableImageUrl`
was believed to HEAD-check up to nine candidates per render. It does not, and has not since
the reachability check was removed for being unreliable behind the storage CDN — it is now a
pure "first non-empty" picker. The og:image cost was always database queries, not network
probes, which is why removing the queries removed the cost.

A second one, from the 2026-09-17 latency pass: **`get_nomination_page_sections`'s ~286ms
was believed to be a slow aggregation.** It is not — every statement inside it runs in
under 10ms standalone, and the cost is payload size against the iad1↔us-west-1 network hop
(confirmed by a plain, plpgsql-free table read at the same body size showing the identical
cost cliff). See `docs/tech-debt.md`'s 2026-09-17 entry for the full measurement and what
it changed: an `Server-Timing`-instrumented gSSP (`lib/ssrTiming.ts`) instead of guessing
at the split from outside the process, the activity feed folded to one `SECURITY INVOKER`
RPC, and a real bug found along the way — the pledge board and beneficiary reads were
silently failing permission-denied under the anon client and were moved onto a
service-role client instead. (Beneficiary's service-role client was itself later removed
once `get_nomination_page_beneficiary` made it a `SECURITY DEFINER` RPC callable from the
anon client — see the "one Supabase client for the whole wave" paragraph above. This
sentence is left as the historical record of the bug that motivated the service-role fix
in the first place.)

A third: **the single-wave merge was initially descoped**, on the reasoning that finishing
it required changing `get_nomination_pledge_leaderboard`'s contract (slug path, self-gate,
RAISE→graceful-empty) on a payment-critical function this environment has no way to test a
change to. That reasoning was correct, but the conclusion — stop at two waves — wasn't the
only option: `get_nomination_page_pledging` (20260917110000) gets the same result a
different way, as a new function that *delegates* to the untouched leaderboard function
rather than becoming it. The general shape is worth naming for the next time this comes
up: **when a sensitive existing function blocks a structural change and you can't safely
modify it, write a new function that calls the old one, instead of either modifying the
old one or duplicating its logic.** The "cost" is one extra function call plus a small
amount of genuinely low-risk duplication (identity resolution, a boolean gate check) — not
the sensitive logic itself, which stays in exactly one place, unmodified, exactly as
before.
