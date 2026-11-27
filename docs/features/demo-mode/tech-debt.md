# Tech debt: demo-mode

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S3][gap] A signed-out Boost checkout fails under `DEMO_STRICT` (2026-10-22)

What: on demo `next start` with `DEMO_STRICT=1`, a signed-out fan's Continue to payment on Boost
answers "internal": `startBoostCheckoutAction`'s pending `nomination_boosts` row hits "un-fixtured
table nomination_boosts" in the server store (the fixture exists in `fixtures/index.ts`; the
signed-in checkout and `full-flow.mjs` pass). The pay screen shows its refused notice. Seen in
PR #2579's walks; that PR changes no boost service or demo code. Files: `services/boosts/checkout.ts`,
`mocks/demo/`.

## [S1][security] Demo mode (2026-08-03)

- **6 module-level `new Stripe()` routes bypass the `getStripe()` seam,** all offline in
  `legacy/to-port/api/v2/`: `podcasts/[id]/pledge.ts`, `podcasts/[id]/pledge-status.ts`,
  `prototypes/debate-stake-checkout.preview.ts`, `admin/pledges/[id]/{refund,reconcile}.ts`,
  `admin/pledges/nominations/[nominationKey]/charge-later.ts`. The served code uses the seam
  (`lib/pledging/stripe.ts`). Convert each when it is ported - the factory preserves the singleton behavior and removes the
  crash-at-import-when-key-missing failure mode.
- **6 `createClient()` call sites still bypass the backendAuthService chokepoint.**
  Listed in `mocks/demo/OUT_OF_DEMO_SCOPE.ts` knownChokepointBypasses
  (mux/webhook, 3x infographic, legacy/pages-router/share-images/lib/infographic/generator).
  topics/recommendations was converted in phase 4 after it leaked on the demo journey
  (it could read/write the real DB and call OpenAI in demo mode). Convert the rest when
  touched; any that fires in demo mode is a hermeticity hole.
- **Demo rpc handlers are plausible-not-exact.** Ranking/trending math approximates the
  real SQL (deliberate). If a demo needs closer parity for some rpc, tighten just that
  handler. A staging-snapshot fixture importer (regenerate mocks/demo/fixtures from
  anonymized staging rows) is the bigger lever if fixture authoring becomes a burden.
- **Coverage scan sees only static `.rpc("literal")` / `.from("literal")` names.**
  Phase 10 extended the coverage test to enforce `.from()` table coverage too (a table
  must be in FIXTURES or OUT_OF_DEMO_SCOPE.tables), so silent-empty tables are now
  build-visible. Remaining gap: dynamically-built rpc/table names, and browser-side
  direct supabase `.from()` reads (the scan covers server + client component code, but a
  dynamic name slips past). None exist today; if one appears, extend the scanner or ban
  the pattern. The scanner drops `.storage.from()` buckets and `Array/Buffer.from`.
- **Demo boundaries stubbed but not faked:** Elasticsearch (search degrades to the
  ES-down path), Mux video upload, LLM generation, deep login (demo is anon-first +
  shallow email). Fake any of
  these only when a demo journey actually needs it.
- **full-flow.mjs is not in CI.** It needs a booted dev server per run. Decide with the
  team whether it becomes a CI job (cost) or stays a pre-release manual gate.

## [S2][gap] Demo mode can't walk the pledge step (2026-09-29, updated 2026-10-15)

What: the journey offers a pledge only when saving is on (`pledge_saving_enabled`), which demo mode
keeps off, and past the card form the pledge needs a SetupIntent at prepare and the webhook's
confirmation, which the server Stripe fake lacks. The browser fake (`mocks/demo/boundaries/stripeJs.ts`,
2026-10-15) draws the card form and refuses the card with a message, so the step no longer throws on
`Stripe("")`; the boost's embedded Checkout now completes through it. Fix: setupIntents on the server
fake and a `confirmSetup` that succeeds, or keep the pledge a staging test-mode walk.

## [S2][bug] Next 16 / React 19 upgrade — what it deferred (2026-09-23)

