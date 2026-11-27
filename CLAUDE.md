# dLogos

Fans shape podcast episodes: nominate guests, vote, propose topics and questions, pledge.
Next.js 16 App Router + Supabase + Tailwind on Vercel; `ops-runner/` and `worker/` deploy
separately.

**This file is a router.** Each rule is stated once, in a line or two, with the playbook that
holds the how. Find your playbook in §5 before you write code.

## 1. Every change follows the rules

Every change follows these rules and the playbooks, whatever it is: work on an existing
feature, a new or changed service, business logic, a new page, a component, an API route, a
migration.

- **Before you start:** name the routes and feature sets you touch and read the playbook for
  each area (§5, [docs/README.md](docs/README.md)) and their route or feature docs. Plan in the
  report format (§6) and wait for the engineer's confirmation.
- **Before you finish:** run the definition of done (§7). The build-enforced guards it lists
  (types, lint, tests, the structural tests) are the floor, not the whole rule.
- **In the same PR, every time:** the route or feature architecture doc the work changes; the
  playbook, if a rule's mechanics changed (§2); the tech debt: resolve the entries the work
  touches (piggyback) and log the new ones. A PR that changes behaviour without its docs is not
  done.
- **Test each piece** before you lay the next one on it.
- **Commit as you go,** without asking: each finished, passing part, and before a risky step.
  Never add a `Co-authored-by` (or any co-author or attribution) trailer to a commit. Pushing
  and opening PRs follow the task's instructions.
- **Parallel agents.** When the work splits into independent tasks (no overlapping files, no shared
  build state), first ask the engineer with exactly three numbered options: **1. Single agent**,
  **2. 2–4 agents** or **3. Max agents**; with no choice (no answer, or just "go" or an approved
  plan), use **2. 2–4 agents**. Each agent works in its own temporary git worktree and branch next
  to the main one, runs its own `npm ci` there (a `node_modules` junction breaks Turbopack), and
  has its own build, test server port and test shard (never a shared `.next` or port); one agent
  merges the branches and removes the worktrees. Agents in one worktree never build, commit or
  switch branches at the same time. [docs.md](docs/playbooks/docs.md) §4
- **Progressive migration.** Where the code you work in predates this architecture, do the task
  as asked, then offer a separate PR on the engineer's base branch that refactors only that
  subset to the playbooks. Never a drive-by rewrite inside the feature PR.
- **When rules conflict:** security → correctness and data integrity → the task's explicit
  requirements → this architecture and its playbooks → maintainability → simplicity →
  performance → developer convenience. Ask when the ambiguity changes behaviour, architecture,
  security or data; otherwise make the routine call and say so.
- **Principles.** The smallest correct solution: no speculative abstraction, dependency,
  infrastructure, optimisation or unrelated refactor. One source of truth per concept (schema,
  type, route, section id, config, contract, status): search before creating, extend what
  exists, extract shared code only after reuse is proven. Extend, don't modify: new behaviour is
  a new function, variant or version (`HeroV2`); delete the old one at zero callers. A registry
  plus one helper beats branching callers. No manual `useMemo` / `useCallback` / `memo` (the
  React Compiler is on). Code explains itself; comments are pointers
  ([docs.md](docs/playbooks/docs.md) §2). A dependency only when nothing installed can do the job.
- **Verify against the installed stack, not training data:** `node_modules/next/dist/docs/`, the
  installed `@supabase/*`, React and date-fns.
- **Safety.** No destructive or irreversible command without explicit confirmation (force-push,
  database reset or drop, migration deletion, history rewrite). Never weaken auth, RLS or
  validation. Never change the Staging or Production database directly
  ([deploy.md](deploy.md)). **Never change hosting or infrastructure settings as an agent**,
  preview or production: Vercel (function region, env vars, firewall, project settings), Supabase
  project settings, GitHub repo and Actions settings, the droplet. Measure under the current
  settings and say how they affect the result; recommend the change, and the engineer gets
  the lead's review and makes it by hand in the dashboard ([deploy.md](deploy.md)). Never log,
  print or commit secrets. Stay in scope; log unrelated
  debt instead of fixing it.

