# SSR-Render the AppShell, Header, and Left Sidebar

**Date:** 2026-05-04
**Status:** Spec — pending implementation plan

## Problem

When a logged-in user loads any app page, the page body renders before the surrounding chrome (top navbar, left sidebar). The chrome appears noticeably late and shoves the page content over once it does. This is a layout shift, not just a visual delay.

Three things cause it:

1. [components/Navbar.tsx:188-190](../../../../components/Navbar.tsx) returns `null` while `!isClient`, so the navbar renders nothing on SSR.
2. [components/TopNavbar.tsx:101-103](../../../../components/TopNavbar.tsx) does the same.
3. [components/AppShell.tsx:77](../../../../components/AppShell.tsx) gates the entire shell on `userSignedIn`, which is `false` on SSR (auth state lives in `localStorage`, unreachable from the server). On hydrate, `userSignedIn` flips to `true` and the shell layout swaps in.

The result: SSR ships the page in a "no-shell" layout, then the client repaints in "with-shell" layout — a guaranteed shift on every cold load for signed-in users.

A secondary annoyance: the sidebar's favorites (podcasts, speakers, per-podcast nominations) refetch on every navigation because they live behind SWR keys that aren't shared with the rest of the app's caching strategy.

## Goal

- Render the top header and left sidebar structure during SSR so they're present in the first paint.
- Eliminate the shell-vs-no-shell layout flip on hydration for signed-in users.
- Keep user-specific bits (profile chip, admin dropdown, favorites list) client-fetched, but render fixed-size skeletons in their place so hydration is a content swap, not a layout shift.
- Cache favorites in TanStack Query so navigation between pages doesn't refetch them.

## Non-goals

- No change to the auth source of truth — `localStorage` stays authoritative.
- No migration of unrelated SWR usages to TanStack. Only the three hooks the sidebar reads.
- No change to the logout flow beyond clearing the new cookie.
- No change to the `useAuthState` API surface or any callers outside the four files touched here.
- No new context providers.

## Design

### 1. SSR auth signal via cookie

Add a non-HttpOnly cookie `dlogos_signed_in=1` whose presence answers the single SSR question: "should `AppShell` render its shell branch or its pass-through branch?"

**Set / clear** in [utils/userStorage.ts](../../../../utils/userStorage.ts):
- `saveUserInfo()` writes the cookie alongside the localStorage write.
- `clearUserData()` deletes it (`Max-Age=0`).
- Cookie attributes: `path=/; SameSite=Lax`. Not `HttpOnly` — the client needs to read it on route changes. `Secure` flag set only when `window.location.protocol === "https:"` so localhost (`http:`) still works.
- Clear must use the same `path=/` so the deletion actually targets the cookie that was set.

**Read SSR** in [pages/_app.tsx](../../../pages/_app.tsx):
```ts
MyApp.getInitialProps = async (appCtx: AppContext) => {
  const appProps = await App.getInitialProps(appCtx);
  const cookieHeader = appCtx.ctx.req?.headers.cookie ?? "";
  const initialAuthSignal = /(?:^|;\s*)dlogos_signed_in=1(?:;|$)/.test(cookieHeader);
  return { ...appProps, pageProps: { ...appProps.pageProps, initialAuthSignal } };
};
```
On the client, the same check runs against `document.cookie` so route changes pick up logout/login transitions without a full reload.

**Tradeoff:** Adding `getInitialProps` to `_app` opts every page into per-request rendering. The codebase already SSRs nearly everything (most pages use `getServerSideProps`, SWR client-hydrates), so this is unlikely to regress meaningfully — but it's the one architecture-level cost of this approach.

**Threading:** `pageProps.initialAuthSignal` is forwarded by the inner `Page` component in `_app.tsx` into `AppLayout`, which forwards it to `AppShell`. No new context, no new wrapper components — just a prop threaded through the existing two layers.

### 2. AppShell: SSR-correct branch decision