- **662 `react-hooks` v7 violations are demoted to warnings.** `eslint-config-next@16`
  pulls `eslint-plugin-react-hooks@7`, which adds the React Compiler's own static
  checks as errors: `set-state-in-effect` (416), `refs` (91),
  `preserve-manual-memoization` (63), `purity` (35), `static-components` (35),
  `immutability` (21), `set-state-in-render` (1). Each is a place the compiler bails
  out or mis-memoizes — real signal now that `reactCompiler` is on, and none of it is
  new code. `eslint.config.mjs` sets all eight to `"warn"`. **`app/**`, `lib/**`, `services/**`
  and `db/**` have no warnings** (2026-10-15). One `set-state-in-effect` is kept with a reason:
  the comment draft restored after an OAuth round trip (`CommentStepIsland.tsx`); the swipe
  deck's order, the fans hook and the pledging-UI host now read device state through
  `useSyncExternalStore` or derive it. `db/schema.ts` is drizzle-kit output and is eslint-ignored. What is left is outside `app/**` (`components/`, `hooks/`, `prototypes/`,
  2026-10-13): `set-state-in-effect` 390, `refs` 96, `purity` 39, `static-components` 35,
  `preserve-manual-memoization` 32, `immutability` 20, plus 4,295 `quotes` style warnings in
  the same legacy folders. Burn them down as those files are ported or deleted; promote each
  rule to `"error"` once its count is zero. The 115 legacy files the image-proxy retirement touched
  are clean since 2026-10-15 (65 warnings to 0: failed images keyed by URL, mount flags through
  `useSyncExternalStore`, resets while rendering or in change handlers, latest-value refs synced in
  layout effects). `hooks/useShare.ts`, `useNominationPledgeData.ts`, `AdminEditButton.tsx` and
  `SeedNominationModal.tsx` are clean too (7 warnings to 0, 2026-10-15, same four patterns).
- **`next.config.js` no longer has a `webpack()` block.** Turbopack is the only bundler
  this app builds with and ignores it entirely, so keeping it meant two sources of truth
  for the same shimming. The Node-builtin browser stubs it held live in
  `turbopack.resolveAlias` → `lib/stubs/empty-module.js`. Its React Native aliases
  (`react-native`, `@react-native-async-storage/async-storage`,
  `react-native-vector-icons`) were dropped, not ported: no wallet SDK is in
  `package.json` any more, so they aliased packages nothing imports. **A rollback to
  `next build --webpack` would lose the shims** — port them back if that ever happens.
- **63 API tests moved out of `pages/`.** Next 16 type-checks every module under `pages/`
  against `ApiRouteConfig`, which requires a default export, so colocated
  `legacy/to-port/api/**/__tests__/*.test.ts` files failed the build's route-type validator (they
  were only ever compiled as routes because `pageExtensions` includes `ts`). They now
  were moved out of `pages/` with 78 relative imports rewritten to `@/` (the to-port ones now sit
  under `legacy/to-port/__tests__/`).
- **The five `legacy/to-port/api/**/_shared/*.ts` helpers moved to `lib/api/`** for the same
  reason — they are not routes and have no default export. `adminGate.ts` →
  `lib/api/adminGate.ts`, `hub/_shared/{entityRef,tweetUrl}.ts` → `lib/api/hub/`.
  Two of the three `adminGate.ts` files were 4-line re-export shims that existed only
  so nearby routes could use a relative import; they are deleted and their 131
  importing specifiers now resolve to the one canonical module. The underlying smell
  remains: `pageExtensions` makes every `.ts` under `pages/` a route, so any non-route
  file placed there is a build error waiting to happen.
- **The build hang that blocked this upgrade was a styled-jsx footgun, not a Next bug in
  our favour.** Interpolating a JS value into a `<style jsx>` template literal puts
  styled-jsx in dynamic mode; on Next ≥15 that wedges the SWC transform in a native spin
  (99.6% of samples in `ntdll`, JS thread unsampleable, flat RSS, no chunks emitted) and
  `next build` never finishes. Two files had it, both fixed by passing the value as a CSS
  custom property instead (`V3SpotlightEpisode.tsx`, production + prototype copies).
  There is no lint rule for this — a third copy would hang the build again. Worth a
  `no-restricted-syntax` guard on template interpolation inside `<style jsx>`.

