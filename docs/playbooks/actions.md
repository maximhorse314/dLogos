# Playbook: Server Actions

Every write and every list swap (tab, sort, page) a page performs is a Server Action that
calls a service through `guard` + `callService`. The mechanics behind CLAUDE.md §3 rules 3, 8 and 13. Server Actions are the
default way the app reaches a service; an API route only when nothing else can work
([services.md](services.md) §0).

## 1. Where they live

- `_lib/actions.ts` ("use server"): the page's writes, one exported function per action.
- `_lib/sectionActions.tsx` ("use server"): one exported function per swappable section
  body, returning the rendered body as RSC.
- Shared actions a second page needs move to `app/_shared/<area>/actions.ts`.
- A Server Action is never imported by Pages Router code; the admin reaches App Router
  behaviour through the mount that hands it the action.

## 2. The contract: `guard` → `callService` → effects, one `catch`

```ts
"use server";
export async function sendSponsorBrief(raw: unknown): Promise<Envelope<{ kind: InquiryKind }>> {
  try {
    const { input } = await guard(raw, {                        // 1. limit → auth → schema
      schema: BriefInput,
      limit: { key: "/api/v2/feedbacks", max: 5 },              //    <ip>:<key>; by: "viewer" for per-fan quotas
      messages: { invalid_input: "Add your brand and an email we can reply to." },
    });
    const reply = await callService(recordInquiry, { kind: "sponsor_brief", comment, from }, (r) => {
      if (!r.ok) return { message: "We couldn't send your brief. Email us." };      // 2. effects, inline
      after(() => postInquiry("sponsor_brief", comment, meta));                    //    side effects off the path
      after(() => captureServerEvent(ANALYTICS_EVENTS.sponsors.briefSubmitted, { source: input.source }));
      return { data: { kind: r.data.kind }, message: "Brief sent." };              //    projection + message
    });
    return ok(reply);                                            // 3. the envelope
  } catch (error) {
    return toEnvelope(error);
  }
}
```

The reference is `app/(standalone)/sponsors/_lib/actions.ts`. **The rule** (`actionsUseGuard.test.ts`;
the actions written before it were listed in `actionsWithoutGuard.ts`, now empty, shrink only):
every exported action calls `guard`; an action that runs a service or touches the database (it uses
a value imported from `@/services/*` or `@/db/*`, or `getDb`, itself or in a same-file function it
calls) also runs it through `callService`. Two shapes follow from it:

- **A shared cached read**: a same-file `"use cache"` function takes primitives and runs
  `nullOnFailure(…, () => callService(service, input))` inside (callService gets the db; a failure is
  held, never thrown from the fill); the action is `guard(...)` then `ok(...)` of the read, a `null`
  turned into its refusal (the ⌘K rows in `shellActions.ts`).
- **An action with no service of its own**, so `guard` is its whole pipe: one that reads only the
  session (`loadSignedInAction`: is there a viewer, no database read), or a render action (a
  `SwapRegion` body, a `ViewerView` / `ViewerSwap` part: it returns server-rendered UI, never data)
  whose body's loaders run their services through `callService` (the same cached reads the page's
  first paint uses). Its `guard` is the limit, the auth it needs (`none` or `viewer`) and a zod
  schema for everything the browser sends (the bound target and the state: `SwapState`,
  `app/_shared/lib/swapState.ts`); a refusal answers null (no swap; `/home`'s board redirects a
  signed-out visitor). E.g. `app/(app)/profiles/[slug]/_lib/sectionActions.tsx` (2026-10-16).

- **`guard(raw, config)`** (`lib/guard`) decides only whether the request may enter, in a fixed order:
  rate limit (`limit`, the shared store), auth (`none | viewer | admin | hub | apiKey | fanToken`), zod
  `schema` (`invalid_input` with field errors), then `role`. `admin`, `hub` and `fanToken` verify the
  Supabase access token the action receives (`token`), never the identity cookie. `hub` is any verified
  caller with an address; `isAdmin` is true only for a dLogos address. `messages` words a refusal for
  this surface. It returns `{ input, viewer, isAdmin, admin, fanId, role, ip }`. Each step is exported
  on its own.