In [components/AppShell.tsx](../../../../components/AppShell.tsx), the line that gates the shell:
```ts
const shouldShowAppShell = !isLandingPage && !isPodcastersPage && userSignedIn && ...;
```
becomes:
```ts
// First-render value reads from prop; subsequent renders use live auth state.
const [authForShell, setAuthForShell] = useState(initialAuthSignal);
useEffect(() => { setAuthForShell(userSignedIn); }, [userSignedIn]);
const shouldShowAppShell = !isLandingPage && !isPodcastersPage && authForShell && ...;
```
Result: signed-in users SSR the shell branch on first render, no flip on hydrate. Signed-out users SSR the pass-through branch, no flip. The `useEffect` keeps the value in sync if auth state changes mid-session (login/logout in the same tab).

The `isLandingPage` check still uses `userSignedIn` because landing-page treatment is acceptable to flip on hydrate (the homepage is fine swapping from "logged-out marketing view" to "logged-in dashboard view" — it always has been, that's existing behavior outside this scope).

### 3. Navbar and TopNavbar: SSR structure, client skeletons for user bits

**Drop the `isClient` guards** at [components/Navbar.tsx:188](../../../../components/Navbar.tsx) and [components/TopNavbar.tsx:101](../../../../components/TopNavbar.tsx). Both bars now render their full structure during SSR.

**SSR'd unconditionally:**
- Navbar: logo, search button, mobile menu, Podcasts/Speakers nav links, kbd hints (the Mac/Ctrl character is the only client-detected bit, and it sits inside an already-sized `<kbd>` so the swap is content-only).
- TopNavbar: sidebar-width spacer, home button, search bar, Start-a-Campaign, Feedback, Help, Theme toggle. `next-themes` runs an inline pre-hydration script that sets the `<html>` class, so the theme icon's SVG resolves correctly on first paint.

**Client-only with skeletons** (wrapped in a new `<ClientOnly fallback={...}>`):
- **Navbar's auth slot** (the right side that's either the user dropdown or the gold "Get Started" button) → `<AuthSlotSkeleton />`. Skeleton is a fixed 140×32px pill with `animate-pulse`, matching the wider of the two real states so the swap is content-only.
- **TopNavbar's profile chip** → `<ProfileChipSkeleton />`. Skeleton: 8×8 rounded avatar + chevron in a single horizontal flex, ~64px wide. Same dimensions as the real chip's collapsed (no-name) variant.
- **TopNavbar's admin dropdown** → fully client-only, no fallback. Non-admins (the overwhelming majority) render nothing on SSR and nothing after hydrate, so they see zero shift. Admins see the button appear once after hydrate — accepted tradeoff per requirements.

**Why this works without an auth signal in the bars themselves:** The bars don't read auth during SSR at all. `useAuthState()` returns `userSignedIn: false` on SSR (unchanged), but its return value is only consumed inside `ClientOnly`-wrapped subtrees, which don't render on the server. So there's no SSR/client mismatch to reconcile.

**`ClientOnly` helper** — new file `components/ui/ClientOnly.tsx`:
```tsx
import { useState, useEffect, type ReactNode } from "react";

export function ClientOnly({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <>{mounted ? children : fallback}</>;
}
```

**Skeleton primitives** — co-located with their consumer:
- `ProfileChipSkeleton` next to `TopNavbar.tsx`.
- `AuthSlotSkeleton` next to `Navbar.tsx`.
- `FavoritesSkeleton` next to `LeftSidebar.tsx`.

All use `bg-gray-200 dark:bg-[#252525] animate-pulse rounded-*` with explicit width/height that matches the real content. No new abstraction — just three small `function Foo() { return <div>…</div>; }` exports.

### 4. LeftSidebar: SSR shell, client favorites with skeletons

In [components/LeftSidebar.tsx](../../../../components/LeftSidebar.tsx):

