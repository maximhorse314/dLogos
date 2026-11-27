// DEPRECATED (architecture v2, 2026-10-12): TanStack/SWR cache plumbing; App Router code holds no client data cache (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
/**
 * The one place server-state freshness is configured.
 *
 * `DEFAULT_STALE_TIME_MS` is applied to the app's `QueryClient` in
 * `pages/_app.tsx`, so it governs EVERY `useQuery`/`useInfiniteQuery` that does
 * not deliberately override it. Change this number and the whole app's
 * freshness moves with it — that is the point of it being here rather than
 * inline at 60-odd call sites.
 *
 * WHAT `staleTime` ACTUALLY DOES, because it is routinely misread as a timer:
 * it does not refetch anything on a schedule. It marks data stale after the
 * interval; the refetch happens on the NEXT TRIGGER — a component mounting,
 * the window regaining focus, or the network reconnecting. In practice that is
 * what "the data is at most five minutes old when you look at it" means, and it
 * costs nothing while nobody is looking.
 *
 * A true periodic refetch is `refetchInterval`, which is deliberately NOT set
 * here: it fires requests against an idle open tab forever, including tabs
 * nobody is in front of. If a specific surface genuinely needs polling (a job
 * status, a live counter), it sets `refetchInterval` on that query alone.
 *
 * OVERRIDES ARE ALLOWED, AND THEY SHOULD LOOK LIKE EXCEPTIONS. A hook whose
 * answer changes on a different clock than the rest of the app — a 24-hour
 * avatar lookup, a 30-second job poll, a search cache measured in typing
 * sessions — keeps its own `staleTime` with a comment saying why. What should
 * NOT exist is an override that merely restates this default: that is a copy
 * that stops moving when this number does.
 */

/**
 * Five minutes. The default staleness for all server state.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const DEFAULT_STALE_TIME_MS = 5 * 60 * 1000;

/**
 * How long an unused (no mounted observer) cache entry survives before it is
 * garbage-collected. Comfortably longer than the stale time so that navigating
 * away and back inside one session paints from cache and revalidates, rather
 * than showing a spinner for data fetched moments ago.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const DEFAULT_GC_TIME_MS = 30 * 60 * 1000;

/**
 * The `defaultOptions` the app's QueryClient is built with. Exported as an
 * object so tests can construct a QueryClient that behaves like the real one
 * instead of approximating it.
 *
 * NOTE: these options do NOT travel with SSR payloads. `dehydrate()` serializes
 * query STATE (data + `dataUpdatedAt`), never options — so a `staleTime` set on
 * a QueryClient inside `getServerSideProps` is dead code. What decides whether
 * the browser refetches a hydrated entry is THIS default (or the hook's own
 * override) measured against the SSR `dataUpdatedAt`.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const DEFAULT_QUERY_OPTIONS = {
  queries: {
    staleTime: DEFAULT_STALE_TIME_MS,
    gcTime: DEFAULT_GC_TIME_MS,
    // The triggers that correlate with someone actually looking at the page.
    // All three are gated on the entry being STALE, so a freshly SSR-seeded
    // section does not refetch when it mounts — staleness alone decides, which
    // is what makes the interval above mean anything without a polling timer.
    //
    // refetchOnMount is deliberately left at its default (true) rather than
    // disabled "because SSR seeded it": that would be the wrong lever. A fresh
    // entry already skips the refetch; turning this off would instead mean a
    // FIVE-MINUTE-OLD entry stays stale when you navigate back to it, and only
    // a window-focus event could ever refresh it. That is the opposite of the
    // policy this file exists to express.
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  },
} as const;
