# Engage Hash Deep-Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open the global Engage modal at the matching flow step when the URL ends in `#vote`, `#comment`, or `#rally`. Spec: `docs/superpowers/specs/2026-05-06-engage-hash-deep-link-design.md`.

**Architecture:** A new `useEngageHashTrigger` hook reads `window.location.hash` once on mount, validates it against a `hash → (intent, startStep)` table, clears the hash via `router.replace`, then calls `engage.open(...)`. Both the Nomination page and V3PodcastPage call the hook with their own page data; V3PodcastPage omits `nominee` so nominee-required hashes drop silently.

**Tech Stack:** Next.js (Pages Router), React hooks, existing `EngageProvider` / `useEngageGlobal`. Jest + `@testing-library/react` for the one essential unit test.

---

## File Structure

- **Create**: `components/engage/useEngageHashTrigger.ts` — hook + `HASH_TO_INTENT` table.
- **Create**: `components/engage/__tests__/useEngageHashTrigger.test.ts` — one focused unit test (load-bearing logic only).
- **Modify**: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — add one hook call near existing `engageGlobal` wiring.
- **Modify**: `components/podcast/v3/V3PodcastPage.tsx` — add one hook call near existing `engage` wiring.

No changes to the engage registry, modal, provider, or `intents.ts` — `ADD_VOICE` is already declared there.

---

## Task 1: Create `useEngageHashTrigger` hook

**Files:**
- Create: `components/engage/useEngageHashTrigger.ts`

- [ ] **Step 1: Write the hook**

```ts
import { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import { useEngageGlobal } from "@/components/engage/EngageProvider";
import {
  ENGAGE_INTENTS,
  getIntentMode,
  type EngageIntent,
} from "@/components/engage/intents";
import type { EngageStepId } from "@/components/engage/registry";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

const HASH_TO_INTENT: Partial<Record<EngageStepId, EngageIntent>> = {
  vote: ENGAGE_INTENTS.START_CAMPAIGN,
  comment: ENGAGE_INTENTS.ADD_VOICE,
  rally: ENGAGE_INTENTS.SHARE_NOMINATION,
};

export interface UseEngageHashTriggerOptions {
  enabled: boolean;
  podcast: Podcast | null;
  nominee?: UserIdentity | null;
}

export function useEngageHashTrigger(opts: UseEngageHashTriggerOptions): void {
  const router = useRouter();
  const engage = useEngageGlobal();
  const firedRef = useRef(false);

  useEffect(() => {
    if (firedRef.current) return;
    if (!opts.enabled) return;
    if (typeof window === "undefined") return;

    const raw = window.location.hash.slice(1);
    if (!raw) return;
    const stepId = raw as EngageStepId;
    const intent = HASH_TO_INTENT[stepId];
    if (!intent) return;

    if (!opts.podcast) return;
    const requiresNominee = stepId === "comment" || stepId === "rally";
    if (requiresNominee && !opts.nominee) {
      firedRef.current = true;
      const cleanPath = router.asPath.split("#")[0];
      void router.replace(cleanPath, undefined, { shallow: true });
      return;
    }

    firedRef.current = true;

    const cleanPath = router.asPath.split("#")[0];
    void router.replace(cleanPath, undefined, { shallow: true });

    const handle = opts.nominee?.x_handle?.replace(/^@/, "").toLowerCase();
    const podcastId = opts.podcast.id;
    const context =
      getIntentMode(intent) === "scoped" && podcastId && handle
        ? `${podcastId}:${handle}`
        : undefined;

    engage.open({
      intent,
      context,
      startStep: stepId,
      requireAuth: true,
      initialPodcast: opts.podcast,
      initialSpeaker: opts.nominee ?? null,
    });
  }, [opts.enabled, opts.podcast, opts.nominee, engage, router]);
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add components/engage/useEngageHashTrigger.ts
git commit -m "feat(engage): add useEngageHashTrigger hook for URL hash deep-links"
```

---

## Task 2: One focused test for the hook

Test only the load-bearing logic: hash → intent/startStep dispatch, nominee-required hashes drop without opening the modal, hash is cleared in both cases. No exhaustive enumeration of every hash; no test for unrelated `useRef` plumbing.

**Files:**
- Create: `components/engage/__tests__/useEngageHashTrigger.test.ts`

- [ ] **Step 1: Write the test**