## [S2][perf] demo-mode mocks ship to every real visitor (bundle-analyzer finding, deferred) (2026-09-17)

`services/frontendAuthService.ts:44-47`:

```ts
if (isDemoMode()) {
  // Lazy require keeps the demo module out of the prod client bundle.
  const { createDemoBrowserClient } = require("@/mocks/demo/boundaries/browserClient");
  this.supabase = createDemoBrowserClient();
} else {
  this.supabase = createClient(...);
}
```

The comment's claim doesn't hold. `isDemoMode()` (`mocks/demo/flags.ts`) is a **runtime
function call**, deliberately so tests can flip `process.env` per-case — but that same
indirection means Next's build-time `NEXT_PUBLIC_*` substitution can't propagate through
it to prove the branch dead, so the minifier can't eliminate the `require()` target. A
`next build` + `@next/bundle-analyzer` pass (`ANALYZE=1 npm install @next/bundle-analyzer
--no-save && ANALYZE=true npm run build`, package never added to `package.json`) showed
55.4 KB / 26 modules of `mocks/demo/**` sitting inside the shared `_app.js` chunk, parsed
by every real visitor regardless of `NEXT_PUBLIC_DEMO_MODE`.

**Fix, not yet applied:** at this one call site, swap `isDemoMode()` for the literal
`process.env.NEXT_PUBLIC_DEMO_MODE === "1"` (same condition, client-side half of what
`isDemoMode()` checks) so the build's dead-code elimination can actually strip the branch
— `isDemoMode()` itself and every other call site (server-side `backendAuthService`,
tests) stay untouched, so nothing else's env-flipping test behavior changes.

**Deferred, not done in this pass, because:** unlike the other bundle findings this same
audit turned up (`OnboardingFlow`'s defeated dynamic import, `optimizePackageImports: []`),
this one can't be verified as safe by reading the diff — SWC's dead-branch elimination
across a literal env comparison needs to be confirmed empirically (re-run the analyzer,
confirm the `mocks/demo` group actually disappears from `_app.js`) AND demo mode itself
re-verified working end-to-end (`DEMO_STRICT=1` + `mocks/demo/verify/full-flow.mjs`,
per the demo-mode contract in [playbook.md](playbook.md)) before landing, since a wrong turn here risks the
one thing that playbook treats as build-enforced. Do both checks in the same change that
picks this up.

## [S2][perf] Demo mode - phase 9 (auth + wider coverage) (2026-08-04)

- **Google OAuth trusted, not UI-tested.** X OAuth is verified end-to-end through the
  dialog; email OTP too. Google reuses the identical browser-OAuth seam + the
  curl-proven deep_login_email server path, so it is covered by construction but never
  actually clicked in a driver. Add a Google step to full-flow.mjs if it ever matters.
- **Browser-auth demo token is not a real JWT.** `demo-jwt.<base64(payload)>` is
  decoded by the server fake's auth.getUser only. It never hits SUPABASE_JWT_SECRET and
  carries no signature - fine because the whole backend is faked, but do not mistake it
  for the custom-JWT path the shallow flow uses.
- **frontendAuthService only swaps the browser singleton.** getClientFromRequest /
  serviceRoleClient (server-side paths in that file) are untouched; the server seam
  covers those. If a server path ever routes through frontendAuthService in demo, it
  will hit the real createClient - convert it to backendAuthService then.
- **Crawl-surfaced empties:** episodes, campaign_speakers, notifications seeded empty
  (podcast episode lists, profile campaigns, notifications bell). Add real fixtures only
  if a demo needs those sections populated.

## [S3][cleanup] The demo's RPC handlers have no caller (2026-10-16)

What: no app code calls a database function since the architecture revision closed its allow-lists
(`coverage.test.ts` now fails on any `.rpc(...)`), so the Supabase fake's RPC handlers
(`mocks/demo/supabase/rpcs/`, `RPC_HANDLERS`) answer nothing. Fix: delete the handlers, the
registry and the fake client's `rpc` path in one change. Files: `mocks/demo/supabase/rpcs/`,
`mocks/demo/supabase/client.ts`.

## [S3][gap] The Admin Hub's ops-runner actions fail in demo mode (2026-10-15, re-walked 2026-10-15)

What: walked as a `@dlogos.xyz` admin (deep email login) on the podcast, nomination and speaker pages:
the hub opens, and notes, managers, short links (create, turn off), share overrides, the CTA rail, the
nomination's carousel (upload, reorder, save, reload), milestone mutes, Podcast Hosts' "Add host → Add
manually → Create speaker" and every read work. What goes through ops-runner fails with a clean message
and no spinner left running: Seed with AI's Generate ("<section>: Can't reach the service", "Nothing to
save, all sections failed"; debug included, the fixture lives in ops-runner) and every Manage save (the
pledging switch and the speaker Display choice: "The save service is unavailable. Please try again.").
The composer's Post test is disabled while posting is off. Fix: a demo ops-runner fake at
`services/opsRunner` (debug fixtures for seeding, the admin write API over the store), or keep these
on a staging walk.

