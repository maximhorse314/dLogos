# Phase 6: Boost with fake Stripe

Status: Done. Headless-verified in DEMO_STRICT with zero api errors: summary $125/2 boosts -> hosted boost-checkout POST 200 (pending row inserted, fake session cs_demo_N confirms it paid at create) -> returned url IS the success URL -> following it opens the "Rally your friends" modal with a boost-aware share message and rendered share card -> summary $150/3 boosts -> reset -> $125/2. getStripe() lazy factory landed in lib/pledging/stripe.ts (all 8 importers are server-only API routes, so the type-only import safely became a value import); ONLY boost-checkout was converted - the other 7 module-level new Stripe() routes (webhook, pledge, pledge-status, retry, refund, charge-later, debate-stake) are logged for tech-debt in the getStripe doc comment and stay out of scope. Existing pledge/boost suites untouched-green (7 suites, 27 tests). Embedded chip-in ledgered as unfakeable (mounts Stripe's own iframe from client_secret); demo boosts via the hosted guest-page card. Bonus: get_nomination_counts_v2 fired on the boost-return page (other-nominations module) and got a real handler - its old ledger reason ("outside core journey") was wrong.
Depends on: Phase 4 (nomination interactions), independent of Phase 5.

## Goal

The boost flow completes in demo mode with no Stripe keys: pick amount, "checkout", land back on the page with the boosted banner, boost summary numbers updated.

## The one refactor this phase is allowed

`pages/api/v2/podcasts/[id]/boost-checkout.ts:15` constructs Stripe at MODULE level (`new Stripe(process.env.STRIPE_SECRET_KEY!)`), which crashes the route on import when the key is a dummy. Fix properly, not with a demo hack:

- Add `getStripe()` lazy factory in `lib/pledging/stripe.ts` (the file already owns `STRIPE_API_VERSION`). In demo mode it returns the fake from `mocks/demo/boundaries/stripe.ts`; otherwise it constructs the real client once (module-level singleton behavior preserved).
- Convert boost-checkout.ts (and, only if trivially co-located, other module-level `new Stripe` call sites in the pledge paths; otherwise log them to tech-debt) to call `getStripe()`.
- This makes Stripe a proper boundary seam per the architecture, the same status as Supabase.

## Fake Stripe surface (mocks/demo/boundaries/stripe.ts)

Only what boost-checkout uses, Proxy-throws on the rest:
- `checkout.sessions.create(params)` -> `{ id: "cs_demo_<n>", url: "<success_url with session_id substituted>", client_secret: "cs_demo_secret_<n>" }` supporting both hosted (url) and embedded (client_secret) branches of the route.
- On create, mark the boost row confirmed in the store immediately (demo-grade shortcut; the real system confirms via webhook, which is dead in demo). The boost record the route writes before checkout (`boost_id` in its response) gets its status flipped so `get_nomination_boost_summary` picks it up on return.
- Stripe webhooks route: OUT_OF_DEMO_SCOPE ("boundary: stripe-webhook, demo confirms at create").

## Steps

1. `getStripe()` refactor with flag guard, non-demo behavior byte-identical (existing pledge tests must stay green untouched).
2. Fake surface + store write.
3. Fixtures: whatever boost/pledge table the route writes (verify actual table names from the route, likely a boosts/pledge-events pair), plus 2-3 pre-existing confirmed boosts so the summary section renders non-empty before the user boosts.
4. Browser run: boost from the nomination page card, both the hosted-redirect return (`?boosted=1`) and, if the engage-modal embedded variant is on the demo path, the embedded branch.

## Verification gate

- `DEMO_MODE=1`: complete boost -> land back with success state -> boost summary/banner reflects the new amount; reset clears it.
- Demo off: `npm test` green including existing pledge/boost tests, proving the lazy-factory refactor changed nothing real. This is the riskiest diff of the whole plan for prod code; keep it surgical and give it its own PR.
- `npx tsc --noEmit`, `npm run build` clean.

## Out of scope

Full pledge flow (create_pledge RPC, disbursements, consent), refunds, admin pledge screens. All stay OUT_OF_DEMO_SCOPE with reasons.