**SSR'd unconditionally:**
- Logo, collapse toggle.
- Navigation items (Explore, Podcasts, Speakers).
- Divider.
- "Your Favorites" header (the section heading + the `+` add-favorites button).
- Filter pills carousel (All / Podcasts / Speakers / Campaigns).
- Search icon button + sort dropdown trigger.

**Client-only with skeleton:**
- The favorites *list contents* — including the `{userSignedIn && (...)}` gate at line 668 — moves inside a `<ClientOnly fallback={<FavoritesSkeleton />}>`. SSR renders the skeleton; hydrate either shows the real list, the empty-state CTA (signed in, no favorites), or nothing (signed out, since the existing `userSignedIn && ...` gate stays).
- `FavoritesSkeleton`:
  - Expanded view: 5 placeholder rows. Each row = 48×48 rounded square + two stacked text bars (~70% width, ~40% width).
  - Collapsed view: 5 round 32×32 placeholder squares stacked vertically with the existing 0.5 spacing.

The carousel scroll-state effects (`canScrollLeft` / `canScrollRight`) still need a mount measurement; that's existing client-only behavior and doesn't affect SSR layout.

### 5. TanStack Query for sidebar favorites

The `QueryClient` already exists at [pages/_app.tsx:122-132](../../../pages/_app.tsx) with `staleTime: 60 * 1000`. It lives in `useState`, so it persists across route changes — the cache survives client navigations.

**New hooks** under `hooks/queries/`:

`useFavoritePodcastsQuery.ts`:
```ts
export function useFavoritePodcastsQuery() {
  const { userInfo } = useAuthState();
  const userId = userInfo?.id;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["favorite-podcasts", userId],
    queryFn: () => fetcher(`/api/v2/podcast-favorites/${userId}?page=1&limit=10`),
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  useEffect(() => {
    const handler = () => queryClient.invalidateQueries({ queryKey: ["favorite-podcasts"] });
    window.addEventListener(PODCAST_FAVORITES_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PODCAST_FAVORITES_UPDATED_EVENT, handler);
  }, [queryClient]);

  return { favorites: query.data?.podcasts ?? [], isLoading: query.isLoading, error: query.error };
}
```

`useFavoriteSpeakersQuery.ts` — identical shape over the KOL-favorites endpoint, with whatever event name `useKOLFavorites` already broadcasts.

`useFavoritePodcastNominationsQuery.ts` — wraps the per-podcast nominations fetch currently inside `useFavoritePodcastsWithNominations`. `queryKey: ["favorite-podcast-nominations", podcastId]`, same staleTime/gcTime.

**Wiring:** Inside `LeftSidebar.tsx`, replace:
```ts
const { items: podcastItems, NominationsFetchers } = useFavoritePodcastsWithNominations();
const speakerItems = useFavoriteSpeakers(userSignedIn ? userInfo?.id : undefined);
```
with the new TanStack-backed equivalents that produce the same `FavoriteItem[]` shape. The existing `getAllItems` `useMemo` and downstream logic stay unchanged.

**Why this fixes "loads on every page":** Same query key + within `staleTime` returns from cache instantly, no network. Background revalidation only after 5 minutes. Logging out invalidates the userId-scoped key, so a different user on the same browser doesn't see stale data.

**Migration scope:** Only the three hooks the sidebar reads. The existing `usePodcastFavorites`, `useKOLFavorites`, `useFavoritePodcastsWithNominations`, `useFavoriteSpeakers` SWR hooks are still used elsewhere (favorites pages, profile pages) and stay as-is. We add new TanStack hooks rather than refactor the existing ones to keep blast radius small.

## Architecture summary