Walk note: Chromium often reports a Server Action's response as `ERR_ABORTED` once the client has read
the answer, and Playwright's `response.text()` then has no body. A walk that reads the action bodies
misses answers at random (that, not the app, is why the speaker Display, Mute and Generate looked
unanswered on 2026-10-15); assert on what the admin sees (toasts, chips, button labels) instead.

## [S3][gap] Admin writes are not copied into PGlite (2026-10-15)

What: the demo's write mirror (`mirrorDemoWrite`) fails on foreign keys PGlite cannot satisfy:
`url_aliases.created_by` and `custom_share_templates.created_by` (no `auth.users` rows) and
`milestone_entity_overrides.rule_key` (no milestone rules loaded). The writes stand in the Supabase
fake, which every hub read still uses, so nothing breaks today; a Drizzle reader of those tables would
not see them, and each write logs a line. Fix: load the referenced rows, or skip foreign keys in the
demo schema. Files: `db/demo.ts`, `db/demoSchema.generated.ts`.

## [S3][gap] Share images are off in demo mode, and the hub says the page is missing (2026-10-15)

What: `services/shareCards` resolves no page in demo mode (`withDb` returns null), so the Admin Hub's
Share Cards answer every Generate / Regenerate all with "That did not go through. Try again." (the
action's `not_found`, "Couldn't find this page."), a short-link change says "the share cards did not
update", and the stored cards never load (`https://demo.invalid`). Notes, managers and the seeding and momentum
tiles work. Fix (share-cards owner): a demo answer that says images are off in demo, or draw into an
in-memory store the demo serves. Files: `services/shareCards/index.ts`, `app/_shared/share/shareImageActions.ts`.

## [S3][gap] The demo's two databases agree one way (2026-10-14)

What: writes through the Supabase fake are copied into PGlite, but a Drizzle write (a vote, a
topic upvote from a Server Action) is not copied back, so a route that still reads through the fake
(the signatures GET, `boost-summary` for a Drizzle-written vote) does not see it; and no triggers
run, so a trigger-filled column (`nomination_shares.nominee_profile_id`) stays empty and a share
never moves the page's share count. Fix: retire the fake's readers as their routes port to
Drizzle; until then emulate the triggers the demo journey needs in `mirrorDemoWrite`.
Files: `db/demo.ts`, `mocks/demo/supabase/queryBuilder.ts`.

## [S3][gap] /spin has no pool in demo (2026-10-12, updated 2026-10-13)

What: /spin's committed pool re-pointed at the demo database (`poolForDatabase`) finds none of its shows, so
SPIN never lands in demo (PR 16 walk). Fix: a fixture show or two the pool's test set can land on. (The demo
build's env placeholders are in `.env.demo.example` since PR 19; the three handlers that build their clients at
module load still want lazy clients when they are next worked on.)

