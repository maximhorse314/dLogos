# Episode Engagement Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Favorites everywhere (cards / hero / profile shelf), share-a-moment with `?t=` deep-links, and notes on profiles — frontend first (Round 1, demoed on localhost), backend enrichment after user sign-off (Round 2).

**Architecture:** One TanStack saves layer with analytics captured at the mutation chokepoint; one `EpisodeSaveButton` mounted on every surface; moment share rides the existing `useShare` chokepoint (`contentType: "clip"`) and the existing player context (`getCurrentSeconds`/`seekTo`). Round 2 adds the notes/watchlist API surface and the OG quote-card pipeline. Spec: `docs/superpowers/specs/2026-07-01-episode-engagement-design.md`.

**Tech Stack:** Next.js Pages Router, TanStack Query (new data code; SWR is legacy), Radix/Tailwind, jest + RTL (`components/podcast/v3/__tests__/` pattern), Playwright vs `localhost:3100`.

## Global Constraints

- Worktree tooling: run everything from inside the worktree with `export PATH="/Users/ankit/.nvm/versions/node/v22.19.0/bin:$PATH"` and `./node_modules/.bin/{jest,tsc,eslint}` (node_modules is a symlink to the main checkout).
- `npx tsc --noEmit` runs ONCE per round (user preference), not per task. ESLint: `--no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .`.
- New data fetching = TanStack Query only; keys live in `lib/queryKeys.ts`. Never inline event names — keys in `constants/analyticsEvents.ts`; register every new event in `docs/analytics-events.md` in the same change.
- All sharing goes through `hooks/useShare.ts` — never hand-rolled intents/clipboard (ESLint-enforced).
- Commit after each task (no push). Naming deviation from spec (approved rationale): `EpisodeFavoriteButton` is generalized to **`EpisodeSaveButton`** with a `kind` prop so the hero watchlist button reuses it (DRY).
- **Round-2 spec deviation:** profile Watchlist tab is **owner-only** — the activity API deliberately keeps watchlist private (`pages/api/v2/episode-activity/[profileId].ts:10-11`).
- Round 1 pauses at Task 7 for the user's localhost review before any Round-2 work.

---

## ROUND 1 — Frontend (existing APIs only, plus one additive read field)

### Task 1: TanStack episode-saves layer + analytics chokepoint

**Files:**
- Modify: `lib/queryKeys.ts` (append)
- Modify: `constants/analyticsEvents.ts` (add `episode` group)
- Create: `hooks/queries/useEpisodeSaves.ts`
- Test: `hooks/queries/__tests__/useEpisodeSaves.test.tsx`
- Modify: `docs/analytics-events.md` (register event)

**Interfaces:**
- Consumes: `episodeApiFetch<T>(url, init?)` from `@/hooks/episodeApi`; `useAuthState().userSignedIn`; `captureEvent(name, props)` from `@/utils/analytics`.
- Produces (later tasks import these exact names from `@/hooks/queries/useEpisodeSaves`):
  - `type SavesData = { watchlist: boolean; favorite: boolean }`
  - `type SaveKind = "watchlist" | "favorite"`
  - `type SaveSurface = "episode_card" | "episode_hero" | "profile_shelf"`
  - `useEpisodeSaves(episodeId: string | null): UseQueryResult<SavesData>`
  - `useToggleEpisodeSave(episodeId: string): UseMutationResult<void, Error, { kind: SaveKind; surface: SaveSurface }>`
  - `episodeKeys.saves(episodeId)` from `@/lib/queryKeys`

- [ ] **Step 1: Write the failing tests**

```tsx
// hooks/queries/__tests__/useEpisodeSaves.test.tsx
import React from "react";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEpisodeSaves, useToggleEpisodeSave } from "../useEpisodeSaves";

const mockFetch = jest.fn();
jest.mock("@/hooks/episodeApi", () => ({
  episodeApiFetch: (...args: unknown[]) => mockFetch(...args),
}));
const mockCapture = jest.fn();
jest.mock("@/utils/analytics", () => ({
  captureEvent: (...args: unknown[]) => mockCapture(...args),
}));
let signedIn = true;
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: signedIn }),
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  signedIn = true;
});

test("fetches saves when signed in", async () => {
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: true });
  const { result } = renderHook(() => useEpisodeSaves("ep-1"), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual({ watchlist: false, favorite: true }));
  expect(mockFetch).toHaveBeenCalledWith("/api/v2/episodes/ep-1/saves");
});

test("does not fetch when signed out", async () => {
  signedIn = false;
  renderHook(() => useEpisodeSaves("ep-1"), { wrapper });
  await new Promise((r) => setTimeout(r, 20));
  expect(mockFetch).not.toHaveBeenCalled();
});

test("toggle applies optimistic flip, posts, and fires the analytics event", async () => {
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: false }); // initial GET
  mockFetch.mockResolvedValueOnce(undefined); // POST
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: true }); // refetch
  const { result } = renderHook(
    () => ({ q: useEpisodeSaves("ep-1"), m: useToggleEpisodeSave("ep-1") }),
    { wrapper }
  );
  await waitFor(() => expect(result.current.q.data).toBeDefined());
  act(() => result.current.m.mutate({ kind: "favorite", surface: "episode_card" }));
  await waitFor(() => expect(result.current.q.data?.favorite).toBe(true)); // optimistic
  await waitFor(() =>
    expect(mockFetch).toHaveBeenCalledWith("/api/v2/episodes/ep-1/saves", {
      method: "POST",
      body: JSON.stringify({ kind: "favorite" }),
    })
  );
  expect(mockCapture).toHaveBeenCalledWith("episode_v1:save_toggled", {
    episode_id: "ep-1",
    kind: "favorite",
    active: true,
    surface: "episode_card",
  });
});

test("toggle rolls back the optimistic flip on error", async () => {
  mockFetch.mockResolvedValueOnce({ watchlist: false, favorite: true }); // initial GET
  mockFetch.mockRejectedValueOnce(new Error("boom")); // DELETE fails
  const { result } = renderHook(
    () => ({ q: useEpisodeSaves("ep-1"), m: useToggleEpisodeSave("ep-1") }),
    { wrapper }
  );
  await waitFor(() => expect(result.current.q.data?.favorite).toBe(true));
  act(() => result.current.m.mutate({ kind: "favorite", surface: "episode_hero" }));
  await waitFor(() => expect(result.current.m.isError).toBe(true));
  expect(result.current.q.data?.favorite).toBe(true); // rolled back
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `./node_modules/.bin/jest hooks/queries/__tests__/useEpisodeSaves.test.tsx`
Expected: FAIL — `Cannot find module '../useEpisodeSaves'`.

- [ ] **Step 3: Implement registries + hook**

Append to `lib/queryKeys.ts`:

```ts
export const episodeKeys = {
  saves: (episodeId: string) => ["episode", "saves", episodeId] as const,
} as const;
```

In `constants/analyticsEvents.ts`, add below the `share` group (inside `ANALYTICS_EVENTS`):

```ts
  /** Episode engagement — capture lives in the TanStack mutation chokepoint
   *  (`hooks/queries/useEpisodeSaves.ts`), so every mount inherits it. */
  episode: {
    /** Favorite/watchlist toggled anywhere (props: episode_id, kind, active, surface). */
    saveToggled: "episode_v1:save_toggled",
  },
