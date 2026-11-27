# Phase 4: Interactions reflect back (sign, vote, topics, reset)

Status: Done. Headless-verified loop: reset -> baseline 12 -> full sign flow (Vote click -> shallow email auth -> engage Comment step w/ "Add your voice" -> Skip) -> 13 -> return visit shows already-signed amplify UI (dedup) -> share POST 201 -> topic vote POST 201 -> reset -> 12. Key corrections to this plan's assumptions: (1) the sign path is NOT a plain direct insert - the engage flow's deferred commit calls the create_nomination_signature RPC (via services/nomineeProfileService), so a handler was written (dedup on podcast+nominee+email/signer, is_new flag, trigger-style nominee_profile_id sync, invite codes via generate_nomination_invite_code); (2) sign requires the shallow-auth leg first, which needed only a dummy DLOGOS_USER_COOKIE_SECRET env (now in .env.demo.example) - the auth route itself runs fine on the fake; (3) topic votes needed zero work (direct insert through the generic builder). Also landed here: /api/dev/reset (demo-gated, 404 otherwise, jest-covered), topics/recommendations converted from raw createClient to the factory + demo guard on its OpenAI leg (it FIRED on the journey and could read/write real staging + call the real LLM with keys present in .env.local - verified staging unpolluted both directions afterward), episode/favorites tables added as known-empty fixtures. The background resend supporter-event task fails loudly on the ops-runner boundary without affecting the vote - the side-effects-never-block design working as intended. Driver gotcha for phase 7: the sign inputs carry NO type attribute, so CSS [type="text"] matches nothing - select by the el.type PROPERTY (defaults "text"); Playwright's actionability engine also refuses these inputs, use evaluate-based native setters.
Depends on: Phase 3 read path complete.

## Goal

The demo becomes alive: signing as an anonymous visitor adds a row, the count and supporters wall update, topic votes register, and an agent can reset the world to a known state between runs without restarting the server.

## Why this is mostly free

The sign/vote path is a DIRECT insert, not an RPC: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` does `.from("nomination_signatures").insert(...)` (plus profile upsert around line 402-509, service-role client at 507). The Phase 1 generic builder already handles insert/update/select, so this phase is mainly verifying the exact chains that route uses and patching builder gaps, not writing new machinery.

## Work items

1. Anonymous sign flow end to end in the browser: name + email, submit, expect new `nomination_signatures` row (with auto id/created_at from the builder), count-consuming RPC handlers pick it up automatically since they compute from the store.
   - The route also touches `profiles` (find-or-create by email/handle) and possibly `podcasts` metadata via service-role client; follow the throws.
   - Anonymous id: `utils/anonymousId.ts` localStorage UUID flows through the API; no server change expected, verify dedup logic (unique per signer per nominee) behaves on double-sign.
2. Topic vote + topic submit if the demo journey shows them (they are on-page): `pages/api/v2/topics/*` routes. Direct table ops expected; add `topic_votes`, `topic_comments` fixtures and relations. Any topic RPC that fires (`get_topic_by_id`, `get_topic_voters`) gets a handler or stays fail-closed if the UI path does not actually hit it.
3. Share + page-view counters so the numbers move during a demo:
   - `pages/api/v2/nomination-shares/index.ts` (POST on share action)
   - `pages/api/v2/nomination-page-views/index.ts` (POST on load)
   Both should be direct writes; their count RPCs from Phase 3 then read live data.
4. `pages/api/dev/reset.ts` (new): guarded by `isDemoMode()`, otherwise 404. Calls `store.reset()`. Returns the standard envelope. This is the agent's "new game" button.
5. Auth stays anon-first. If any interaction insists on a session (watch for 401s from `withApiSecurity` routes), prefer routing the demo through the public/anonymous path the real product supports rather than faking sessions. Canned deep-login is NOT this phase; add an OUT_OF_DEMO_SCOPE boundary entry "auth: anon-only for now".

## Verification gate

Manual in browser (`DEMO_MODE=1`):
- sign -> success UI, signature count +1, supporter appears on the wall
- double-sign same identity -> product's real dedup response, not a crash
- topic vote -> count +1 persists across a client-side refetch
- share click -> shares count +1
- `POST /api/dev/reset` -> counts back to fixture baseline without server restart
- full page reload after all of the above stays consistent (same store via globalThis across route bundles, this is the test that catches the singleton trap)

Automated:
- jest test for the reset route (demo on = resets, demo off = 404)
- builder gap fixes that this phase forced get engine tests
- `npm test`, `npx tsc --noEmit`, non-demo build all green

## Out of scope

Boost/Stripe (Phase 6), campaign interactions (Phase 5), video upload (Mux boundary, OUT_OF_DEMO_SCOPE with reason).
