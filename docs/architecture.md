# dLogos architecture

**Status: adopted 2026-10-09, rolling out page by page.** The human summary of how the web
app is built and why. The rules are in [CLAUDE.md](../CLAUDE.md) §3; the how-to is in
[playbooks/](playbooks); what is owed is in each feature's and route's tech-debt section.

## What we are optimising for

Fans arrive from a shared link on a phone, read a nomination, vote and share. So the page has
to arrive instantly, read correctly to search engines and AI crawlers, and cost little to
serve when one nomination goes viral. Everything below follows from that.

## Design pillars

1. **Static shell first.** Every page is a prerendered shell on the CDN (frame, section boxes,
   skeletons, and everything cacheable). Per-request data streams into it behind skeletons
   shaped like the content. Navigation is instant because the shell is prefetched once per
   route.
2. **One data path.** Business logic lives in `services/` as plain async functions over
   Postgres (Drizzle, generated schema). The same function serves the first render, the
   Server Action that pages or sorts, the mutation and any API route that must remain. No new
   RPCs, no client data libraries.
3. **Cache by tier, refresh by time.** Each component declares a tier: static, deploy, entity,
   content (all cached), or live and viewer (never cached). Nothing is invalidated; cached
   tiers refresh every five minutes, so a vote never re-renders a page for everyone.
4. **Server Components by default.** Client code is a few leaves (form inputs, effects, one
   delegated click listener) plus islands loaded on intent.
5. **Side effects never block an action.** Analytics, notifications and share-card drawing
   run after the response, best-effort. Analytics wraps the service call; it is never written
   into it.
6. **One source of truth per concept.** One section registry per page type, one link
   primitive, one envelope, one tier registry, one event registry.
7. **Docs carry the knowledge; code stays self-explanatory.** Architecture for humans,
   playbooks for agents, tech debt ranked by severity.

## How a request flows

```mermaid
flowchart LR
  subgraph Browser
    L[Link in viewport] -->|prefetch once per route| SH
    T[Tap] --> SH[App Shell from CDN<br/>frame + skeletons]
  end
  SH --> SP{Saved page<br/>for this URL?}
  SP -- yes, < 5 min --> CDN[CDN: hero + content in place]
  SP -- no / stale --> FN[Function renders<br/>and saves in background]
  CDN --> H[Live and viewer holes stream in the same response]
  FN --> H
  H --> SVC[services/* via Drizzle]
  SVC --> PG[(Postgres via pooler)]
  A[Server Action] --> SVC
  A -. after() .-> PH[PostHog, share cards, notifications]
```

## The pieces

| Piece | Where | Owns |
|---|---|---|
| Pages | `app/(app)/<route>/`, `app/(standalone)/<route>/` | the shell, the section registry, loaders, actions |
| Shared UI | `app/_shared/` | sections, islands and primitives used by two or more routes |
| Design system | `components/ui/` | shadcn primitives; the only `components/` import allowed in `app/` |
| Services | `services/<feature>/` | business logic, queries, transactions, the response envelope |
| Database | Supabase Postgres, `supabase/migrations/` | schema (SQL migrations only), RLS, the pledge SQL functions pg_cron and the drainer still call (the app calls no RPC) |
| API routes | `app/api/` route handlers | callers that cannot use a Server Action; shrinking |
| Admin Hub | the hub island on the App Router pages (`components/admin/hub`) | per-page admin tools |
| Waiting to be ported | `legacy/to-port/` | `/admin`, the Pages prototypes and the API routes they call: needed, offline (404) until ported; its README lists them |
| Retired Pages code | `legacy/pages-router/` | kept for reference and recovery; never built, linted, tested or imported |
| Backend services | `ops-runner/`, `worker/` | seeding, admin jobs, the episode pipeline |

## The principles the playbooks enforce

| Principle | Playbook |
|---|---|
| Nothing awaited above the first Suspense; one read wave; first page only; skeleton for every boundary; no `loading.tsx` | [page](playbooks/page.md) |
| Crawlers read cached tiers in place; AI crawlers are HTML-limited bots; soft 404 accepted, except profile addresses (proxy check) | [page](playbooks/page.md) §10 |
| Tiers, profiles, saved pages via one `generateStaticParams` slug; no invalidation; static app shell with a layout hint cookie | [caching](playbooks/caching.md) |
| One list parameter shape; subject not page; redaction in the projection; Drizzle over the pooler; generated schema with a CI check | [services](playbooks/services.md) |
| Actions parse, authorize, call the service, return the envelope; optimistic UI; analytics as a wrapper | [actions](playbooks/actions.md) |
| One guideline in one doc; labelled, ranked tech debt; docs updated in the same PR; learnings proposed before they are written; architecture decisions reviewed before code; one plan and report format | [docs](playbooks/docs.md) |

## Trade-offs we accepted

- **Five-minute freshness for everyone but the actor.** Admin edits and other fans' activity
  appear within five minutes. In exchange, a viral page costs one render per five minutes,
  not one per vote.
- **Soft 404s for browsers.** A missing page streams as 200 + `noindex` to browsers and
  Googlebot; link-preview and AI crawlers get a real 404. A proxy check would put a database
  read in front of the CDN on every request. The exceptions are the username catch-all
  (`/<anything>` is a profile address) and `/d/<alias>`: the proxy checks them, memoized per
  instance, so a typo or scanner URL is a real 404 for everyone.
- **Nothing ahead of the CDN for every page.** `proxy.ts` is matched only to the routes whose
  check needs it (the pitch/vision gate, podcastshaper.com, the two 404s above); a signed-in `/`
  and the preview wall are decided by the pages. Costs ≈190 ms before the shell and again before
  the resume wherever it runs.
- **A direct database connection.** Drizzle gives typed SQL and transactions in TypeScript,
  at the cost of a small pooler pool per instance (the app's connections ask for a 15 s statement
  timeout, which the transaction pooler does not apply: a role setting is owed; a least-privilege role is optional defense in depth, not needed for correctness), and a PGlite path for demo mode.
- **Money on Drizzle, proven against the SQL.** The pledge engine (`services/pledges`,
  `services/boosts`) calls no RPC: each money function mirrors the SQL it replaced step for step
  (one charge claim under `FOR UPDATE`, refusals as values) and is parity-tested against it on PGlite.
  Only the Stripe webhook stays HTTP; the engine's remaining supabase-js steps move one at a time.
- **Progressive migration.** Pages and features move to this architecture one PR at a time;
  the old shape coexists, documented in each route's doc.

## Strengths and weaknesses

**Strengths.** Instant navigation and first paint from the CDN; database load follows the
refresh rate, not traffic; one place to change any piece of business logic; crawlers read real
content; a small client bundle.

**Weaknesses.** Counts on cached pages lag up to five minutes; the first visit to a URL after
a deploy is uncached; Drizzle and PGlite are new to the codebase; the bot behaviour was
verified on `next start` and still needs a Vercel preview check; `/admin` and the Pages
prototypes are offline until ported (`legacy/to-port/`); the pledge engine's remaining
supabase-js steps (draft, consent, receipts, the webhook) keep an older pattern alive; the retired Pages code in `legacy/` drifts from the code it imports and is a reference,
not a switch back.

## Further reading

- [docs/README.md](README.md): the index of every doc.
- [archive/2026-10-app-router-docs/](archive/2026-10-app-router-docs): the migration-era
  playbooks, measurements and decision records this architecture was distilled from.