## 2. Learnings and decisions

- **A learning** (something measured or discovered that a playbook or doc should say): propose
  the exact doc change to the engineer and wait for their decision before you edit a playbook
  or rule; then update the playbook and the related docs in the same PR.
- **An architectural decision** (a new or changed rule, pattern, tier, boundary or dependency,
  or anything a playbook would change) ships in the same PR as its code, with the playbooks and
  docs updated; no separate docs-only PR. The PR body opens with an **Architecture review
  (the lead)** section (the change, why, the alternatives weighed, the playbook diff) and the PR
  requests `the lead` as reviewer (when the PR is opened from that account, GitHub cannot: add
  the `architecture-review` label instead). It does not merge without their explicit approval.

## 3. The architecture

App Router → Server Components, Server Actions, route handlers → `services/<feature>/` → Drizzle
→ Postgres (no RPC is called; supabase-js only for Auth and Storage, never `.from("<table>")`).
The human summary is [docs/architecture.md](docs/architecture.md). Non-negotiable:

1. **The App Router is the site and the only router.** Every page is in `app/` at its real path;
   converting a page is a full refactor, never a port. The Pages prototypes are offline until
   ported: they wait, unbuilt, in `legacy/to-port/` (the porting queue; its README lists each page
   and route) with the API routes they call. One exception: `/admin` is mounted unported
   (`app/(app)/admin/page.tsx` over `legacy/to-port/admin`), its API routes served by one-line
   stubs in `pages/api/**`, the only thing `pages/` may hold (to-port README, "/admin is
   mounted"). The retired Pages code is kept, unbuilt, in `legacy/pages-router/`. Nothing else
   imports either folder (`legacyBoundary.test.ts`, `noPagesRouterDeps.test.ts`, the ESLint
   `pagesRouter` guard).
   [page.md](docs/playbooks/page.md) §1, §15, §17
2. **Server Components by default;** `'use client'` only at leaves that need state, events or
   browser APIs. [page.md](docs/playbooks/page.md) §1, §7
3. **All business logic lives in `services/`,** written once and reused by pages, Server Actions,
   the routes that stay, ops-runner and the worker. A service is a sensible grouping of related logic
   (a feature and its data model; not too broad, not too narrow; never duplicated); a flow that needs
   another flow's behaviour calls that flow's function. **Extend before adding, never copy:** a new
   need extends the function that has it (a column, an optional param, a richer return); shared logic
   is extracted once two callers need it; one function, one use case. Services take `(db, input)`, return plain
   data, **throw `AppError`** (one code registry, `lib/errors`) and import no `next/*`, `react` or
   `@/app/**` (ESLint); a heavy SDK loads on use, never at a module's top level. **Core + variants:** one core function per business rule; thin exported
   variants fix the policy; a different operation is its own function, never a `mode` of the core.
   [services.md](docs/playbooks/services.md) §0–§1, §5
4. **Services query Postgres with Drizzle** over the generated schema; no new RPCs, views or
   indexes, except an index a measured production-scale read needs
   ([services.md](docs/playbooks/services.md) §9). **Nobody, agent or human, writes or edits `db/schema.ts`, `db/relations.ts`,
   `db/demoSchema.generated.ts` or `db/schema.fingerprint` by hand, strictly:** a schema change is a
   Supabase migration, and CI (`db-schema.yml`) regenerates the files with drizzle-kit from the
   migrated database and commits them (a PR on `main`/`develop`); `npm test` fails on a hand edit. **The pledge
   engine is not frozen:** `services/pledges` and `services/boosts` hold its logic on Drizzle; no pledge
   RPC is called (they stay in the database, undropped); the money invariants (the one charge claim
   under `FOR UPDATE`, idempotency keys reserved before Stripe, fail-closed switches, revocation never
   gated) are parity-tested against the SQL on PGlite; money actions verify the fan's Supabase token
   (`guard` `auth: "fanToken"`), never the identity cookie; money is never optimistic; only the Stripe
   webhook stays HTTP. **Reads follow the data path:** one wave per request (ids resolved inside the
   statement), one bundle per page region and tier, builders written once in the owning service.
   [services.md](docs/playbooks/services.md) §3, §4, §7
5. **Two kinds of page, one cache tier per component.** Static pages are built at deploy and read
   no session; detail pages stream the viewer through server viewer holes.
   [caching.md](docs/playbooks/caching.md) §1–§5. Nothing sits ahead of the CDN for every page:
   `proxy.ts` runs only on the routes whose check needs it. [auth](docs/features/auth/playbook.md#the-proxy)
6. **Nothing invalidates a cache.** No tags; writes appear when the 5-minute lifetime ends; the
   writer sees theirs through `useOptimistic`. [caching.md](docs/playbooks/caching.md) §6. **A failed
   read never saves a page.** [caching.md](docs/playbooks/caching.md) §1
7. **A page is: shell → one wave → sections stream.** Nothing awaited above the first
   `<Suspense>`; every boundary has a skeleton of its final size; no `loading.tsx`; crawlers
   read cached tiers. Anything that loads asynchronously, on the server or in the browser,
   renders inside a `<Suspense>` with its skeleton, never behind an `isLoading` branch. [page.md](docs/playbooks/page.md) §2–§7, §10
8. **No client data or state library.** Server state from SSR, changes through Server Actions,
   list state in the URL. App Router code never imports `swr`, `@tanstack/*` or `resend` (lint
   errors); the two exceptions are the Admin Hub island and the newsletter's server-side Resend.
   [actions.md](docs/playbooks/actions.md) §4
9. **Links go through `SiteLink`, which prefetches only pages built at deploy;** one exception: a
   flow step prefetches the page the fan goes to next, whole, once it knows the exact URL
   (`useNextStepPrefetch`). A new page is classified in `routes.ts` in the same PR.
   [page.md](docs/playbooks/page.md) §11, §15
10. **shadcn for primitives** (`components/ui/*`); never hand-roll one.
    [design-system](docs/features/design-system/playbook.md) **Every component has a designed
    empty state and light and dark variants;** a missing one is designed and shown to the
    engineer for approval. [design-system](docs/features/design-system/playbook.md#every-component-an-empty-state-and-both-themes)
11. **Images are `next/image`.** A plain `<img>` only where `next/image` cannot work, with the reason
    on its lint disable (`-- why`); without one it is a lint error in `app/**`. [page.md](docs/playbooks/page.md) §9
12. **No admin controls in client pages or components, strictly.** Admin tools live in the Admin Hub
    or the /admin dashboard; no admin control, admin view, admin preview or admin branch in any other
    page or client component (the hub island is the only admin UI a page mounts;
    `adminOnlyInHub.test.ts`). One found on a page is flagged (admin-hub tech debt) and ported to the
    hub. One exception: a public-bound feature gated for staff and hosts in its rollout, gated as rule
    19 says (today Rally's + on "Tag key catalysts"; admin-hub playbook). Any change to an admin tool or to this rule needs the lead's review (`architecture-review`
    label). [admin-hub](docs/features/admin-hub/playbook.md)
13. **Every Server Action is `guard` → `callService` → `effects`, in one `try`/`catch`** returning
    `ok(reply)` / `toEnvelope(e)`. `effects` is inline: the user message (every action gives feedback),
    the capture (`after(() => captureServerEvent(...))`, every user action is tracked on the server) and
    the side effects, off the response path; never business logic (`actionsUseGuard.test.ts`).
    Side effects (Slack posts, in-app notifications, X lookups) run in ops-runner as one `side-effect`
    job, sent from the writer's `effects` by `services/opsRunner` `submitEffect` (registry
    `constants/effect_registry.ts`); no DB trigger, SQL function or edge function sends anything. Auth
    emails (sign-in code, email change, welcome) send from `services/auth` on Vercel; Supabase Auth mints
    and verifies the codes; app code never calls `signInWithOtp` or `updateUser({ email })`.
    [actions.md](docs/playbooks/actions.md) §2, §5, [analytics](docs/features/analytics/playbook.md),
    [ops-runner](docs/features/ops-runner/playbook.md), [auth](docs/features/auth/playbook.md)
14. **API routes only for callers that cannot use a Server Action** (outside callers, webhooks, an
    HTTP-only need); a kept route is `guardRequest` → `callService` → `toResponse`, one envelope
    (`Envelope<T>`, `types/api.ts`); **an outside caller's contract never changes** (URL, auth, statuses,
    body, error codes, derived ids): map back to the old shape at the route and log the exception as
    tech debt; deprecated code is marked, kept and never used from `app/**`.
    [api](docs/features/api/playbook.md)
15. **Share images: one registry, generated on the server only.** Every share image of every page
    (og:image, link and fan cards, previews) is an entry in `lib/share-templates/registry.ts`;
    only the draw route draws and stores them from database facts (`services/shareCards`, fire and
    forget, deterministic slug addresses); clients pass identities only and show finished cards in
    the one `ShareImageCarousel`; the browser canvas draws only live editing previews. Rulebook
    (triggers, polling, adding an image): [share-cards](docs/features/share-cards/playbook.md)
16. **A prototype is promoted by rewriting it, never by importing it.** Copy its design and
    components into the route's own files and refactor them to the playbooks as if writing from
    scratch to the finished design; nothing in `app/**` imports `prototypes/**`. Production code
    then moves on alone: prototypes are not kept in sync. [page.md](docs/playbooks/page.md) §1
17. **A person is identified by their profile id and referenced by their profile slug** (joins,
    service inputs, keys and analytics take the id; URLs, links and cache keys the slug). Never the X
    handle or `username`: `x_handle` is their X account, read and shown, and a profile is looked up by
    it only where the handle comes from X (an X sign-in, a catalyst claim, an X vote import, X
    enrichment); `username` is never written for reserved people and is read only to resolve an old
    `/profiles/<username>` link. Build-enforced, shrink only (`peopleByHandle`,
    `boundaryAllowlists.test.ts`). [people-identity](docs/features/people-identity/architecture.md)
18. **Every page or component you create, promote from a prototype, update or redesign passes the
    viewer, streaming and layout-shift checklist** (no session outside viewer holes, no wrong-state
    flash, each boundary awaits only what it renders, CLS 0):
    [page.md](docs/playbooks/page.md) §18.
19. **Authorization is the guard's, not a service's.** Who a caller is to a show is one function,
    `lib/guard` `podcastRole` (admin: a dLogos address · manager: `podcast_managers` · host:
    `podcast_hosts`): an action gates with `guard`'s `role`; a page shows a gated control through a
    small server gate that streams it in or renders nothing (no client check, no skeleton). Services
    never check roles. A service or action you touch that still does moves its check to its guard in
    that PR (tech debt "Role checks still in services"). [actions.md](docs/playbooks/actions.md) §2,
    [page.md](docs/playbooks/page.md) §6a

## 4. Docs

Every feature set has `architecture.md` (for humans: the design and why), `playbook.md` (for
agents: the how) and `tech-debt.md` (what is owed, `## [S1-S4][label] title (date)`); every
route has one `docs/routes/<route>.md` with those three sections. A guideline lives in one doc
and everything else links to it. A doc missing from [docs/README.md](docs/README.md) does not
exist. Specs and plans are scaffolding, deleted when the feature ships. Layout, templates and
severities: [docs.md](docs/playbooks/docs.md).

## 5. Where to look

| If you touch... | Read |
|---|---|
| a page, section, skeleton, metadata, link, image | [page.md](docs/playbooks/page.md) and the route's doc |
| bringing an existing page up to the nomination page's standard | [page.md](docs/playbooks/page.md) §19 |
| a service, a list read, a transaction, an RPC to retire | [services.md](docs/playbooks/services.md) and the feature's docs |
| anything that names, links, keys or looks up a person | [people-identity](docs/features/people-identity/architecture.md) and its [audit](docs/features/people-identity/audit.md) |
| a Server Action, a tab/sort/page swap, optimistic UI, client state | [actions.md](docs/playbooks/actions.md) |
| a cache tier or lifetime, the app shell, prefetch | [caching.md](docs/playbooks/caching.md) |
| any doc or tech-debt entry | [docs.md](docs/playbooks/docs.md) |
| an API route, the envelope, anything under `legacy/` (porting from `legacy/to-port/`), a deprecation | [api](docs/features/api/playbook.md), [route ledger](docs/features/api/route-ledger.md), [page.md](docs/playbooks/page.md) §17 |
| a user action (vote, share, comment, pledge, ...) | [analytics](docs/features/analytics/playbook.md) |
| a migration, table, RLS, the generated Drizzle schema | [database](docs/features/database/playbook.md) |
| a new table read or write | [demo-mode](docs/features/demo-mode/playbook.md) |
| seeding, prompts, the seeding modal, the admin tracker | [seeding](docs/features/seeding/playbook.md) |
| ops-runner, worker, shared contract files, deploy | [ops-runner](docs/features/ops-runner/playbook.md), [deploy.md](deploy.md), [CI.md](CI.md) |
| an edge function, `supabase/config.toml` (`verify_jwt`), pg_net | [supabase/functions/README.md](supabase/functions/README.md) |
| share images, share cards and OG images | [share-cards](docs/features/share-cards/playbook.md) |
| a UI primitive, Storybook, avatars | [design-system](docs/features/design-system/playbook.md) |
| the Admin Hub or the admin ops modal | [admin-hub](docs/features/admin-hub/playbook.md) |
| auth, the identity cookie, the password gates, `proxy.ts` and its matcher | [auth](docs/features/auth/playbook.md) |
| `.github/workflows/*` | [CI.md](CI.md), in the same change |

Everything else: [docs/README.md](docs/README.md).

**Stack and layout.**

| | |
|---|---|
| App | Next.js 16 App Router, React 19 + React Compiler, TypeScript, Tailwind, shadcn/ui (`components/ui/*`), Lucide, CVA |
| Data | Supabase Postgres through Drizzle (generated schema, transaction pooler); `supabase-js` only for Auth and Storage (allow-listed, `eslint.allowlists.json`; no reachable `.from("<table>")`, test-enforced); Elasticsearch for search |
| Forms, validation, dates | `useActionState` over a Server Action (no form library), Zod v3 (shared with the workers), date-fns |
| Auth, payments, media | Supabase Auth (email OTP, X, Google); Stripe + 0xSplits; Mux; LLMs only through ops-runner |
| Analytics | PostHog, captured on the server in a Server Action's `effects` (rule 13) |
| Deprecated (marked, kept, lint errors in `app/**`, removed in their own PR) | TanStack Query, SWR, Zustand, the Resend supporter-event sync |

`npm run dev` · `npm run build` · `npx tsc --noEmit` · `npm test` · `npm run storybook`. Branch
`develop`; PRs to `main`.

```
app/(app)/<route>/         pages with the shell; their own _components/ and _lib/
app/(standalone)/<route>/  pages without the shell (nominate, spin, swipe, og, d/[alias], landings)
app/_shared/               sections, islands, primitives, lib used by 2+ routes
app/api/                   route handlers (the API routes, except /admin's)
pages/api/                 /admin's API routes only: one-line stubs over legacy/, until /admin is ported
services/<feature>/        business logic             db/  Drizzle client + generated schema
lib/                       framework helpers (errors, guard, callService, routes, section registries)
components/ui/             shadcn + design system: the only components/ import app/ may use
components/, hooks/, prototypes/               legacy: copy and convert, never import into app/
legacy/to-port/            /admin (mounted as is), the Pages prototypes and their APIs: needed until ported (README)
admin-legacy/              deleted helpers /admin's routes still import, restored as they were
legacy/pages-router/       the retired Pages pages and routes: kept, never built, never imported
schemas/ constants/ interfaces/ types/           Zod, registries, shared entities, cross-cutting types
ops-runner/, worker/       separate npm projects; the app never imports them; ops-runner runs the app's services/ + db/
```

## 6. Report format

Mandatory for every plan and every report. Plain language, short sentences, no filler. The same
headings every time; drop a heading that is empty; add one only when the work needs it. Worked
examples: [docs.md](docs/playbooks/docs.md) §6.

**Plan** (before work)
- **Context**: the cause or need, in two or three sentences.
- **Plan**: the steps, numbered.
- **Architecture**: how it changes or evolves (or "no change").
- **Docs**: the playbooks and route/feature docs that get updated, one line each.
- **Tech debt**: the entries this work resolves (piggyback) and any it will add.
- **Decisions needed**: questions for the engineer (architecture ones go to `the lead` in the PR's review section, §2).

**Report** (after work)
- **Done**: what changed, one line per item.
- **Verified**: the checks run and their results (numbers where they matter).
- **Architecture / Docs**: what was updated.
- **Tech debt**: resolved / added.
- **Not done / risks**: what is missing and why.
- **Next**: the next step.

**The progress checklist** (strict). Multi-step work is tracked by one checklist, shown in the Plan
(before any work; work always starts with a plan), in every progress message and in the final
Report. Worked example: [docs.md](docs/playbooks/docs.md) §6.
1. Two sections, always in this order: **Work** (the plan's steps), then **Verification** (tests,
   checks, enforcement of the rules and guards, docs and tech debt, and one last item: the
   definition of done, §7).
2. Every section is a numbered list starting at 1. Each item is `N. [ ] text`. No bullets.
3. Two marks only: `[ ]` not done, `[x]` done.
4. The list is fixed when the plan is made: same items, same order, same words, same numbers in
   every message. Only the marks change. Never add, drop, merge, split or reword an item.
5. Anything else (in progress, blocked, findings, decisions needed, next) goes in a **Notes**
   section under the lists, also a numbered list, referring to items by section and number
   ("Work 12").

## 7. Definition of done

- The requested behaviour is correct and in scope; no unrelated refactor or formatting churn.
- The playbooks were followed. In the same PR: the route or feature architecture doc, the
  playbook if a rule's mechanics changed, the tech debt (piggybacked entries deleted, new ones
  logged), the index if a doc was added (§1).
- Data goes through a service; no new TanStack, SWR, Zustand, API route, RPC, view, proxied
  image, cache tag or index; every new component declares its cache tier.
- Loading, empty, error, success and pending states handled; the empty state is designed (same
  frame, plain copy, the next action, same footprint); skeletons match; no layout shift; bots
  get complete HTML.
- Every user action returns a message, shows optimistically and is captured in PostHog.
- `npx tsc --noEmit`, lint and `npm test` green (the demo-mode coverage gate and the structural
  tests in `app/_shared/__tests__/` included); services and Server Actions have unit tests.
- Light and dark themes checked with screenshots of both on anything visual (a missing variant
  designed and approved by the engineer); keyboard use, focus states and contrast checked.
- No secrets, debug leftovers, dead code or unused imports; nothing destructive without
  confirmation.

The block below is Next.js's agent rules. `next dev` keeps it current in this file, its only host:
there is no AGENTS.md (`writeAgentFiles` in `node_modules/next/dist/server/lib/generate-agent-files.js`
upserts CLAUDE.md when it hosts the block and AGENTS.md is absent).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
