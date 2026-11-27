# Tech debt: API routes

Format and severity: [../../playbooks/docs.md](../../playbooks/docs.md) §3.

## [S3][dx] castVoteAction's `needs_review` failure carries data (2026-10-15)

What: a web pick that matches profiles already on dLogos answers `{ success: false, error: "needs_review",
data: { existing } }` so the step can offer "Use their profile"; every other failure carries no `data`. Fix: fold
it into the full-envelope response types when they land (playbook, "every App Router route and Server Action
returns the full envelope"). Files: `app/_shared/votes/actions.ts`.

## [S2][contract] Most `app/api` routes miss the full envelope (2026-10-15)

What: the MUST rule (api playbook, "every App Router route and Server Action returns the full
envelope") requires `{success, data, message, error}` on every path with a user-facing `message` on
every failure and write. The PR 15 preview check found most served routes answer `{success, data}`
on success and `{success, error}` on failure, as on `main`; `successResponse` / `errorResponse`
(`utils/apiHelpers.ts`) drop `message` and `error` when not given, and `kols?limit=abc` puts a raw
Zod issue dump in `error`. Fix: the helpers always emit all four keys (null when empty), each route
supplies its `message`, and a contract-battery check fails a response missing a key or a failure
without a `message`. Whoever takes this debt first defines the response types (the shared TypeScript
types for a route's and an action's result, success and failure, read and write) and then
solidifies the draft section in the api playbook into the MUST rule (and CLAUDE.md rule 14). The
engineer has a fix coming (2026-10-15): start from it. Conforming today: `partner/*`, `pledge-leaderboard`,
`web-people`, `generate-jwt`, `sync-watched`'s key path.

## [S3][test] The jest contract battery cannot run a route that reads Postgres (2026-10-16)

What: the battery (`app/api/__tests__/contract/battery.ts`) runs both contracts on the demo store
under jest, which cannot load PGlite; with the Supabase twins gone (Drizzle only, 2026-10-16) the
catalysts route and the blog by-slug route left it, with their oracles (by-slug retired to `legacy/app-router/` on 2026-10-16). Their GETs are pinned on
PGlite (`services/__tests__/pglite/{nominationCatalysts,blogBySlugRoute}.pglite.ts`); their other
methods, CORS and bot cases are no longer compared. Fix: a PGlite variant of the battery (Node's
test runner, like `npm run test:pglite`). Files: `app/api/__tests__/contract/`.

## [S3][test] The contract battery's network cut misses SDKs with their own HTTP stack (2026-10-15)

What: `contractEnvironment` (`app/api/__tests__/contract/battery.ts`) replaces `global.fetch` only.
The Apify client (`services/apify.ts`) sends its own requests, so a seeded catalyst with an unscraped
X link reached Apify's real host from jest (a 402, logged after the suite). The catalysts case now
stubs `@/services/apify` in `nominations.test.ts`. Fix: block outbound sockets for the whole battery
(e.g. `nock.disableNetConnect()` or an `http`/`https` request guard) so any SDK fails the same on
both sides.

## [S3][routing] Four retired profile URLs answer 404 through the live profile route (2026-10-15)

What: `/api/v2/profiles/{claim,recent-dialogues,add-fans,count}` are retired (handlers in
`legacy/pages-router/api/v2/profiles/` and `legacy/to-port/api/v2/profiles/`), but the served
`app/api/v2/profiles/[username]` catches them as usernames: JSON 404 "Profile not found", or that
profile's public data if a profile ever took one of those slugs. Fix if it matters: reserve the
four names in the profile slug rules.

## [S3][cleanup] Route handlers whose only callers are parked pages (2026-10-12)

What: PR 16 moved the last App Router callers of 20 `app/api` routes to Server Actions (the route ledger lists them
`pages-only`: `activity`, `autoseed`, `batch-vote-status`, the campaign vote and list, `embedded-media/submit`,
the transcript, the inviter, the favourites lists, `spin/pool`, `spin/scope`, `swipe/deck`, `topics/[id]/votes`,
and earlier ones the ledger had miscounted from rate-limit keys). They exist only for `legacy/pages-router/pages/**`. Fix:
when the parked pages are deleted, mark each `DEPRECATED` (rule 14) and remove it in its own PR.