```

Create `hooks/queries/useEpisodeSaves.ts`:

```ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { episodeApiFetch } from "@/hooks/episodeApi";
import { useAuthState } from "@/hooks/useAuthState";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { episodeKeys } from "@/lib/queryKeys";

export type SavesData = { watchlist: boolean; favorite: boolean };
export type SaveKind = "watchlist" | "favorite";
export type SaveSurface = "episode_card" | "episode_hero" | "profile_shelf";

const EMPTY: SavesData = { watchlist: false, favorite: false };

/** Current user's save state for one episode. Disabled when signed out (no 401 spam). */
export function useEpisodeSaves(episodeId: string | null) {
  const { userSignedIn } = useAuthState();
  return useQuery({
    queryKey: episodeKeys.saves(episodeId ?? "none"),
    queryFn: () => episodeApiFetch<SavesData>(`/api/v2/episodes/${episodeId}/saves`),
    enabled: !!episodeId && userSignedIn,
    staleTime: 30_000,
  });
}

/**
 * Optimistic favorite/watchlist toggle. THE chokepoint: every surface mounts
 * this, so `episode_v1:save_toggled` capture here covers all of them.
 */
export function useToggleEpisodeSave(episodeId: string) {
  const queryClient = useQueryClient();
  const key = episodeKeys.saves(episodeId);
  return useMutation({
    mutationFn: async ({ kind }: { kind: SaveKind; surface: SaveSurface }) => {
      const current = queryClient.getQueryData<SavesData>(key) ?? EMPTY;
      // NOTE: read BEFORE onMutate has flipped it? onMutate runs first — so
      // derive intent from the pre-flip snapshot passed via context instead.
      void current;
    },
    onMutate: async ({ kind, surface }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<SavesData>(key) ?? EMPTY;
      const nextActive = !previous[kind];
      queryClient.setQueryData<SavesData>(key, { ...previous, [kind]: nextActive });
      captureEvent(ANALYTICS_EVENTS.episode.saveToggled, {
        episode_id: episodeId,
        kind,
        active: nextActive,
        surface,
      });
      return { previous, nextActive };
    },
    onError: (_err, _vars, context) => {
      if (context) queryClient.setQueryData<SavesData>(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
```

Then replace the placeholder `mutationFn` so the network call uses the pre-flip state (full final version):

```ts
    mutationFn: async ({ kind }: { kind: SaveKind; surface: SaveSurface }) => {
      // onMutate already flipped the cache; the flipped value IS the intent.
      const flipped = queryClient.getQueryData<SavesData>(key) ?? EMPTY;
      if (flipped[kind]) {
        await episodeApiFetch(`/api/v2/episodes/${episodeId}/saves`, {
          method: "POST",
          body: JSON.stringify({ kind }),
        });
      } else {
        await episodeApiFetch(`/api/v2/episodes/${episodeId}/saves?kind=${kind}`, {
          method: "DELETE",
        });
      }
    },
```

Register in `docs/analytics-events.md` under a new "Episodes" feature-set heading:

```md
## Episodes

| Event | Fired from | Props | Meaning |
|---|---|---|---|
| `episode_v1:save_toggled` | `hooks/queries/useEpisodeSaves.ts` (mutation chokepoint — all surfaces inherit) | `episode_id`, `kind` (`favorite`\|`watchlist`), `active`, `surface` (`episode_card`\|`episode_hero`\|`profile_shelf`) | User toggled an episode save |
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `./node_modules/.bin/jest hooks/queries/__tests__/useEpisodeSaves.test.tsx`
Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add lib/queryKeys.ts constants/analyticsEvents.ts hooks/queries/useEpisodeSaves.ts hooks/queries/__tests__/useEpisodeSaves.test.tsx docs/analytics-events.md
git commit -m "feat(episodes): TanStack saves layer with optimistic toggle + analytics chokepoint"
```

### Task 2: `EpisodeSaveButton` (heart / pill, auth-gated)

**Files:**
- Create: `components/episode/EpisodeSaveButton.tsx`
- Test: `components/episode/__tests__/EpisodeSaveButton.test.tsx`

**Interfaces:**
- Consumes: Task 1 hooks; `useAuthState`; `AuthenticationDialog` (same props as in `components/episode/SaveButtons.tsx:103-110`).
- Produces: `EpisodeSaveButton({ episodeId, kind, surface, variant = "icon", className }: { episodeId: string; kind: SaveKind; surface: SaveSurface; variant?: "icon" | "pill"; className?: string })`
  - `variant="icon"`: round glassy heart/bookmark button for artwork corners.
  - `variant="pill"`: labeled pill (hero) — favorite: "Favorite"/"Favorited"; watchlist: "Listen later"/"Saved".

- [ ] **Step 1: Write the failing tests**

```tsx
// components/episode/__tests__/EpisodeSaveButton.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { EpisodeSaveButton } from "../EpisodeSaveButton";

const mockMutate = jest.fn();
let savesData: { watchlist: boolean; favorite: boolean } | undefined = {
  watchlist: false,
  favorite: false,
};
jest.mock("@/hooks/queries/useEpisodeSaves", () => ({
  useEpisodeSaves: () => ({ data: savesData }),
  useToggleEpisodeSave: () => ({ mutate: mockMutate, isPending: false }),
}));
let signedIn = true;
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: signedIn }),
}));
jest.mock("@/components/auth/AuthenticationDialog", () => ({
  AuthenticationDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="auth-dialog" /> : null,
}));

