# Demo Mode (`DEMO_MODE`)

Status: **Active** (shipped as the PR stack #2004-#2011; the build plan directory `docs/archive/superpowers/plans/2026-08-03-demo-mode/` gets deleted when the stack merges, per SOP - this doc is the durable record)

Run the entire frontend with **zero real backend**: no Supabase, no Stripe, no credentials. For demos and for agents driving the full user flow in a browser (sign in, vote, upvote, share, boost) with deterministic, resettable data.

## Design pillars

1. **One seam per outbound boundary, at its existing factory.** Every server data path (gSSP + all API routes) already funnels through `createClient` in `services/backendAuthService.ts`. Demo mode swaps what that returns; nothing above the seam changes. Same principle per boundary (Stripe via `lib/pledging/stripe.ts` `getStripe()` on the server and `lib/pledging/stripeJs.ts` `loadStripeJs()` in the browser, the fake Stripe.js `mocks/demo/boundaries/stripeJs.ts` behind `NEXT_PUBLIC_DEMO_MODE`, 2026-10-15; ES/ops-runner guarded at their service modules, the team's Slack feedback channel skipped in `services/feedback` `slack.ts`, 2026-10-15; Storage uploads and the newsletter's Resend fail closed in `services/uploads/storage.ts` and `services/newsletter`, 2026-10-16).
2. **Stateful, not fixtures-only.** An in-memory table store seeded from authored fixtures. Writes mutate it, reads compute from it, so a vote visibly bumps the count. `POST /api/dev/reset` restores the fixture baseline.
3. **Fail-closed, never silent.** Unmocked RPC or supabase surface: throw `[demo] unmocked ...`. Un-fixtured table: empty + one `console.warn` (throw when `DEMO_STRICT=1`; agents and CI run strict). Nobody debugs a mysteriously empty page.
4. **Build-enforced coverage.** `mocks/demo/__tests__/coverage.test.ts` scans app code for every `.rpc("X")` literal (none may exist: no app code calls an rpc since 2026-10-16, CLAUDE.md §3 rule 4; the RPC handlers below no longer have a caller) AND every `.from("table")` read (must be in FIXTURES or `OUT_OF_DEMO_SCOPE.tables`). Same pattern as ops-runner's `debugFixtures.test.ts`: coverage is structural, not remembered. Without the table half, an un-fixtured table silently returns `[]` in loose mode (looks like an empty section, not a bug) - that blind spot is now build-visible.
5. **Plausible over exact.** RPC handlers replicate response *shape* faithfully but approximate ranking/trending math. Demo-grade, by design.
6. **Two databases that agree.** The Supabase fake (routes, the pledge engine, auth) serves the store; the Drizzle services (Server Actions, App Router reads) run on PGlite (`db/demo.ts`) loaded with the same fixtures. Every write through the fake is copied into PGlite (the store's write mirror, upsert by `id`, awaited before the write resolves), so a profile a sign-in creates is there for the vote a Server Action writes. `POST /api/dev/reset` resets both. The pledge reads are Drizzle, so the pledge showcase is PGlite rows (`fixtures/pledgeShowcase.ts`: causes, assignments, pledges); `podcast_pledges` builds there because `db/demo.ts` creates its two pure SQL functions (the `expires_at` default, the slot index predicate) first.

## Core components

| Piece | File | Role |
|---|---|---|
| Flags | `mocks/demo/flags.ts` (re-exported from `index.ts`) | `isDemoMode()` = `DEMO_MODE === "1"`, `isDemoStrict()` |
| Store | `mocks/demo/store.ts` | `Map<table, Row[]>` on **`globalThis`** (Next dev compiles routes into separate bundles; a module singleton would fork the store), `seed`/`reset`/`table`; `setWriteMirror` / `mirrorWrite` |
| PGlite (Drizzle side) | `db/demo.ts` | One per process on `globalThis`: the generated DDL + fixtures; `mirrorDemoWrite` (the mirror, registered in `mocks/demo/appClient.ts` inside the Next server only), `resetDemoDb` (rebuilds, ≈ 4 s) |
| Query builder | `mocks/demo/supabase/queryBuilder.ts` | Thenable postgrest fake: filters, order/range/limit, projection, one-level embeds, count, insert/update/upsert/delete. Proxy throws on unimplemented methods |
| Relations | `mocks/demo/supabase/relations.ts` | Hand-written FK map powering embedded selects (`nominee:profiles(...)`) |
| RPC registry | `mocks/demo/supabase/rpcs/registry.ts` | `RPC_HANDLERS`: one small pure `(store, args) => data` handler per rpc name, one file each |
| Client (server) | `mocks/demo/supabase/client.ts` | Fake server `SupabaseClient`: `.from` -> builder, `.rpc` -> registry, `.auth.getUser` decodes the demo token, everything else fail-closed |
| Client (browser auth) | `mocks/demo/boundaries/browserClient.ts` | Fake browser client swapped into `frontendAuthService`: canned X/Google OAuth (no redirect) + email OTP theater (any 6-digit code). The access_token carries identity so the server deep_login_* handlers resolve the user |
| Scope ledger | `mocks/demo/OUT_OF_DEMO_SCOPE.ts` | The living list of tables and boundaries intentionally not mocked, each with a reason |
| Fixtures | `mocks/demo/fixtures/` | Per-table JSON, stable readable ids (`pod-jre`), deterministic, no faker |

## Request flow

```mermaid
flowchart LR
    B[Browser / agent] -->|fetch /api/v2/...| R[Next API route]
    B -->|page load| G[getServerSideProps]
    R --> F[backendAuthService factories]
    G --> F
    F -->|DEMO_MODE=1| D[demo client]
    F -->|otherwise| S[(real Supabase)]
    D --> QB[query builder] --> ST[(in-memory store)]
    D --> RH[RPC handlers] --> ST
    RH -.unregistered rpc.-> X[throw unmocked]
    R2[boost-checkout] --> SP[getStripe] -->|demo| FS[fake Stripe] --> ST
    B -->|Server Action| SA[services, Drizzle] --> PG[(PGlite)]
    QB -.every write, mirrored.-> PG
```

## Trade-offs

- **In-memory vs local Supabase:** zero infra and full determinism, at the cost of hand-writing the RPC handlers the demo journey uses. Direct table ops (the majority, including sign/vote inserts) are free via the generic builder.
- **Handler drift:** handler logic can drift from the real SQL. Accepted; drift that matters shows up in eyeballing. See tech-debt.
- **Coverage scan blind spot:** only static `.rpc("literal")` names are caught. Dynamic rpc names are not used today.
- **Two client seams, not one.** The server store and the browser auth client are separate boundaries: OAuth/OTP never reach the server store, they run through `frontendAuthService`'s browser client. So there are two swaps - the server factories (`backendAuthService`) and the browser client (`frontendAuthService`). They meet at the demo access_token: the browser encodes the user into it, the server's `auth.getUser` decodes it, so `deep_login_x/email` re-validate the identity server-side exactly as in prod. Requires `NEXT_PUBLIC_DEMO_MODE=1` (browser-visible) alongside `DEMO_MODE=1`.
- **Auth coverage:** X + Google OAuth (canned, no redirect) and email OTP (theater: any 6-digit code) are in scope. Wallet/Dynamic web3 login is not.
- **Admin is out of scope by decision.** The `/admin` dashboard is an internal ops tool, not a demo surface; it is `@dlogos.xyz`-gated and its core tabs lean on the LLM/ops-runner/Resend boundaries. Unlock later (a `@dlogos.xyz` demo-admin login + per-tab fixtures) only if a demo needs it. See `OUT_OF_DEMO_SCOPE.boundaries.admin`.
- **Storage is a scoped fail-closed exception:** uploads/getPublicUrl succeed benignly (nothing persisted) because the nomination page eagerly uploads share-card images on every load and a throwing storage meant a 500 per page view. Everything else on `.storage` still throws.
- **Embeds are recursive** through the relations map, with column-name relations (`profile_id(...)`), `!fk` column hints and `!<table>_<col>_fkey` constraint-name hints - all three postgrest forms appear in real routes. The original one-level-only plan assumption did not survive contact with the signatures/videos routes.
- **Fixture edits need a server restart** - the store seeds once per process on globalThis; hot reload swaps code but never re-seeds data.
- **The mirror is one way.** A write through the fake reaches PGlite; a Drizzle write (a vote from a Server Action) does not reach the store, so a route that still reads through the fake (the signatures GET) does not see it. Assert on what the page reads. No triggers run in either database but PGlite's `profiles_auto_slug` (a profile a sign-in creates gets its slug, so its page and the Profile tab work): a trigger-filled column (`nomination_shares.nominee_profile_id`) stays empty, so a share never moves the page's share count.

## Extending (the discipline)

The authoritative checklist lives in [playbook.md](playbook.md) ("keep demo mode working when you touch data"). Short form: new table -> fixture file (+ relations entry if embedded); no new `.rpc()` (the coverage test fails on any; a read or write is a Drizzle service on PGlite); new external boundary -> flag-gated fake or fail-closed guard; before PR run your feature under `DEMO_STRICT=1`.

## Runbook

**Start:**
```powershell
# PowerShell (bash: prefix the vars). Values from .env.demo.example;
# an existing .env.local with real creds is fine - the seam keeps them unused.
# NEXT_PUBLIC_DEMO_MODE is required for the browser-auth seam (OAuth/OTP).
$env:DEMO_MODE="1"; $env:NEXT_PUBLIC_DEMO_MODE="1"; $env:DLOGOS_USER_COOKIE_SECRET="demo-cookie-secret"; npm run dev
```
Demo tour: `/` (home) -> `/podcasts/the-joe-rogan-experience/guests/john-carmack-d3a001` (rich nomination: vote, upvote topics, share, boost) -> `/podcasts/acquired/guests/jensen-huang-d3a004` (sparse + X-less) -> `/podcasts/bankless/guests/vitalik-buterin-d3a005` (hidden: a 404 for a visitor or a fan, the page for an admin, e.g. any `@dlogos.xyz` email code).

**Catalyst tour** ([catalyst-claim.md](../../routes/catalyst-claim.md)): start with `NEXT_PUBLIC_DEMO_X_HANDLE=noraquinn` and
`NEXT_PUBLIC_DEMO_X_NAME="Nora Quinn"` (the X account "Continue with X" signs in as; the callback writes the X
name onto the profile, so set the one it has). `/c/noraquinn?claim` -> "Champion this conversation" -> her own page;
`/c/ellisward` (championing, 12 votes through his link); "Championed by" on
`/podcasts/lex-fridman-podcast/guests/sam-altman-d3a002`. Unset, the demo X account is a fresh `demo_fan`.

**Reset to fixture baseline** (no restart): `POST /api/dev/reset` (route 404s outside demo mode).

**Strict mode** (agents/CI): add `DEMO_STRICT=1` - un-fixtured table reads throw instead of warn+empty, so gaps fail loudly.

**Verify the whole journey:** with a strict server running,
`node mocks/demo/verify/full-flow.mjs` (`DEMO_BASE_URL` for a port other than 3000) - drives the App Router journey headlessly: the nomination page, a vote through the nominate flow's Shape (email-code sign-up), the already-voted answer, a topic upvote, a Copy link share, a $25 boost from `/nominate/boost` (its embedded checkout through the fake Stripe.js), the sparse page, an X sign-in and the reset. Each step is asserted on the Server Action's envelope, the page's live vote count or the boost summary; screenshots to `mocks/demo/verify/shots/`; exits non-zero on any failure or any unmocked / error-boundary / 5xx leak. Not wired into CI (needs a dev-server boot; team decision pending).

**Gotchas:** fixture EDITS need a server restart (store seeds once per process; `reset` restores data, not code). The boost step's embedded Checkout is the fake Stripe.js's: it fetches the session through the step's action (the server fake marks the boost paid at create) and draws a demo frame whose **Pay (demo)** completes the step. Card forms (the pledge step, `/pledges/[id]/*`) draw a demo frame and refuse the card with a message: the server fake has no SetupIntents. Storage URLs are `https://demo.invalid/...` (https, so `next/image` accepts them; they never load). Known benign console noise: PostHog dummy-token warn, favicon 404s, one SVG hydration warn (pre-existing).

**Extend:** see the checklist in [playbook.md](playbook.md) ("keep demo mode working when you touch data") and `mocks/demo/OUT_OF_DEMO_SCOPE.ts` for what is deliberately not covered.

## Running the demo on Vercel (preview URL)

You can host demo mode as a shared preview URL (great for a link to send around, and
as the capture target for the UI/UX sweep). Two things to know first:

1. **The env vars must be set on the Vercel deployment.** A normal preview build of this
   branch runs in NORMAL mode (real backend) - the flags are not set on Vercel. Set
   `DEMO_MODE=1`, `NEXT_PUBLIC_DEMO_MODE=1`, `DLOGOS_USER_COOKIE_SECRET`, and dummy
   `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY` in the Vercel **Preview** environment scoped to a
   dedicated branch (e.g. `demo`). `NEXT_PUBLIC_DEMO_MODE` is inlined at **build** time, so
   it must be present when Vercel builds - a runtime-only var won't flip the browser seam.
   Keep it branch-scoped so develop/main previews stay normal.
2. **Serverless statefulness caveat.** The store is an in-memory Map on `globalThis`, per
   process. On Vercel each serverless instance is separate and ephemeral:
   - **Reads / page rendering: perfect.** Every instance seeds the *same* fixtures, so all
     pages render identically. This is all a visual UI sweep or a clickable read-only demo
     needs.
   - **Interactive writes (sign / vote / boost): unreliable.** A write mutates one
     instance's store; a later request may hit a different instance (fresh fixtures) or a
     cold start (re-seeded), so the change may not persist or reflect back. Fine for
     "click around and look", not for demoing live, persistent interactions.

   If persistent interactions on Vercel are needed, either run demo mode as a single
   long-lived process (a small always-on Node host, not serverless) or back the store with
   a shared KV (Vercel KV / Upstash) - a real change that trades away "zero infra". For the
   UI/UX sweep and most demos, read-only-on-serverless is enough; local `npm run dev` (one
   process) gives full interactivity.

## Feedback & improvements

Lessons from the build (full detail in the phase files until the plan dir is deleted;
debts tracked under "Demo mode" in `docs/tech-debt.md`):

- **The fail-closed ledger corrected itself three times.** RPCs guessed as off-journey
  (`get_user_list`, `link_anonymous_nominations_to_signature`, `get_nomination_counts_v2`)
  fired during real flows and the loud throw forced the right decision each time. Trust
  the mechanism over the guess.
- **The bypass list caught a real leak.** `topics/recommendations` built its own
  supabase client AND called OpenAI with write-back; it fired mid-journey and could
  have touched the real DB in demo mode. Converted to the factories + demo guard.
  Six bypass sites remain (see tech-debt) - any that fires in demo is a hermeticity hole.
- **Column-name truth matters:** fixtures must mirror real schema exactly
  (`asset_url` not `url`); invented columns crash real components.
- **Postgrest surface is wider than expected:** three embed forms + recursive nesting
  + constraint-name hints, all in live routes. The builder now covers them.
- **Improvement candidates:** staging-snapshot fixture importer; convert the remaining
  Stripe/createClient bypasses; wire `full-flow.mjs` into CI if the team accepts the
  dev-server-boot cost.