- **Authorization is the guard's (CLAUDE.md §3 rule 19).** `role: { allow, podcastId: (input) => … }`
  with `auth: "hub"` asks `podcastRole` (`lib/guard/roles.ts`: admin, manager, host) for the show the
  input names and refuses anyone else with `forbidden`; the action gets `role`. One allow list per
  feature, shared by the action and the page's server gate (`CATALYST_ADDERS`,
  `constants/catalystResearch.ts`, used by `addCatalystAction` and `AddCatalystGate`, 2026-10-21).
  **Touch it, fix it:** a service or action you change that still checks a role itself
  (`requireHubRole`, `hubRole`, `requireDlogosAdmin`, `requirePageEditor`, `isStaffEmail` /
  `isDLogosEmail` or `canManage` used as a gate) moves that check to its actions' `role` in the same
  PR, and the service loses its `actor` grant (tech debt "Role checks still in services"). The Admin
  Hub's `auth: "hub"` + `requireHubRole` pairs are the main queue.
- **`callService(service, input, effects)`** runs the service with `db` ([services.md](services.md) §5).
- **`effects(outcome)`** runs on success and failure. Strict rules:
  - inline at the call site; extract a named function only when a second caller reuses it;
  - does: capture analytics, case-specific logging, side effects, the client's projection, the user
    message; never business logic (if it must be true when the call returns, it is in the service's
    transaction);
  - side effects run off the response path (`after()`, or an ops-runner job), never awaited;
  - same service, different `effects` per surface (a fan vote and an admin vote call one `castVote`
    with their own events, messages and side effects).
- **`ok(reply)` / `toEnvelope(error)`** (`lib/guard/envelope.ts`) build `Envelope<T>` (`types/api.ts`):
  `{ success, data, message, error }`, every key present. `toEnvelope` rethrows Next's `redirect()` /
  `notFound()`, keeps an `AppError`'s code and message (else the registry default), and reports
  anything unhandled before answering `internal`. Internals never reach the client.
- **Never a second implementation of a write.** The action holds no logic; the service owns it.
- **Ownership** (this is the fan's own vote, pledge or row) is the service's: it is part of the
  write. **A role** (admin, manager, host) is the guard's, never the service's (above).
- **No cache invalidation.** Nothing calls `revalidateTag`, `updateTag` or `revalidatePath`
  ([caching.md](caching.md) §6). The writer sees their change through optimistic state (§4);
  everyone else within the lifetime.
- **Money writes are actions too**, over `services/pledges` and `services/boosts`
  ([services.md](services.md) §7): a pledge action verifies the fan's Supabase access token
  (`auth: "fanToken"`), not the identity cookie; the order of the money calls stays with the pledge engine's chokepoint
  (`lib/pledging/commitPledge.ts`), which the step hands its actions to; the server captures
  what it sees, and the chokepoint forwards only the browser-only outcomes (a refused card, a
  late verdict) to one capture action. Money is never optimistic.

## 3. Swaps: tabs, sorts and paging

The section renders only its active state's first page; `SwapRegion`
(`app/_shared/islands/`) asks the bound action for another state.

1. Split the section into `<Section>` (reads default state from the URL via the registry's
   `params`) and `<SectionBody … state>`.
2. Wrap the body in `<SwapRegion action={loadXBody.bind(null, target)}>`; `target` is the
   subject the page resolved (its ids, plus the few facts the body labels with). Bound arguments
   travel through the client, so nothing that guards data is trusted from them.
3. The action **parses and clamps every value** (`oneOf`, `intIn`) and reads ONE statement: the
   state's rows (the owning service's builder) beside the subject's gate, from which it re-decides
   every gate (exists, hidden, switches); `null` for bad state or a hidden entity. No slug lookup,
   no page model, no bundle re-run (the nomination page: `services/nominations/swaps.ts`,
   `docs/routes/nomination.md`).
4. Mark the body `data-swap-current={JSON.stringify(state)}`; controls carry
   `data-swap="<state>"` and `data-swap-href={paramPatch(id, …)}`.
5. Tab bars are `SwapTabs` (Radix, manual activation, controlled so a failed swap reverts);
   paging is `swap({ page }, { kind: "more" })`; collapse uses `{ scroll: true }`.
6. The body calls the same service function the first paint used, with a different
   `ListQuery` ([services.md](services.md) §2).
7. A body that holds viewer slots (Voted, a heart) is returned inside the page's
   `<ViewerHoles render={xViewerHoles(target)}>`, so its slots answer for this viewer as on the
   page ([page.md](page.md) §6a).
8. **Exception: a list whose pages cost one read each appends instead** (the fan activity feed,
   one RPC call per page). A swap re-renders pages 1..N, and plain `use cache` does not keep the
   earlier pages between requests on Vercel ([caching.md](caching.md) §1), so it would read them
   all again on every click. The footer island asks its action for the next page only and puts
   the result (rows + their own footer) in its place; `?<section>_page=` follows the last page,
   and an arrival with it reads the missing pages in one request. Built once, route-local:
   `app/(app)/profiles/[slug]/_components/islands/ActivityMore.tsx`; it moves to
   `app/_shared/islands/` when a second list needs it.