beforeEach(() => {
  jest.clearAllMocks();
  signedIn = true;
  savesData = { watchlist: false, favorite: false };
});

test("signed-in click toggles with kind and surface", () => {
  render(
    <EpisodeSaveButton episodeId="ep-1" kind="favorite" surface="episode_card" />
  );
  fireEvent.click(screen.getByRole("button", { name: /favorite/i }));
  expect(mockMutate).toHaveBeenCalledWith({ kind: "favorite", surface: "episode_card" });
});

test("signed-out click opens the auth dialog instead of mutating", () => {
  signedIn = false;
  render(
    <EpisodeSaveButton episodeId="ep-1" kind="favorite" surface="episode_card" />
  );
  fireEvent.click(screen.getByRole("button", { name: /favorite/i }));
  expect(mockMutate).not.toHaveBeenCalled();
  expect(screen.getByTestId("auth-dialog")).toBeInTheDocument();
});

test("active favorite renders pressed state", () => {
  savesData = { watchlist: false, favorite: true };
  render(
    <EpisodeSaveButton episodeId="ep-1" kind="favorite" surface="episode_hero" variant="pill" />
  );
  const btn = screen.getByRole("button", { name: /favorited/i });
  expect(btn).toHaveAttribute("aria-pressed", "true");
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `./node_modules/.bin/jest components/episode/__tests__/EpisodeSaveButton.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the component**

```tsx
// components/episode/EpisodeSaveButton.tsx
"use client";

import React, { useState } from "react";
import { Bookmark, Heart } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import {
  useEpisodeSaves,
  useToggleEpisodeSave,
  type SaveKind,
  type SaveSurface,
} from "@/hooks/queries/useEpisodeSaves";

interface EpisodeSaveButtonProps {
  episodeId: string;
  kind: SaveKind;
  surface: SaveSurface;
  /** icon = round overlay button (cards); pill = labeled button (hero). */
  variant?: "icon" | "pill";
  className?: string;
}

const LABELS: Record<SaveKind, { idle: string; active: string }> = {
  favorite: { idle: "Favorite", active: "Favorited" },
  watchlist: { idle: "Listen later", active: "Saved" },
};

export function EpisodeSaveButton({
  episodeId,
  kind,
  surface,
  variant = "icon",
  className = "",
}: EpisodeSaveButtonProps) {
  const { userSignedIn } = useAuthState();
  const { data: saves } = useEpisodeSaves(episodeId);
  const toggle = useToggleEpisodeSave(episodeId);
  const [authOpen, setAuthOpen] = useState(false);

  const active = saves?.[kind] ?? false;
  const Icon = kind === "favorite" ? Heart : Bookmark;
  const label = active ? LABELS[kind].active : LABELS[kind].idle;

  function onClick(e: React.MouseEvent) {
    // Cards live inside links — a save must never navigate.
    e.preventDefault();
    e.stopPropagation();
    if (!userSignedIn) {
      setAuthOpen(true);
      return;
    }
    toggle.mutate({ kind, surface });
  }

  return (
    <>
      {variant === "icon" ? (
        <button
          onClick={onClick}
          aria-label={label}
          aria-pressed={active}
          className={`flex h-8 w-8 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm transition-colors hover:bg-black/60 ${
            active ? "text-rose-400" : "text-white/80 hover:text-white"
          } ${className}`}
        >
          <Icon className="h-4 w-4" fill={active ? "currentColor" : "none"} />
        </button>
      ) : (
        <button
          onClick={onClick}
          aria-label={label}
          aria-pressed={active}
          className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-all ${
            active
              ? kind === "favorite"
                ? "border-rose-400 bg-rose-50 text-rose-500 dark:bg-rose-950/20"
                : "border-dld-violet bg-dld-violet/10 text-dld-violet"
              : "border-gray-200 bg-white text-gray-600 hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:bg-transparent dark:text-gray-400"
          } ${className}`}
        >
          <Icon className="h-4 w-4" fill={active ? "currentColor" : "none"} />
          <span>{label}</span>
        </button>
      )}
      <AuthenticationDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onComplete={() => setAuthOpen(false)}
        title="Sign in to save episodes"
        description="Create an account or sign in to save episodes for later."
        allowEditEmail
      />
    </>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `./node_modules/.bin/jest components/episode/__tests__/EpisodeSaveButton.test.tsx`
Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add components/episode/EpisodeSaveButton.tsx components/episode/__tests__/EpisodeSaveButton.test.tsx
git commit -m "feat(episodes): shared EpisodeSaveButton (icon/pill, auth-gated)"
```

### Task 3: hearts on episode cards (+ additive `id` in episodes-rss)

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/episodes-rss.ts` (add `id` to the DB-path select + payload)
- Modify: `interfaces/podcast.ts` (RssEpisode: add optional `id`)
- Modify: `components/podcast/v3/types.ts` (V3Episode: add `dbId?: string | null`)
- Modify: `components/podcast/v3/v3DataMappers.ts` (map `dbId: ep.id ?? null`)
- Modify: `components/podcast/v3/V3LatestEpisodes.tsx` (mount heart on artwork when `dbId` present)
- Test: extend `components/podcast/v3/__tests__/episodeLinks.test.tsx`

**Interfaces:**
- Consumes: `EpisodeSaveButton` (Task 2).
- Produces: `V3Episode.dbId?: string | null` (the `episodes.id` UUID; `V3Episode.id` stays the RSS guid).

- [ ] **Step 1: Write the failing tests** (append to `episodeLinks.test.tsx`; mock the save button module at top of file)

```tsx
jest.mock("@/components/episode/EpisodeSaveButton", () => ({
  EpisodeSaveButton: ({ episodeId }: { episodeId: string }) => (
    <div data-testid="save-heart" data-episode-id={episodeId} />
  ),
}));
```

```tsx
describe("V3LatestEpisodes favorite hearts", () => {
  test("renders a heart bound to the DB id when the episode is synced", () => {
    render(
      <V3LatestEpisodes
        podcastId="pod-1"
        podcastSlug="my-pod"
        initialEpisodes={[rssEpisode({ slug: "ep-1-slug", id: "uuid-1" })]}
      />
    );
    expect(screen.getByTestId("save-heart")).toHaveAttribute("data-episode-id", "uuid-1");
  });

  test("no heart for live-parsed episodes without a DB id", () => {
    render(
      <V3LatestEpisodes podcastId="pod-1" podcastSlug="my-pod" initialEpisodes={[rssEpisode()]} />
    );
    expect(screen.queryByTestId("save-heart")).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `./node_modules/.bin/jest components/podcast/v3/__tests__/episodeLinks.test.tsx`
Expected: new tests FAIL (no heart rendered; `id` not a known RssEpisode field is fine at runtime).

- [ ] **Step 3: Implement**

`interfaces/podcast.ts` — inside `RssEpisode`, after `slug`:

```ts
  /** episodes.id (UUID) — only present once synced to the DB; enables card-level saves. */
  id?: string;
```

`pages/api/v2/podcasts/[id]/episodes-rss.ts` — DB-path select gains `id`:

```ts
      .select(
        "id, guid, title, description, date_published, duration_seconds, audio_url, episode_url, image_url, slug",
        { count: "exact" }
      )
```

and the mapped payload gains:

```ts
            id: e.id, // additive — enables card-level saves; RSS-parse path omits it
```

`components/podcast/v3/types.ts` — `V3Episode` gains:

```ts
  /** episodes.id UUID when DB-synced (null for live-parsed) — needed for saves. */
  dbId?: string | null;
```

`v3DataMappers.ts` — `mapRssToV3Episodes` gains:

```ts
    dbId: ep.id ?? null,
```

`V3LatestEpisodes.tsx` — import `{ EpisodeSaveButton }` and render inside the artwork container, after the Featured badge block (top-right corner, above the overlay link):

```tsx
                  {ep.dbId && (
                    <div className="absolute top-2 right-2 z-10">
                      <EpisodeSaveButton
                        episodeId={ep.dbId}
                        kind="favorite"
                        surface="episode_card"
                      />
                    </div>
                  )}
```

- [ ] **Step 4: Run the suite**

Run: `./node_modules/.bin/jest components/podcast/v3/__tests__/episodeLinks.test.tsx`
Expected: all pass (existing 4 + new 2).

- [ ] **Step 5: Commit**

```bash
git add interfaces/podcast.ts "pages/api/v2/podcasts/[id]/episodes-rss.ts" components/podcast/v3/types.ts components/podcast/v3/v3DataMappers.ts components/podcast/v3/V3LatestEpisodes.tsx components/podcast/v3/__tests__/episodeLinks.test.tsx
git commit -m "feat(episodes): one-tap favorite hearts on podcast-page episode cards"
```

### Task 4: promote saves into the episode-page hero

**Files:**
- Modify: `components/episode/EpisodeHero.tsx` (mount pills under the player)
- Modify: consumer of `components/episode/SaveButtons.tsx` (locate via `grep -rn "SaveButtons" components pages`; expected: the right rail / episode page) — remove that mount
- Delete: `components/episode/SaveButtons.tsx`
- Test: `components/episode/__tests__/EpisodeHero.saves.test.tsx`

**Interfaces:**
- Consumes: `EpisodeSaveButton` (Task 2); `EpisodePageData` (hero already receives it; `data.episode.id` is the UUID).

- [ ] **Step 1: Write the failing test**

```tsx
// components/episode/__tests__/EpisodeHero.saves.test.tsx
import React from "react";
import { render, screen } from "@testing-library/react";
import { EpisodeHero } from "../EpisodeHero";

jest.mock("@/components/episode/EpisodeSaveButton", () => ({
  EpisodeSaveButton: ({ kind, surface }: { kind: string; surface: string }) => (
    <div data-testid={`save-${kind}`} data-surface={surface} />
  ),
}));
jest.mock("@/hooks/useEpisodeComments", () => ({
  useEpisodeComments: () => ({ comments: { comments: [] } }),
}));
jest.mock("../EpisodeWaveformPlayer", () => ({
  EpisodeWaveformPlayer: () => <div data-testid="player" />,
}));

const data: any = {
  episode: { id: "uuid-1", title: "Ep", description: "", image_url: null, audio_url: "https://a/x.mp3", date_published: null, duration_seconds: 60 },
  podcast: { id: "p", slug: "pod", name: "Pod", image_url: null },
  rating: { average: null, count: 0 },
  reviews: [],
  campaignGuest: null,
  takeaways: [],
  chapters: [],
};

test("hero mounts favorite + watchlist pills on the episode_hero surface", () => {
  render(<EpisodeHero data={data} />);
  expect(screen.getByTestId("save-favorite")).toHaveAttribute("data-surface", "episode_hero");
  expect(screen.getByTestId("save-watchlist")).toHaveAttribute("data-surface", "episode_hero");
});
```

- [ ] **Step 2: Run to verify failure** — `./node_modules/.bin/jest components/episode/__tests__/EpisodeHero.saves.test.tsx` → FAIL (no pills).

- [ ] **Step 3: Implement.** In `EpisodeHero.tsx`, import `EpisodeSaveButton`, then directly below the `EpisodeWaveformPlayer` mount (right column) add:

```tsx
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <EpisodeSaveButton episodeId={episode.id} kind="favorite" surface="episode_hero" variant="pill" />
              <EpisodeSaveButton episodeId={episode.id} kind="watchlist" surface="episode_hero" variant="pill" />
            </div>
```

Find the old mount (`grep -rn "SaveButtons" components pages`), remove it and its import, delete `components/episode/SaveButtons.tsx`. If the legacy SWR hook `hooks/useEpisodeSaves.ts` now has zero consumers (`grep -rn "hooks/useEpisodeSaves" --include='*.ts*'`), delete it too (SWR-retirement rule).

- [ ] **Step 4: Run** `./node_modules/.bin/jest components/episode` → all episode component tests pass.

- [ ] **Step 5: Commit**

```bash
git add -A components/episode hooks/useEpisodeSaves.ts
git commit -m "feat(episodes): promote favorite/watchlist pills into the hero; retire SaveButtons + legacy SWR hook"
```

### Task 5: share-a-moment (`?t=` deep-link, popover, seek-on-land)

**Files:**
- Create: `lib/episodes/momentParam.ts` (pure helpers)
- Test: `lib/__tests__/momentParam.test.ts`
- Create: `components/episode/ShareMomentButton.tsx`
- Test: `components/episode/__tests__/ShareMomentButton.test.tsx`
- Modify: `components/episode/EpisodeHero.tsx` (mount next to the save pills)
- Modify: `pages/podcasts/[slug]/episodes/[episodeSlug].tsx` (seek on `?t=`)

**Interfaces:**
- Consumes: `useEpisodePlayer().getCurrentSeconds() / seekTo(seconds, autoplay)`; `useShare` (`target: { kind: "content", contentType: "clip", contentId, title, url }`); `formatMs` from `@/lib/episodes/time`.
- Produces:
  - `parseTimeParam(raw: string | string[] | undefined): number | null` — accepts positive integer seconds; null otherwise.
  - `buildMomentPath(podcastSlug: string, episodeSlug: string, seconds: number): string` → `/podcasts/<p>/episodes/<e>?t=<s>`
  - `ShareMomentButton({ episode, podcast }: { episode: { id: string; title: string; slug: string }; podcast: { slug: string; name: string } })`

- [ ] **Step 1: Failing tests for the pure helpers**

```ts
// lib/__tests__/momentParam.test.ts
import { parseTimeParam, buildMomentPath } from "@/lib/episodes/momentParam";

test.each([
  ["754", 754],
  ["0", 0],
  [["90", "12"], 90],
  ["-5", null],
  ["12.5", null],
  ["abc", null],
  [undefined, null],
])("parseTimeParam(%p) → %p", (raw, expected) => {
  expect(parseTimeParam(raw as any)).toBe(expected);
});

test("buildMomentPath", () => {
  expect(buildMomentPath("pod", "ep", 754)).toBe("/podcasts/pod/episodes/ep?t=754");
});
```

- [ ] **Step 2: Run to verify failure** — `./node_modules/.bin/jest lib/__tests__/momentParam.test.ts` → FAIL (module missing).

- [ ] **Step 3: Implement helpers**

```ts
// lib/episodes/momentParam.ts
/** Parse ?t= (whole seconds ≥ 0). Arrays take the first value; anything else → null. */
export function parseTimeParam(raw: string | string[] | undefined): number | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v === undefined || !/^\d+$/.test(v)) return null;
  return parseInt(v, 10);
}

export function buildMomentPath(podcastSlug: string, episodeSlug: string, seconds: number): string {
  return `/podcasts/${podcastSlug}/episodes/${episodeSlug}?t=${seconds}`;
}
```

Run the helper test → PASS.

- [ ] **Step 4: Failing test for the button**

```tsx
// components/episode/__tests__/ShareMomentButton.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { ShareMomentButton } from "../ShareMomentButton";

const mockShare = jest.fn();
let boundTarget: any = null;
jest.mock("@/hooks/useShare", () => ({
  useShare: (opts: any) => {
    boundTarget = opts;
    return { share: mockShare, copied: false, canNativeShare: false };
  },
}));
jest.mock("../playerContext", () => ({
  useEpisodePlayer: () => ({ getCurrentSeconds: () => 92, seekTo: jest.fn() }),
}));

const episode = { id: "uuid-1", title: "Great Ep", slug: "great-ep" };
const podcast = { slug: "pod", name: "Pod" };

test("opens at the playhead and shares a clip target with the ?t= url", () => {
  render(<ShareMomentButton episode={episode} podcast={podcast} />);
  fireEvent.click(screen.getByRole("button", { name: /share this moment/i }));
  expect(screen.getByText("1:32")).toBeInTheDocument(); // captured playhead
  fireEvent.click(screen.getByRole("button", { name: /copy link/i }));
  expect(mockShare).toHaveBeenCalledWith("copy_link");
  expect(boundTarget.target).toMatchObject({ kind: "content", contentType: "clip", contentId: "uuid-1" });
  expect(boundTarget.url).toContain("/podcasts/pod/episodes/great-ep?t=92");
});

test("nudge buttons adjust the timestamp", () => {
  render(<ShareMomentButton episode={episode} podcast={podcast} />);
  fireEvent.click(screen.getByRole("button", { name: /share this moment/i }));
  fireEvent.click(screen.getByRole("button", { name: /back 5 seconds/i }));
  expect(screen.getByText("1:27")).toBeInTheDocument();
});
```

- [ ] **Step 5: Run to verify failure**, then implement:

```tsx
// components/episode/ShareMomentButton.tsx
"use client";

import React, { useMemo, useState } from "react";
import { Link2, Minus, Plus, Scissors } from "lucide-react";
import { useEpisodePlayer } from "./playerContext";
import { useShare } from "@/hooks/useShare";
import { buildMomentPath } from "@/lib/episodes/momentParam";
import { formatMs } from "@/lib/episodes/time";

interface ShareMomentButtonProps {
  episode: { id: string; title: string; slug: string };
  podcast: { slug: string; name: string };
}

export function ShareMomentButton({ episode, podcast }: ShareMomentButtonProps) {
  const { getCurrentSeconds } = useEpisodePlayer();
  const [open, setOpen] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const url = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz";
    return `${origin}${buildMomentPath(podcast.slug, episode.slug, seconds)}`;
  }, [podcast.slug, episode.slug, seconds]);

  const { share, copied } = useShare({
    target: { kind: "content", contentType: "clip", contentId: episode.id, title: episode.title, url },
    surface: "episode_hero",
    url,
    text: `A moment worth hearing — ${episode.title} (${podcast.name}) @ ${formatMs(seconds * 1000)}`,
  });

  function openAtPlayhead() {
    setSeconds(Math.max(0, Math.floor(getCurrentSeconds())));
    setOpen((o) => !o);
  }

  return (
    <div className="relative">
      <button
        onClick={openAtPlayhead}
        aria-label="Share this moment"
        className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 transition-all hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:bg-transparent dark:text-gray-400"
      >
        <Scissors className="h-4 w-4" />
        <span>Share this moment</span>
      </button>

      {open && (
        <div className="absolute left-0 top-full z-20 mt-2 w-64 rounded-xl border border-gray-200 bg-white p-4 shadow-lg dark:border-dld-white/10 dark:bg-[#111]">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Moment</p>
          <div className="mt-2 flex items-center justify-center gap-3">
            <button
              aria-label="Back 5 seconds"
              onClick={() => setSeconds((s) => Math.max(0, s - 5))}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:text-dld-violet dark:border-dld-white/10"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[3.5rem] text-center text-lg font-bold tabular-nums">
              {formatMs(seconds * 1000)}
            </span>
            <button
              aria-label="Forward 5 seconds"
              onClick={() => setSeconds((s) => s + 5)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:text-dld-violet dark:border-dld-white/10"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            aria-label="Copy link"
            onClick={() => share("copy_link")}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-dld-violet px-3 py-2 text-sm font-medium text-white hover:bg-dld-violet/90"
          >
            <Link2 className="h-4 w-4" />
            {copied ? "Copied!" : "Copy moment link"}
          </button>
          <div className="mt-2 flex justify-center gap-2">
            <button onClick={() => share("x")} className="rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-400">Post on X</button>
            <button onClick={() => share("whatsapp")} className="rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-400">WhatsApp</button>
          </div>
        </div>
      )}
    </div>
  );
}
```

Note: confirm `useShare`'s option names against `hooks/useShare.ts` while implementing (`target`, `surface`, `url`, `text` — adjust to the hook's actual signature if it differs; the test's `boundTarget` assertion pins it).

- [ ] **Step 6: Mount + seek-on-land.** In `EpisodeHero.tsx` add `<ShareMomentButton episode={{ id: episode.id, title: episode.title, slug: episode.slug }} podcast={{ slug: podcast.slug, name: podcast.name }} />` inside the same pills row from Task 4. In `pages/podcasts/[slug]/episodes/[episodeSlug].tsx`, inside a component that lives under `EpisodePlayerProvider`, add:

```tsx
function SeekFromQuery() {
  const router = useRouter();
  const { seekTo } = useEpisodePlayer();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !router.isReady) return;
    const t = parseTimeParam(router.query.t);
    if (t !== null) {
      done.current = true;
      // Prime the waveform at the moment; never autoplay from a link.
      const id = setTimeout(() => seekTo(t, false), 400);
      return () => clearTimeout(id);
    }
  }, [router.isReady, router.query.t, seekTo]);
  return null;
}
```

Mount `<SeekFromQuery />` as the first child of `EpisodePlayerProvider`. (The 400ms delay lets the audio element register; `seekTo` no-ops safely if it hasn't.)

- [ ] **Step 7: Run all new tests** — `./node_modules/.bin/jest components/episode lib/__tests__/momentParam.test.ts` → PASS.

- [ ] **Step 8: Commit**

```bash
git add lib/episodes/momentParam.ts lib/__tests__/momentParam.test.ts components/episode/ShareMomentButton.tsx components/episode/__tests__/ShareMomentButton.test.tsx components/episode/EpisodeHero.tsx "pages/podcasts/[slug]/episodes/[episodeSlug].tsx"
git commit -m "feat(episodes): share-a-moment popover + ?t= deep-link seek (clip target via useShare)"
```

### Task 6: richer profile favorites shelf

**Files:**
- Modify: `components/profile/EpisodeActivitySections.tsx`
- Test: `components/profile/__tests__/EpisodeActivitySections.test.tsx`

**Interfaces:**
- Consumes: existing `/api/v2/episode-activity/[profileId]` response `{ favorites, ratings }` (unchanged in Round 1).

- [ ] **Step 1: Failing test** — count badge in the header and heart on tiles:

```tsx
// components/profile/__tests__/EpisodeActivitySections.test.tsx
import React from "react";
import { render, screen } from "@testing-library/react";
import { EpisodeActivitySections } from "../EpisodeActivitySections";

jest.mock("swr", () => ({
  __esModule: true,
  default: () => ({
    data: {
      favorites: [
        { created_at: "2026-07-01", episode: { id: "e1", slug: "ep-1", title: "Ep One", image_url: null, podcast: { slug: "pod", name: "Pod", image_url: null } } },
      ],
      ratings: [],
    },
  }),
}));
jest.mock("@/components/episode/EpisodeSaveButton", () => ({
  EpisodeSaveButton: () => <div data-testid="shelf-heart" />,
}));

test("shelf shows the favorites count and a heart per tile", () => {
  render(<EpisodeActivitySections profileId="p1" />);
  expect(screen.getByText(/favorite episodes/i)).toBeInTheDocument();
  expect(screen.getByText("1")).toBeInTheDocument(); // count badge
  expect(screen.getByTestId("shelf-heart")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run to verify failure**, then implement: in the favorites section header render `title={"Favorite episodes"}` plus a count chip next to it (`<span className="ml-2 rounded-full bg-dld-violet/10 px-2 py-0.5 text-xs font-semibold text-dld-violet">{favorites.length}</span>` — pass via the header's children/right slot consistent with `V3SectionHeader`'s API), and inside each tile add `<div className="absolute top-2 right-2"><EpisodeSaveButton episodeId={f.episode.id} kind="favorite" surface="profile_shelf" /></div>` (make the tile wrapper `relative`).

- [ ] **Step 3: Run** `./node_modules/.bin/jest components/profile` → PASS.

- [ ] **Step 4: Commit**

```bash
git add components/profile/EpisodeActivitySections.tsx components/profile/__tests__/EpisodeActivitySections.test.tsx
git commit -m "feat(profile): favorites shelf gets counts + in-place hearts"
```

### Task 7: Round-1 gate — full verify + localhost demo ⏸️

- [ ] Run the full affected suite: `./node_modules/.bin/jest components lib hooks` → all green.
- [ ] Type-check once: `./node_modules/.bin/tsc --noEmit` → clean.
- [ ] Lint changed files with the worktree flags → clean.
- [ ] Dev server on :3100 (already running; restart if dead) — Playwright pass (NODE_PATH to main checkout):
  - Podcast page `modern-wisdom-87ba05d4`: heart visible on card artwork; click → auth dialog when signed out. Screenshot section.
  - Episode page: favorite/watchlist pills + Share-this-moment under the player; popover opens with timestamp + nudges; copy-link works. Screenshot.
  - Episode page with `?t=92`: waveform primed at 1:32 (assert `audio.currentTime` via `page.evaluate`). Screenshot.
  - A profile with favorites (sign-in-dependent; if no session available, screenshot the shelf markup via mocked data in Storybook-less RTL is already covered — demo what's reachable).
- [ ] Commit any fixups, then **STOP and hand the user the localhost URLs + screenshots for review. Round 2 does not start without their go.**

---

## ROUND 2 — Backend + enrichment (starts only after Round-1 sign-off)

### Task 8: notes on profiles (activity API + section) & owner-only watchlist

**Files:**
- Modify: `pages/api/v2/episode-activity/[profileId].ts`
- Create: `pages/api/v2/episodes/my-watchlist.ts`
- Modify: `components/profile/EpisodeActivitySections.tsx`
- Test: `components/profile/__tests__/EpisodeActivitySections.notes.test.tsx`, `lib/__tests__` route tests colocated per API-test conventions if present

**Interfaces:**
- Produces: activity response gains `notes: Array<{ content: string; timestamp_ms: number | null; created_at: string; episode: {...same join as favorites} }>`; new authed `GET /api/v2/episodes/my-watchlist` → `{ items: [same shape as favorites] }` for the signed-in profile only.

- [ ] Add to the activity route's `Promise.all` (public — comments are public content):

```ts
    supabase
      .from("episode_comments")
      .select(
        "content, timestamp_ms, created_at, episode:episodes(id, slug, title, image_url, podcast:podcasts(slug, name, image_url))"
      )
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .limit(12),
```

and include `notes: notesResult.data ?? []` in the success payload. Create `my-watchlist.ts` with `withApiSecurity` (authed), querying `episode_saves` `kind='watchlist'` for the session profile with the favorites join shape, limit 24.

- [ ] Frontend: Notes section (comment text, episode link with `?t=<Math.floor(timestamp_ms/1000)>` when timestamped, share button reusing the moment target); Watchlist tab on the shelf shown only when `getUserInfo()?.id === profileId`, fed by TanStack query on the new route (`episodeKeys.myWatchlist()` key added to `lib/queryKeys.ts`).
- [ ] TDD each piece (failing test → implement → green), then commit: `feat(profile): notes section + owner-only watchlist tab`.

### Task 9: per-`?t` OG tags + moment-card redirect route

**Files:**
- Create: `pages/api/v2/episodes/[id]/moment-card.ts`
- Modify: `pages/podcasts/[slug]/episodes/[episodeSlug].tsx` (og tags read `query.t`)
- Test: `lib/__tests__/momentCardUrl.test.ts` + route handler test

**Interfaces:**
- Produces: `buildMomentCardUrl(episodeId: string, seconds: number): string` → `/api/v2/episodes/<id>/moment-card?t=<s>`; the route 302s to the stored card (storage public URL from `lib/share-templates/storage.ts` helpers, deterministic hash of `episode:<id>:t:<s>` via `lib/share-templates/hash.ts`) when it exists, else to the episode/podcast artwork (proxied).

- [ ] SSR: in the episode page's `<Head>`, when `parseTimeParam(query.t) !== null`, emit `og:image` = absolute `buildMomentCardUrl(...)` and append `— moment at <mm:ss>` to `og:title`; otherwise unchanged.
- [ ] Route: look up the storage object (exists check via Supabase storage `list` on the hashed path), 302 accordingly, `Cache-Control: public, s-maxage=300`.
- [ ] TDD + commit: `feat(episodes): moment og tags + card redirect with artwork fallback`.

### Task 10: MomentCard template + background render/upload

**Files:**
- Create: `lib/share-templates/templates/momentCard.ts(x)` (follow the existing template registration pattern in `lib/share-templates/templates/` + `config.ts`)
- Modify: `components/episode/ShareMomentButton.tsx` (after `share(...)`, best-effort render+upload)
- Test: template unit test per existing `lib/share-templates/__tests__` patterns

**Interfaces:**
- Produces: `renderAndUploadMomentCard({ episodeId, seconds, title, podcastName, artworkUrl, quote }: {...}): Promise<void>` — renders the card DOM off-screen, canvas-captures (reuse the capture util the admin `ShareCardLivePreview` uses), uploads via `lib/share-templates/storage.ts` at the same hashed path Task 9 resolves. Never throws (`.catch(console.error)`).

- [ ] Card design: episode artwork left, quote text (transcript segment at `t` when available from the breakdown API, else title + big timestamp) right, dLogos wordmark, gold/violet accents — cleaner spacing than the admin cards (single font scale, no badges).
- [ ] Fire-and-forget from the popover after any `share(...)` click (once per open, deduped by hash).
- [ ] TDD + commit: `feat(episodes): background moment quote-card render/upload`.

### Task 11: Round-2 gate — verify + docs

- [ ] Full jest + one `tsc --noEmit` + scoped eslint → green.
- [ ] Playwright: share a moment on :3100, confirm upload lands in storage (staging) and `moment-card` route 302s to it; profile Notes + Watchlist render.
- [ ] Update `docs/features/episodes/architecture.md` (engagement loop → Active) + `docs/analytics-events.md` if any event changed; add tech-debt entries for anything deferred.
- [ ] Commit docs; hand back for PR packaging (4-PR split per spec, or fewer if the user prefers).

---

## Self-review notes (done)

- Spec coverage: favorites everywhere (T1-4,6) ✓; moment share deep-link (T5) ✓; quote card + og (T9-10) ✓; notes (T8) ✓; shelf tabs (T8, owner-only deviation documented) ✓; analytics (T1) ✓; 4-PR rollout preserved via per-task commits ✓.
- Naming pinned: `EpisodeSaveButton`, `useEpisodeSaves`/`useToggleEpisodeSave`, `SavesData`, `SaveKind`, `SaveSurface`, `episodeKeys.saves`, `parseTimeParam`, `buildMomentPath`, `V3Episode.dbId`.
- Known checks for implementers: `useShare` option names (T5 note), `V3SectionHeader` right-slot API (T6), storage helper names (T9/10 — read `lib/share-templates/storage.ts` before coding).