```ts
import { renderHook } from "@testing-library/react";
import { useEngageHashTrigger } from "../useEngageHashTrigger";
import { ENGAGE_INTENTS } from "@/components/engage/intents";

const openMock = jest.fn();
const replaceMock = jest.fn();

jest.mock("next/router", () => ({
  useRouter: () => ({
    asPath: "/podcasts/foo/guests/bar#rally",
    replace: replaceMock,
  }),
}));

jest.mock("@/components/engage/EngageProvider", () => ({
  useEngageGlobal: () => ({ open: openMock }),
}));

const podcast = { id: "p1", slug: "foo" } as never;
const nominee = { id: "s1", x_handle: "@bar" } as never;

function setHash(h: string) {
  Object.defineProperty(window, "location", {
    value: { ...window.location, hash: h },
    writable: true,
  });
}

beforeEach(() => {
  openMock.mockClear();
  replaceMock.mockClear();
});

test("rally hash opens SHARE_NOMINATION at rally with nominee scoped context", () => {
  setHash("#rally");
  renderHook(() =>
    useEngageHashTrigger({ enabled: true, podcast, nominee }),
  );
  expect(replaceMock).toHaveBeenCalledWith(
    "/podcasts/foo/guests/bar",
    undefined,
    { shallow: true },
  );
  expect(openMock).toHaveBeenCalledWith(
    expect.objectContaining({
      intent: ENGAGE_INTENTS.SHARE_NOMINATION,
      startStep: "rally",
      context: "p1:bar",
      initialPodcast: podcast,
      initialSpeaker: nominee,
      requireAuth: true,
    }),
  );
});

test("vote hash opens START_CAMPAIGN at vote without context (shared intent)", () => {
  setHash("#vote");
  renderHook(() =>
    useEngageHashTrigger({ enabled: true, podcast, nominee: null }),
  );
  expect(openMock).toHaveBeenCalledWith(
    expect.objectContaining({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      startStep: "vote",
      context: undefined,
    }),
  );
});

test("rally hash without nominee clears URL but does not open modal", () => {
  setHash("#rally");
  renderHook(() =>
    useEngageHashTrigger({ enabled: true, podcast, nominee: null }),
  );
  expect(replaceMock).toHaveBeenCalled();
  expect(openMock).not.toHaveBeenCalled();
});

test("unknown hash is a no-op", () => {
  setHash("#section");
  renderHook(() =>
    useEngageHashTrigger({ enabled: true, podcast, nominee }),
  );
  expect(replaceMock).not.toHaveBeenCalled();
  expect(openMock).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the test**

Run: `npx jest components/engage/__tests__/useEngageHashTrigger.test.ts`
Expected: 4 passing.

- [ ] **Step 3: Commit**

```bash
git add components/engage/__tests__/useEngageHashTrigger.test.ts
git commit -m "test(engage): cover hash dispatch, scoping, and missing nominee"
```

---

## Task 3: Wire hook into the Nomination page

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

- [ ] **Step 1: Add the import**

Find the existing engage imports near `import { useEngageGlobal } from "@/components/engage/EngageProvider";` (around line 157) and add directly below:

```ts
import { useEngageHashTrigger } from "@/components/engage/useEngageHashTrigger";
```

- [ ] **Step 2: Call the hook**

Locate the existing engage wiring around `const engageGlobal = useEngageGlobal();` (around line 1608). Immediately after that line, derive a `UserIdentity`-shaped object from `nominee` (mirroring the construction inside `openAddYourVoice`) and invoke the hook:

```ts
const hashNominee = useMemo<UserIdentity | null>(() => {
  if (!nominee) return null;
  const handle = (formattedXHandle || nominee.x_handle || "").replace("@", "");
  return {
    id: nominee.id || "",
    first_name: nominee.first_name ?? undefined,
    last_name: nominee.last_name ?? undefined,
    x_handle: handle,
    image_url: nominee.image_url || undefined,
    fields: [],
  };
}, [nominee, formattedXHandle]);

useEngageHashTrigger({
  enabled: Boolean(podcast && nominee),
  podcast: podcast ?? null,
  nominee: hashNominee,
});
```

If `useMemo` is not already imported in this file, add it to the existing `react` import.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Manual smoke**

Start dev: `npm run dev`. In a browser, visit a real nomination URL with each hash:
- `…/guests/<handle>#rally` — rally step opens, hash gone from URL.
- `…/guests/<handle>#comment` — comment step opens, then advances to rally.
- `…/guests/<handle>#vote` — vote step opens with podcast + speaker preselected.

- [ ] **Step 5: Commit**

```bash
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx
git commit -m "feat(nomination): honor #vote/#comment/#rally URL hashes"
```

---

## Task 4: Wire hook into V3PodcastPage

**Files:**
- Modify: `components/podcast/v3/V3PodcastPage.tsx`

- [ ] **Step 1: Add the import**

Find the existing engage imports near `import { useEngageGlobal } from "@/components/engage/EngageProvider";` (around line 63) and add directly below:

```ts
import { useEngageHashTrigger } from "@/components/engage/useEngageHashTrigger";
```

- [ ] **Step 2: Call the hook**

Locate the existing `const engage = useEngageGlobal();` (around line 918). Immediately after that line, add:

```ts
useEngageHashTrigger({
  enabled: Boolean(podcast),
  podcast: podcast ?? null,
});
```

`nominee` is intentionally omitted — `#rally` and `#comment` will fall through the hook's "nominee required" branch and be dropped silently while still clearing the URL.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Manual smoke**

In dev, visit a podcast page with each hash:
- `…/podcasts/<slug>#vote` — engage opens at vote step (Start-a-Campaign-style flow), podcast preselected.
- `…/podcasts/<slug>#rally` — nothing opens, URL hash is gone.
- `…/podcasts/<slug>#comment` — nothing opens, URL hash is gone.

- [ ] **Step 5: Commit**

```bash
git add components/podcast/v3/V3PodcastPage.tsx
git commit -m "feat(podcast): honor #vote URL hash on V3PodcastPage"
```

---

## Task 5: Final verification

- [ ] **Step 1: Type-check the whole repo**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 2: Run the new test once more**

Run: `npx jest components/engage/__tests__/useEngageHashTrigger.test.ts`
Expected: 4 passing.

- [ ] **Step 3: Confirm no regression in existing engage flows**

Manually click the navbar "Start a Campaign" button (uses `START_CAMPAIGN` directly, no startStep) — full default flow opens as before. The hook only fires when a hash is present, so non-hash entry points are untouched.

---

## Notes for the implementer

- The hook fires once per mount. A second visit means a fresh page load, which is a fresh mount, so deep links keep working.
- The engage provider already pushes a history entry on `open()` — closing returns to the same URL minus the hash (since we cleared it before opening).
- `START_CAMPAIGN` is `shared` mode (one global slot), so its `context` must be `undefined` regardless of which page initiated it. The hook handles this via `getIntentMode(intent) === "scoped"`.
- Do not add tests for the page wiring itself — it is glue.
- Do not introduce new intents or modify the registry.
