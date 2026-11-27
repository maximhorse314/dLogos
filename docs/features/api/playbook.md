# Playbook: API routes and the response envelope

API routes are App Router route handlers under `app/api/`; there is no Pages Router (since
2026-10-13). The routes only `/admin` and the Pages prototypes call wait, unserved, in
`legacy/to-port/api/` until they are ported; the retired ones are kept, unserved, in
`legacy/pages-router/api/`. Each CRUD one is replaced by a
service + Server Action (CLAUDE.md §3 rule 14). This playbook owns the envelope, the security
wrappers, route handlers, test placement and the deprecation ledger. Services: [../../playbooks/services.md](../../playbooks/services.md).
A route exists only when nothing else can work (an outside caller or an HTTP-only need) and
stays thin: parse, authorize, call the service, return the envelope; its URL and contract never
change for external callers ([services.md §0](../../playbooks/services.md#0-services-own-the-business-logic)).
Every route and its status: [route-ledger.md](route-ledger.md).
Actions return the same envelope: [../../playbooks/actions.md](../../playbooks/actions.md).

## API Response Format

### MUST FOLLOW: the standard response envelope (going forward)

Every API endpoint — and every client that calls one — communicates through this
single envelope. It is the contract: the client can rely on these fields being
present and meaning the same thing on every route, in both success and failure.

```json
{
  "success": true | false,
  "data": {...} | null,
  "message": "human-readable, user-facing text",
  "error": null | "developer-facing technical detail"
}
```

Field semantics — each field has exactly one job; do not overload them:

- **`success`** — the single source of truth for whether the request succeeded. Clients
  branch on this, never on the presence/absence of `data`.
- **`data`** — the clean payload, and nothing else. No status flags, no human strings, no
  error info mixed in. Shape it so the client can consume it directly. `null`/omitted on failure.
- **`message`** — a **user-facing** string the client can display verbatim (toast, banner,
  inline feedback) for the action the user just took. Populate it in **both** the success
  case ("Nomination submitted") and the failure case ("Couldn't submit your nomination —
  please try again"). It is written for an end user, not a developer.
- **`error`** — a **developer-facing** technical detail (a stable error code or a short,
  sanitized reason) for the client to branch on or log. It is **not** what you show the user —
  that's `message`. `null` on success. **Security:** `error` crosses the network, so it must
  **never leak internals** — no stack traces, raw DB/driver errors, SQL, secrets, tokens,
  internal hostnames/paths, or unsanitized exception messages. Log the full detail server-side
  (or in the worker's `background_jobs` record); return only a safe code/summary. When unsure,
  return a generic code and keep the specifics in the logs.

### Action feedback & no silent failures (MUST FOLLOW)

- **Every user-initiated action gets feedback.** Any endpoint backing a user action (submit,
  vote, save, delete, …) returns a `message` so the client can confirm success or explain
  failure. The client must surface it — never leave the user guessing whether their action
  worked.
- **No silent failures.** Never swallow an error, return `success: true` on a partial/failed
  operation, or send an empty failure with no `message`. Every failure path sets
  `success: false`, a user-facing `message`, and a developer-facing `error`. A caught
  exception that isn't surfaced to the user (or, for background work, logged + status-tracked)
  is a bug.

### The envelope is built at one boundary

Services throw `AppError` (registry `lib/errors/registry.ts`: code → status + default message). A
Server Action or a kept route has one `catch`: `ok(reply)` on success, `toEnvelope(e)` /
`toResponse(e)` on failure (`lib/guard/envelope.ts`). The result is `Envelope<T>` (`types/api.ts`):
all four keys on every path, `error` a registry code, `message` the sentence `effects` or `guard`
chose (else the code's default). Unexpected errors are reported (`reportError`) and answered
`internal`; internals never leave the server. `successResponse` / `errorResponse`, `withApiSecurity`
and `ServiceResult` are legacy: kept working for the routes and actions not yet converted.

### Kept routes: `guardRequest` + `callService` + `toResponse`

A route that stays (an outside caller, a webhook, an HTTP-only need) is written natively; its URL
and contract do not change:

**An outside caller's contract never changes, strictly** (the orchestrator's `product/*`, the partner
API, `external/upload-votes`, the Stripe/Mux/n8n webhooks, the blog agent, crawlers, cron): the URL, the
methods, the auth header, the request shape, every status, the response body (envelope or not, field
names, error codes and messages) and every id or value derived for it (e.g. the orchestrator's page ids)
stay exactly as they were. When the code behind a route changes (a service, a key such as profile id
instead of X handle), the route maps the new result back to the old shape at its boundary, never by
bending the service. Each such mapping is an outside-contract exception: a comment at the mapping, a
row in its feature doc, and a `docs/tech-debt.md` entry naming the caller change that would retire it.
Never make a change that requires updating an outside caller; that is the engineer's call, made
separately. Pin the old replies in the route's jest test.

```ts
const CONFIG = { schema: Query, methods: ["GET"], cors: "public", limit: { key: "/api/v2/things", max: 60 } } as const;
export const OPTIONS = (request: Request) => preflight(request, CONFIG);
export async function GET(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, CONFIG);   // method → limit → origin → bot → auth → schema
    const reply = await callService(listThings, input, (r) => (r.ok ? { data: project(r.data) } : {}));
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
```

- `guardRequest` adds the HTTP steps to `guard` (`lib/guard/guard.ts`): `methods` (`method_not_allowed`),
  `cors` (allow-listed origins with credentials; `"public"` answers `*` to GET), `origin` and `bots`
  (default on; the same checks as `withApiSecurity`, `lib/guard/http.ts`), `auth` (`apiKey: { header, env }`
  for server-to-server callers; `admin`/`fanToken` read `Authorization: Bearer`), then the schema over the
  query (GET, HEAD, DELETE) or the JSON body, or `raw` (route params merged in).
- Rate limits share one store with the actions (`lib/rateLimit/store.ts`): key a route's limit by its
  path so a fan has one budget across both doors.
- `toResponse` sends the envelope with the registry's status (200 on success unless `init.status`).

### Services (`services/`)

Business logic lives in a service and is called in process, never over HTTP to our own `/api/v2/*`
(the fetch carries the server's IP, so every viewer shares one rate-limit bucket):
[services.md](../../playbooks/services.md).

## Route handlers

**A route names a person by slug (path, query) or profile id (body)**, never by X handle or
`username` (CLAUDE.md §3 rule 17). The existing `[xHandle]`, `[handle]` and `[username]` segments
(`podcasts/[id]/nominations/[xHandle]/**`, `guests/[xHandle]`, `speakers/[xHandle]`,
`product/nominations/[slug]/[handle]`, `profiles/[username]`) are debt: they still accept a handle
([audit](../people-identity/audit.md) Table 1); a new route never does.

A route is `app/api/<same path>/route.ts`. The helpers live in `lib/api/route` and reproduce the Pages API runtime's contract exactly,
so a moved route answers byte for byte as before (status, body, `Content-Type`, `ETag`/304, CORS,
`Cache-Control`, `Set-Cookie`, the plain-text 400/413/500):

- **No moved Pages handler is left** (the last, `PUT /api/v2/profiles`, went to `legacy/app-router` on
  2026-10-16, and the `pagesRoute` adapter with it): every route handler is native.
- **A native handler** is written with `guardRequest` (above). The older native helper is
  `routeHandler(fn)`: the body is parsed first with the Pages rules
  (`readApiBody`), `fn(request, body)` returns a `Response`, an uncaught error is the plain-text 500.
  Reply with `jsonResponse(request, body, { status, headers })` (= `res.json`),
  `sendResponse(request, text, …)` (= `res.send`) or `serviceResultResponse(request, result)`
  (= `sendServiceResult`); the envelope bodies still come from `successResponse`/`errorResponse`.
  Security is `routeSecurity(request, config)` / `routePublicRead(request, config)`: the same
  `withApiSecurity` code, the same `<ip>:<path>` rate-limit buckets; it returns either
  `{ response }` (the rejection, return it) or the auth result plus `headers` (CORS, refreshed
  identity cookie) to pass to the reply.
- **Webhooks** verify the signature over the exact bytes: `readRawBody(request)`, or `micro`'s
  `buffer(req)` in a moved handler with `bodyParser: false` (the adapter streams the request's own
  bytes). formidable uploads work the same way.
- **Traps.** Read the request (body, headers, params) before any `try`: under Cache Components a
  `GET` handler is prerendered until it touches the request, and a caught request access would be
  saved as a static reply. A handler that returns without answering stalls, as it did on Pages.
  Route handlers have no body-size limit of their own: `readApiBody` enforces the
  Pages limit (1mb, or the handler's `sizeLimit`).
- **Contract tests.** `__tests__/helpers/apiRoute.ts` runs a request through Next's own Pages API
  runtime and through the route handler (`compareContracts`), and drives an existing
  `handler(req, res)` test against the route (`routeAsPagesHandler`). Every moved route is in the
  battery of `app/api/__tests__/contract/*.test.ts` (demo backend, network cut): reads, writes,
  invalid bodies, auth failures, every method, the CORS preflight and a bot, old reply = new reply.
  A natively rewritten route keeps its old handler in `contract/pagesOracles/` as the oracle,
  unless it reads Postgres: jest cannot load PGlite, so such a route keeps only its HTTP-only
  cases in jest (method, auth, failed read) and its reads are checked on PGlite
  (`npm run test:pglite`) through its service.
  Route tests run in the node environment (`/** @jest-environment node */`).

### Test placement

A route handler's tests go in `__tests__/app/api/<same path>/<name>.test.ts` and import through the
`@/` alias (a test file under `app/api` beside `route.ts` is fine for Next, but keep one place).
A port from `legacy/to-port/` brings that route's tests back from `legacy/to-port/__tests__/`.

### Type placement

- **Owned by a single service / component / feature** — co-located in that unit
  (`<feature>/types.ts`, or the top of the file). This is the default.
- **Domain-entity interfaces reused across the app** — `interfaces/`.
- **Cross-cutting type aliases and unions, the API envelope, UI types** — `types/`.
- **Runtime validation schemas** — `schemas/` (Zod); app-only schemas are flat files.

A given shape is defined once and imported; layers (API route, client, UI) share
one definition rather than re-declaring it.

## Deprecation ledger

The ledger is [route-ledger.md](route-ledger.md): every route, its router, its callers and its
status (`app`, `keep`, `to-port`, `legacy-only`, `deprecated`), generated by
`npm run routes:ledger` (`-- --legacy` lists the unserved routes in `legacy/` too).

**A route only `legacy/` calls** (`to-port`: its callers wait in `legacy/to-port/`; `legacy-only`:
only the retired code calls it) has no live caller: check the outside callers (Stripe and Mux
webhooks, cron, Supabase functions and migrations, ops-runner, worker, emails and share links, the
blog skill, the Admin Hub island), then move its `handler.ts` (already a Pages route file) to
`legacy/to-port/api/<path>.ts` or `legacy/pages-router/api/<path>.ts` and drop its `route.ts`. A
route with a possible outside caller stays served and is raised with the engineer. A route an
App Router route handler served (`app/api/<path>/{route,handler}.ts`) and a Server Action replaced
goes to `legacy/app-router/api/<path>/` with its HTTP tests (`legacy/app-router/__tests__/`), its
service cases moved to the service's tests (2026-10-16: the five money routes the pages called,
[pledging drizzle-migration.md](../pledging/drizzle-migration.md) §5).

The Admin Hub on App Router pages calls no route: its custom images go straight to Storage through
a signed upload its Server Actions mint and confirm (`services/uploads`; the multipart
`/api/v2/admin/hub/uploads/[slot]` retired to `legacy/app-router/` on 2026-10-16).
Every other hub read and write is a Server Action (`app/_shared/admin/{hub,milestone,seeding}Actions.ts`)
over its feature service; the 18 admin routes PR 18 had moved verbatim to `app/api` were retired to
`legacy/pages-router/api/v2/admin/` on 2026-10-15.

A CRUD route is never moved to `app/`: it is replaced by a service plus a Server Action and its
callers repointed. At zero callers it becomes `deprecated`: the file gets
`// DEPRECATED (architecture v2, <date>): <replacement or reason>. Do not use from app/. See
docs/features/api/route-ledger.md.` as its first line, it stays, and it is deleted later in its
own PR ([services.md §0](../../playbooks/services.md#0-services-own-the-business-logic)).
Routes that must stay HTTP (`keep`: webhooks, ops-runner callbacks, the partner API, uploads,
external integrations) are `app/api` route handlers; for money that is the Stripe webhook only
([services.md](../../playbooks/services.md) §7).

When you repoint or add a call to a route, rerun `npm run routes:ledger` in the same PR. Moving
or replacing routes is its own PR series, never folded into a feature PR.