`SwapRegion` keeps four layers: per-state bodies (`seen`), in-flight dedupe, URL state via
`replaceState`, and a fresh render on refresh. Lock the height while loading, release it in
the same commit, `startTransition`, `overflow-anchor: none`.

## 4. Optimistic UI and client state

- **No client data or state library, and no Resend.** App Router code (`app/**`) never imports
  `swr`, `@tanstack/*` (Query, Table, Virtual, …), `zustand` or `resend`, nor the hooks and
  plumbing built on them (they carry the `DEPRECATED` header and `@deprecated`). ESLint
  `no-restricted-imports` makes each one an error in `app/**` (`eslint.config.mjs`, `clientData`
  and `resend`). Two exceptions, each for a reason:
  - **The Admin Hub island** (`app/_shared/islands/AdminHub*.tsx`) mounts the admin's own
    components (`components/admin/hub/**`). It is admin code, loaded on demand for an admin only
    (CLAUDE.md §3 rule 12). Since 2026-10-16 it uses no client data library: its reads are Server
    Actions held in the hub's own read cache (`components/admin/hub/data/hubResource.ts`, `use()`
    inside `<Suspense>`), and its query client is gone.
  - **The newsletter** sends through Resend on the server (`services/newsletter`, by
    decision); App Router code reaches it only through its Server Action, never the package.
  The per-pledge Stripe screens (`/pledges/[id]/*`) read through the `/pledges` Server Actions
  (2026-10-14). Server state comes from SSR;
  changes go through Server Actions; shareable list state (tab, sort, page, filter) is the URL;
  local UI state is React state. Remaining uses in `components/`, `hooks/` and `legacy/to-port/admin` are
  never extended; the packages stay installed until their removal PR.
- `useOptimistic` for the writer's own change: the vote count +1, the comment at the top of
  the list, the favorite star filled, before the action resolves. Roll back on a failed
  envelope and show `message`.
- `useActionState` for forms: pending state, field errors from `error`, the success message. No
  form library (React Hook Form was removed 2026-10-21): Zod checks the fields in the action.
  `<form action>` resets the fields after every submit; where they must keep what was typed,
  dispatch from `onSubmit` inside `startTransition` (`profiles/[slug]/edit` `UserSettingsForm`).
- A fan's own new item in a cached list persists across a reload only once the lifetime
  ends; until then an uncached read of the viewer's own recent items can be merged into the
  cached list where it matters (voices, comments).
- No `router.refresh()` after a write by default: it re-runs every section. Reach for it only
  when a write changes more than the component that performed it.

## 5. Side effects never block the action

- Analytics, notifications, share-card redraws and syncs run in `effects`, inside `after()` (or as an
  ops-runner job), best-effort; a failure is logged, never the action's failure. `callService` reports
  an `effects` throw and keeps the result.
- **Capture is one line in `effects`:** `after(() => captureServerEvent(ANALYTICS_EVENTS.x.y, props))`
  (`lib/analytics/server.ts`, the viewer's PostHog id, test users filtered), only on `r.ok` unless the
  failure is the event. `withCapture` is `@deprecated`. One action, one event, captured where the
  action runs ([analytics](../features/analytics/playbook.md)).
- Slack posts, in-app notifications and X lookups are **side effects**: `after(() => submitEffect(key,
  payload))` (`services/opsRunner`, the registry `constants/effect_registry.ts`), run by ops-runner's
  `side-effect` job. No DB trigger sends anything; a writer sends its own effect, once per batch
  ([ops-runner playbook](../features/ops-runner/playbook.md), "Side effects"). The remaining trigger
  chains: [tech-debt](../tech-debt.md).
- `useShare` stays the one client chokepoint for share intents, which never reach the server.

## 6. Traps

- Server Actions run **serially per client** and are POST, uncacheable. Typeahead and bursty
  reads stay on a GET route or a cached loader, never an action.
- A bound argument is still client-visible in the RSC payload; bind slugs and ids the page
  resolved, re-resolve the subject server-side, never bind a privilege.
- A `data-action` control inside a `<Link>` navigates before the handler runs; place it
  beside the link.
- An action's `limit.key` must match the route's path (`<ip>:<path>`) or the two budgets drift.
- An action that reads `cookies()` is fine (it runs per request); a loader that does is not
  (it blocks the shell).