```
saveUserInfo()  ─────────►  localStorage (auth source of truth)
                       └─►  cookie: dlogos_signed_in=1  (SSR signal)

clearUserData() ─────────►  localStorage cleared
                       └─►  cookie cleared

_app.tsx getInitialProps:
  reads cookie → pageProps.initialAuthSignal: boolean
                                    │
                                    ▼
                            AppLayout (prop)
                                    │
                                    ▼
                            AppShell (prop)
                                    │
                                    ▼
              shouldShowAppShell — first-render decision

TopNavbar / LeftSidebar / Navbar:
  SSR full structure, no auth read
  ClientOnly wrappers around:
    - profile chip      (skeleton fallback)
    - admin dropdown    (no fallback)
    - auth slot         (skeleton fallback)
    - favorites list    (skeleton fallback)

TanStack Query (already initialized in _app.tsx):
  useFavoritePodcastsQuery        → ["favorite-podcasts", userId]
  useFavoriteSpeakersQuery        → ["favorite-speakers", userId]
  useFavoritePodcastNominationsQuery → ["favorite-podcast-nominations", podcastId]
  staleTime 5min, gcTime 30min, persists across route changes
```

## Files touched

**New:**
- `components/ui/ClientOnly.tsx`
- `hooks/queries/useFavoritePodcastsQuery.ts`
- `hooks/queries/useFavoriteSpeakersQuery.ts`
- `hooks/queries/useFavoritePodcastNominationsQuery.ts`

**Modified:**
- `utils/userStorage.ts` — set/clear cookie in `saveUserInfo` / `clearUserData`
- `pages/_app.tsx` — `getInitialProps`, thread `initialAuthSignal` to `AppLayout`
- `components/ui/layouts/AppLayout.tsx` — accept and forward `initialAuthSignal`
- `components/AppShell.tsx` — accept `initialAuthSignal`, use it as first-render value for shell-branch decision
- `components/Navbar.tsx` — drop `isClient` guard; wrap auth slot in `ClientOnly` + `AuthSlotSkeleton`
- `components/TopNavbar.tsx` — drop `isClient` guard; wrap profile chip in `ClientOnly` + `ProfileChipSkeleton`; wrap admin dropdown in `ClientOnly`
- `components/LeftSidebar.tsx` — wrap favorites list in `ClientOnly` + `FavoritesSkeleton`; switch favorites hooks to the new TanStack-backed ones

## Risks and mitigations

- **`getInitialProps` in `_app` opts out of static optimization.** Already noted. Most pages already SSR; impact should be minimal. Mitigation if it bites: move the cookie read into individual page `getServerSideProps` instead.
- **Hydration mismatch in TopNavbar/Navbar from `theme` or `isMac`.** `next-themes` handles theme via pre-hydration inline script — no mismatch. `isMac` only affects content inside an already-sized `<kbd>` — content swap, no layout shift.
- **Skeleton dimensions drift from real content.** Mitigation: skeletons live next to the components that own them, so changes are co-located. A single CSS rename in the real chip will be visible right next to its skeleton.
- **TanStack and SWR caching the same data.** They're separate caches with separate keys, but they hit the same endpoints. Acceptable — only the sidebar reads from TanStack; other consumers keep SWR. The endpoints handle their own concurrency; double-fetching at most once per user per 5-minute window is fine.
- **Cookie not set for users who logged in before this change ships.** They'll experience one more layout shift until they next sign in (or until the cookie gets backfilled). Mitigation: backfill on app mount inside `useAuthState`'s existing `useEffect` — when `getUserInfo()` returns a value but `document.cookie` doesn't contain `dlogos_signed_in=1`, write the cookie. One-time per user, no extra network. From the second page load onward they SSR correctly.

## Acceptance criteria

- A signed-in user cold-loading any non-landing page sees the top navbar and left sidebar in the first paint, with no positional shift on hydrate.
- Profile chip, admin dropdown, and favorites list render as skeletons during SSR + first paint, then content-swap once auth state and data resolve. No dimensional change during the swap (except the admin button for the small dLogos-staff cohort, which is acceptable per requirements).
- Navigating between /podcasts → /speakers → /podcasts does not refetch the favorites list within the 5-minute stale window.
- Logged-out users see no behavioral change on landing pages or app pages.
- Logout clears both `localStorage` user data and the `dlogos_signed_in` cookie.
