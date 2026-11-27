# Lean default page sections — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Default-hide non-core sections on the V3 podcast page (only Guest Nominations + nominations/votes hero stats remain ON), and extract V3 podcast and nomination page defaults into shared files (`lib/podcast/defaults.ts`, `lib/nomination/defaults.ts`) so the modal and page-render fallbacks can no longer drift apart.

**Architecture:** Two new pure-data modules under `lib/` hold the canonical defaults (sections, hero, helper). Both the admin "Edit page layout" modals and the page-render code import from these modules — no local copies. A small helper `defaultVisibilityFor(id)` keeps the nomination page's `isSectionVisible(...)` fallbacks in lockstep with the defaults array.

**Tech Stack:** TypeScript, Next.js (Pages Router), React, Jest, `@/*` path alias maps to repo root. Tests live alongside source under `__tests__/` directories.

**Spec:** `docs/superpowers/specs/2026-04-28-lean-default-page-sections-design.md`

---

## File Structure

**Create:**
- `lib/podcast/defaults.ts` — V3 + V2 podcast default constants
- `lib/podcast/__tests__/defaults.test.ts` — value-assertion tests
- `lib/nomination/defaults.ts` — nomination defaults + `defaultVisibilityFor` helper
- `lib/nomination/__tests__/defaults.test.ts` — value-assertion tests + helper tests

**Modify:**
- `components/podcast/v3/V3PodcastPage.tsx` — import shared defaults; flip 4 hero `?? true` fallbacks to `?? false`
- `components/podcast/v2/EditPageLayoutModal.tsx` — import shared defaults; delete local copies
- `components/nomination/EditNominationLayoutModal.tsx` — import shared defaults; delete local copies; re-export for back-compat
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — replace 3 hardcoded `isSectionVisible` fallbacks with `defaultVisibilityFor(...)` calls

---

## Task 1: Create `lib/podcast/defaults.ts` (TDD)

**Files:**
- Create: `lib/podcast/__tests__/defaults.test.ts`
- Create: `lib/podcast/defaults.ts`

- [ ] **Step 1: Write the failing test**

Create `lib/podcast/__tests__/defaults.test.ts`:

```ts
import {
  DEFAULT_V3_SECTIONS,
  DEFAULT_V3_HERO,
  DEFAULT_V3_HERO_SECTIONS,
  DEFAULT_V2_SECTIONS,
  DEFAULT_PLEDGE_ENABLED,
} from "../defaults";

describe("podcast defaults", () => {
  it("DEFAULT_V3_SECTIONS — only guest_suggestions visible by default", () => {
    expect(DEFAULT_V3_SECTIONS).toEqual([
      { id: "guest_suggestions",    visible: true,  order: 1 },
      { id: "topics_questions",     visible: false, order: 2 },
      { id: "community_highlights", visible: false, order: 3 },
      { id: "spotlight",            visible: false, order: 4 },
      { id: "latest_episodes",      visible: false, order: 5 },
      { id: "top_fans",             visible: false, order: 6 },
      { id: "dive_deeper",          visible: false, order: 7 },
    ]);
  });

  it("DEFAULT_V3_HERO — only nominations + votes stats on; preview cards off", () => {
    expect(DEFAULT_V3_HERO).toEqual({
      show_stats: true,
      show_stat_nominations: true,
      show_stat_votes: true,
      show_stat_questions: false,
      show_stat_fans: false,
      show_top_nominees: true,
      show_activity_feed: true,
      show_topics_questions: false,
      show_top_fans: false,
    });
  });

  it("DEFAULT_V3_HERO_SECTIONS — activity feed first, stats second", () => {
    expect(DEFAULT_V3_HERO_SECTIONS).toEqual([
      { id: "activity_feed", visible: true, order: 1 },
      { id: "stats",         visible: true, order: 2 },
    ]);
  });

  it("DEFAULT_V2_SECTIONS — V2 layout unchanged from previous behavior", () => {
    expect(DEFAULT_V2_SECTIONS).toEqual([
      { id: "latest_episodes",      visible: true, order: 1 },
      { id: "community_highlights", visible: true, order: 2 },
      { id: "topics_questions",     visible: true, order: 3 },
      { id: "guest_suggestions",    visible: true, order: 4 },
      { id: "dive_deeper",          visible: true, order: 5 },
    ]);
  });

  it("DEFAULT_PLEDGE_ENABLED — pledge flow off by default", () => {
    expect(DEFAULT_PLEDGE_ENABLED).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest lib/podcast/__tests__/defaults.test.ts`
Expected: FAIL — `Cannot find module '../defaults'`.

- [ ] **Step 3: Create the defaults file**

Create `lib/podcast/defaults.ts`:

```ts
import type { PodcastPageConfig, PodcastPageSection } from "@/interfaces/podcast";

/**
 * V3 podcast page default sections. Only Guest Nominations is visible by
 * default; everything else is opt-in via the admin "Edit page layout" modal.
 *
 * This is the single source of truth for V3 section defaults — both the
 * page-render fallback (when page_config is NULL) and the admin modal import
 * from here. Do not redefine these constants elsewhere.
 */
export const DEFAULT_V3_SECTIONS: PodcastPageSection[] = [
  { id: "guest_suggestions",    visible: true,  order: 1 },
  { id: "topics_questions",     visible: false, order: 2 },
  { id: "community_highlights", visible: false, order: 3 },
  { id: "spotlight",            visible: false, order: 4 },
  { id: "latest_episodes",      visible: false, order: 5 },
  { id: "top_fans",             visible: false, order: 6 },
  { id: "dive_deeper",          visible: false, order: 7 },
];

/**
 * V3 hero default toggles. Only the nominations and votes stats are on by
 * default — questions/fans stats and topics/top-fans preview cards are off
 * to keep the page focused on the nominate/vote primary action.
 */
export const DEFAULT_V3_HERO: PodcastPageConfig["hero"] = {
  show_stats: true,
  show_stat_nominations: true,
  show_stat_votes: true,
  show_stat_questions: false,
  show_stat_fans: false,
  show_top_nominees: true,
  show_activity_feed: true,
  show_topics_questions: false,
  show_top_fans: false,
};

/**
 * V3 hero sub-section ordering. Activity feed renders above stats by default.
 */
export const DEFAULT_V3_HERO_SECTIONS: Array<{
  id: "stats" | "activity_feed";
  visible: boolean;
  order: number;
}> = [
  { id: "activity_feed", visible: true, order: 1 },
  { id: "stats",         visible: true, order: 2 },
];

/**
 * V2 podcast page default sections. Unchanged from previous behavior — moved
 * here so all defaults live in one file.
 */
export const DEFAULT_V2_SECTIONS: PodcastPageSection[] = [
  { id: "latest_episodes",      visible: true, order: 1 },
  { id: "community_highlights", visible: true, order: 2 },
  { id: "topics_questions",     visible: true, order: 3 },
  { id: "guest_suggestions",    visible: true, order: 4 },
  { id: "dive_deeper",          visible: true, order: 5 },
];

/** Pledge flow is off by default; admins opt in via the modal. */
export const DEFAULT_PLEDGE_ENABLED = false;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest lib/podcast/__tests__/defaults.test.ts`
Expected: PASS — 5 tests pass.

- [ ] **Step 5: Run typecheck**

Run: `npx tsc --noEmit`
Expected: PASS — no errors.

- [ ] **Step 6: Commit**

```bash
git add lib/podcast/defaults.ts lib/podcast/__tests__/defaults.test.ts
git commit -m "feat(podcast): extract V3 default page config to lib/podcast/defaults.ts"
```

---

## Task 2: Wire `EditPageLayoutModal` to import from shared defaults

**Files:**
- Modify: `components/podcast/v2/EditPageLayoutModal.tsx` (top imports + lines 30–36, 60–68, 74–77, 86–96)

- [ ] **Step 1: Add import from `lib/podcast/defaults`**

In `components/podcast/v2/EditPageLayoutModal.tsx`, just below the existing `import { SECTION_IDS } from "@/interfaces/podcast";` line (around line 14), add:

```ts
import {
  DEFAULT_V2_SECTIONS,
  DEFAULT_V3_SECTIONS,
  DEFAULT_V3_HERO,
  DEFAULT_V3_HERO_SECTIONS,
} from "@/lib/podcast/defaults";
```

- [ ] **Step 2: Delete the four local default constant declarations**

Delete these four blocks from the same file (do NOT delete `V2_SECTION_LABELS`, `V3_SECTION_IDS`, `V3_SECTION_LABELS`, `V3_HERO_SECTION_LABELS`, or the `HeroSectionId` type — those are modal-specific UI constants that stay):

- **Lines 30–36** — `DEFAULT_V2_SECTIONS` declaration:
  ```ts
  const DEFAULT_V2_SECTIONS: PodcastPageSection[] = [
    { id: "latest_episodes",      visible: true, order: 1 },
    { id: "community_highlights", visible: true, order: 2 },
    { id: "topics_questions",     visible: true, order: 3 },
    { id: "guest_suggestions",    visible: true, order: 4 },
    { id: "dive_deeper",          visible: true, order: 5 },
  ];
  ```

- **Lines 60–68** — `DEFAULT_V3_SECTIONS` declaration:
  ```ts
  const DEFAULT_V3_SECTIONS: PodcastPageSection[] = [
    { id: "guest_suggestions",    visible: true, order: 1 },
    { id: "topics_questions",     visible: true, order: 2 },
    { id: "community_highlights", visible: true, order: 3 },
    { id: "spotlight",            visible: true, order: 4 },
    { id: "latest_episodes",      visible: true, order: 5 },
    { id: "top_fans",             visible: true, order: 6 },
    { id: "dive_deeper",          visible: true, order: 7 },
  ];
  ```

- **Lines 74–77** — `DEFAULT_V3_HERO_SECTIONS` declaration:
  ```ts
  const DEFAULT_V3_HERO_SECTIONS: Array<{ id: HeroSectionId; visible: boolean; order: number }> = [
    { id: "activity_feed", visible: true, order: 1 },
    { id: "stats",         visible: true, order: 2 },
  ];
  ```

- **Lines 86–96** — `DEFAULT_HERO` declaration:
  ```ts
  const DEFAULT_HERO: PodcastPageConfig["hero"] = {
    show_stats: true,
    show_stat_nominations: true,
    show_stat_votes: true,
    show_stat_questions: true,
    show_stat_fans: true,
    show_top_nominees: true,
    show_activity_feed: true,
    show_topics_questions: true,
    show_top_fans: true,
  };
  ```

- [ ] **Step 3: Rename `DEFAULT_HERO` references to `DEFAULT_V3_HERO`**

The shared file exports the V3 hero defaults under the name `DEFAULT_V3_HERO`. The modal's two consumers must be renamed:

Run: `grep -n "DEFAULT_HERO" components/podcast/v2/EditPageLayoutModal.tsx`
Expected: 2 hits — one in a `useState` initializer (around line 137) and one in `handleReset` (around line 158).

At each match, replace `DEFAULT_HERO` with `DEFAULT_V3_HERO`. Example:

```ts
// before
const [hero, setHero] = useState<PodcastPageConfig["hero"]>(
  podcast.page_config?.hero ?? DEFAULT_HERO
);
// after
const [hero, setHero] = useState<PodcastPageConfig["hero"]>(
  podcast.page_config?.hero ?? DEFAULT_V3_HERO
);
```

```ts
// before
setHero(DEFAULT_HERO);
// after
setHero(DEFAULT_V3_HERO);
```

After the rename, run the grep again:

Run: `grep -n "DEFAULT_HERO" components/podcast/v2/EditPageLayoutModal.tsx`
Expected: 0 hits for the bare `DEFAULT_HERO` identifier (matches like `DEFAULT_V3_HERO` are fine — `grep` will still show them, but they're the renamed references).

To check only the bare identifier, run:

Run: `grep -nE "\bDEFAULT_HERO\b" components/podcast/v2/EditPageLayoutModal.tsx`
Expected: 0 hits.

- [ ] **Step 4: Run typecheck**

Run: `npx tsc --noEmit`
Expected: PASS — no errors.

- [ ] **Step 5: Run podcast defaults tests**

Run: `npx jest lib/podcast/__tests__/defaults.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add components/podcast/v2/EditPageLayoutModal.tsx
git commit -m "refactor(podcast): import V3 layout defaults from lib/podcast/defaults"
```

---

## Task 3: Wire `V3PodcastPage` to shared defaults + flip hero stat fallbacks in `V3Hero`

**Files:**
- Modify: `components/podcast/v3/V3PodcastPage.tsx` (lines 272–280)
- Modify: `components/podcast/v3/V3Hero.tsx` (lines 878, 879, 913, 914)

> **Where the reads actually live:** The hero stat fallback reads aren't in `V3PodcastPage.tsx` itself — they're in `V3Hero.tsx`, which uses the `!== false` pattern (equivalent to `?? true`). `V3PodcastPage.tsx` only owns the section defaults; the hero defaults are read inside the hero component.

- [ ] **Step 1: Replace local `DEFAULT_V3_SECTIONS` with import in `V3PodcastPage.tsx`**

In `components/podcast/v3/V3PodcastPage.tsx` at lines 272–280, delete the local declaration:

```ts
const DEFAULT_V3_SECTIONS: PodcastPageSection[] = [
  { id: "guest_suggestions",    visible: true,  order: 1 },
  { id: "topics_questions",     visible: true,  order: 2 },
  { id: "community_highlights", visible: true,  order: 3 },
  { id: "spotlight",            visible: true,  order: 4 },
  { id: "latest_episodes",      visible: true,  order: 5 },
  { id: "top_fans",             visible: false, order: 6 },
  { id: "dive_deeper",          visible: false, order: 7 },
];
```

Add an import at the top of the file (alongside other `@/` imports):

```ts
import { DEFAULT_V3_SECTIONS } from "@/lib/podcast/defaults";
```

> Note: lines 1679, 1764, and 1830 contain inline hero objects when bootstrapping a fresh `pageConfig`. They explicitly set `show_stat_fans: false` and don't reference the other three flipped fields, so they require no edit — undefined fields will fall through to the new `=== true` fallback in V3Hero.

- [ ] **Step 2: Flip the four hero stat fallbacks in `V3Hero.tsx`**

In `components/podcast/v3/V3Hero.tsx`:

At line 878, change:

```ts
const showQuestions = heroConfig?.show_stat_questions !== false;
```

to:

```ts
const showQuestions = heroConfig?.show_stat_questions === true;
```

At line 879, change:

```ts
const showFans = heroConfig?.show_stat_fans !== false;
```

to:

```ts
const showFans = heroConfig?.show_stat_fans === true;
```

At line 913, change:

```ts
const showTopics = heroConfig?.show_topics_questions !== false;
```

to:

```ts
const showTopics = heroConfig?.show_topics_questions === true;
```

At line 914, change:

```ts
const showFans = heroConfig?.show_top_fans !== false;
```

to:

```ts
const showFans = heroConfig?.show_top_fans === true;
```

**Do NOT change** the surrounding reads on lines 877 (`show_stat_votes`) or 912 (`show_top_nominees`) — those keep their `!== false` (default-on) semantic.

> **Semantic of the flip:** `x !== false` returns true when `x` is undefined/null/true (default-on); `x === true` returns true only when explicitly set to true (default-off). This matches the spec's `?? false` intent.

- [ ] **Step 3: Verify the flips landed**

Run: `grep -nE "show_stat_questions|show_stat_fans|show_topics_questions|show_top_fans" components/podcast/v3/V3Hero.tsx`
Expected: 4 lines, each using `=== true`.

Run: `grep -nE "show_stat_(nominations|votes)|show_top_nominees|show_activity_feed" components/podcast/v3/V3Hero.tsx`
Expected: each match still uses `!== false` (these are default-on stats and were not flipped).

- [ ] **Step 4: Run typecheck**

Run: `npx tsc --noEmit`
Expected: PASS — no errors.

- [ ] **Step 5: Run all jest tests**

Run: `npx jest`
Expected: PASS — all suites pass.

- [ ] **Step 6: Manual smoke test (page-render fallback)**

Start the dev server: `npm run dev`

Open a podcast page that has `page_config = NULL` in the database (or any podcast you can confirm has no saved layout). Confirm:
- Hero shows only **Nominations** and **Votes** stats (Questions and Fans hidden)
- No hero preview cards for Topics or Top Fans (only the top-nominees card shows)
- Only the **Guest Nominations** section is visible below the hero
- No Topics & Questions, Community Highlights, Featured Episode, Latest Episodes, Featured Fans, Dive Deeper, or Pledge sections appear

If any of those sections appear, re-check Steps 1–2.

Stop the dev server.

- [ ] **Step 7: Commit**

```bash
git add components/podcast/v3/V3PodcastPage.tsx components/podcast/v3/V3Hero.tsx
git commit -m "feat(podcast): default-hide non-core sections + hero stats on V3 page"
```

---

## Task 4: Create `lib/nomination/defaults.ts` with `defaultVisibilityFor` helper (TDD)

**Files:**
- Create: `lib/nomination/__tests__/defaults.test.ts`
- Create: `lib/nomination/defaults.ts`

- [ ] **Step 1: Write the failing test**

Create `lib/nomination/__tests__/defaults.test.ts`:

```ts
import {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
  defaultVisibilityFor,
} from "../defaults";

describe("nomination defaults", () => {
  it("DEFAULT_NOMINATION_SECTIONS — pinned 3 first, then reorderable, with current visibility", () => {
    expect(DEFAULT_NOMINATION_SECTIONS).toEqual([
      { id: "topics_carousel",  visible: false, order: 1  },
      { id: "stats",            visible: false, order: 2  },
      { id: "activity_chiron",  visible: true,  order: 3  },
      { id: "context",          visible: true,  order: 4  },
      { id: "voices",           visible: true,  order: 5  },
      { id: "catalysts",        visible: true,  order: 6  },
      { id: "updates",          visible: true,  order: 7  },
      { id: "shape",            visible: true,  order: 8  },
      { id: "saying",           visible: true,  order: 9  },
      { id: "supporters",       visible: true,  order: 10 },
      { id: "deep_dive",        visible: false, order: 11 },
      { id: "related",          visible: true,  order: 12 },
    ]);
  });

  it("DEFAULT_ACTIVITY_FEED_SPEED — 30 px/s", () => {
    expect(DEFAULT_ACTIVITY_FEED_SPEED).toBe(30);
  });
});

describe("defaultVisibilityFor", () => {
  it("returns the default visibility for a known section id", () => {
    expect(defaultVisibilityFor("topics_carousel")).toBe(false);
    expect(defaultVisibilityFor("stats")).toBe(false);
    expect(defaultVisibilityFor("activity_chiron")).toBe(true);
    expect(defaultVisibilityFor("shape")).toBe(true);
    expect(defaultVisibilityFor("deep_dive")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest lib/nomination/__tests__/defaults.test.ts`
Expected: FAIL — `Cannot find module '../defaults'`.

- [ ] **Step 3: Create the defaults file**

Create `lib/nomination/defaults.ts`:

```ts
import type {
  NominationPageSection,
  NominationSectionId,
} from "@/components/nomination/EditNominationLayoutModal";

/**
 * Nomination page default sections. Single source of truth for both the
 * admin "Edit page layout" modal and the page-render fallbacks. Pinned
 * sections (topics_carousel, stats, activity_chiron) come first; reorderable
 * sections follow.
 *
 * `defaultVisibilityFor(id)` reads from this array — call sites in the page
 * pass it as the third arg to `isSectionVisible()` so page-render fallbacks
 * cannot drift from the modal defaults.
 */
export const DEFAULT_NOMINATION_SECTIONS: NominationPageSection[] = [
  { id: "topics_carousel",  visible: false, order: 1  },
  { id: "stats",            visible: false, order: 2  },
  { id: "activity_chiron",  visible: true,  order: 3  },
  { id: "context",          visible: true,  order: 4  },
  { id: "voices",           visible: true,  order: 5  },
  { id: "catalysts",        visible: true,  order: 6  },
  { id: "updates",          visible: true,  order: 7  },
  { id: "shape",            visible: true,  order: 8  },
  { id: "saying",           visible: true,  order: 9  },
  { id: "supporters",       visible: true,  order: 10 },
  { id: "deep_dive",        visible: false, order: 11 },
  { id: "related",          visible: true,  order: 12 },
];

/** Activity chiron scroll speed in px/s. */
export const DEFAULT_ACTIVITY_FEED_SPEED = 30;

/**
 * Look up the default visibility for a nomination section id. Use as the
 * `defaultVisible` arg of `isSectionVisible()` so page-render fallbacks stay
 * in lockstep with `DEFAULT_NOMINATION_SECTIONS`.
 */
export function defaultVisibilityFor(id: NominationSectionId): boolean {
  return DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === id)?.visible ?? false;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest lib/nomination/__tests__/defaults.test.ts`
Expected: PASS — both `describe` blocks pass.

- [ ] **Step 5: Run typecheck**

Run: `npx tsc --noEmit`
Expected: PASS — no errors.

- [ ] **Step 6: Commit**

```bash
git add lib/nomination/defaults.ts lib/nomination/__tests__/defaults.test.ts
git commit -m "feat(nomination): extract default sections + defaultVisibilityFor to lib/nomination/defaults.ts"
```

---

## Task 5: Wire `EditNominationLayoutModal` to import from shared defaults

**Files:**
- Modify: `components/nomination/EditNominationLayoutModal.tsx` (lines 50, 84–101)

- [ ] **Step 1: Replace local `DEFAULT_NOMINATION_SECTIONS` and `DEFAULT_ACTIVITY_FEED_SPEED` with imports**

In `components/nomination/EditNominationLayoutModal.tsx`:

Delete the line at line 50:

```ts
export const DEFAULT_ACTIVITY_FEED_SPEED = 30;
```

Delete the block at lines 84–97:

```ts
export const DEFAULT_NOMINATION_SECTIONS: NominationPageSection[] = [
  { id: "topics_carousel", visible: false, order: 1 },
  // ...
  { id: "related", visible: true, order: 12 },
];
```

Just below the type declarations and before the modal component definition, add:

```ts
import {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
} from "@/lib/nomination/defaults";

// Re-export for back-compat with any consumers that still import these from the modal.
export { DEFAULT_NOMINATION_SECTIONS, DEFAULT_ACTIVITY_FEED_SPEED };
```

> **Why re-export:** The page already imports `DEFAULT_NOMINATION_SECTIONS` directly from this modal (per `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:72`). Re-exporting keeps the existing import working while we transition; Task 6 will switch the page to import from the new location.

- [ ] **Step 2: Verify `ALL_SECTION_IDS` derivation still works**

The constant `ALL_SECTION_IDS` at line 99–101 uses `DEFAULT_NOMINATION_SECTIONS.map(...)`. Since we re-imported the same name, this should still work unchanged. Verify the line still reads:

```ts
const ALL_SECTION_IDS: NominationSectionId[] = DEFAULT_NOMINATION_SECTIONS.map(
  (s) => s.id
);
```

No edit needed — just confirm.

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: PASS — no errors.

> **Note on the import direction:** `lib/nomination/defaults.ts` imports types from `EditNominationLayoutModal.tsx` (`import type { NominationPageSection, NominationSectionId }`). This is a type-only import and erases at compile time, so even though the modal now imports values from `lib/nomination/defaults.ts`, no runtime circular dependency forms. TypeScript and Webpack/SWC handle this correctly.

- [ ] **Step 4: Run all jest tests**

Run: `npx jest`
Expected: PASS — `lib/nomination/__tests__/defaults.test.ts` and `components/nomination/__tests__/isSectionVisible.test.ts` both pass.

- [ ] **Step 5: Commit**

```bash
git add components/nomination/EditNominationLayoutModal.tsx
git commit -m "refactor(nomination): import default sections from lib/nomination/defaults"
```

---

## Task 6: Wire nomination page call sites to use `defaultVisibilityFor`

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (lines 2893, 2907, 2911 — and the import block near line 72/83)

- [ ] **Step 1: Add `defaultVisibilityFor` import**

In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, find the existing import for `isSectionVisible` at line 83:

```ts
import { isSectionVisible } from "@/components/nomination/isSectionVisible";
```

Add a new import below it:

```ts
import { defaultVisibilityFor } from "@/lib/nomination/defaults";
```

- [ ] **Step 2: Replace the three hardcoded fallback bools**

At line 2893, change:

```ts
isSectionVisible(localPageConfig?.sections, "topics_carousel", false)
```

to:

```ts
isSectionVisible(localPageConfig?.sections, "topics_carousel", defaultVisibilityFor("topics_carousel"))
```

At line 2907, change:

```ts
const showStats = isSectionVisible(localPageConfig?.sections, "stats", false);
```

to:

```ts
const showStats = isSectionVisible(localPageConfig?.sections, "stats", defaultVisibilityFor("stats"));
```

At line 2908–2912, change:

```ts
const showActivityChiron = isSectionVisible(
  localPageConfig?.sections,
  "activity_chiron",
  true,
);
```

to:

```ts
const showActivityChiron = isSectionVisible(
  localPageConfig?.sections,
  "activity_chiron",
  defaultVisibilityFor("activity_chiron"),
);
```

- [ ] **Step 3: Verify no other hardcoded fallbacks remain**

Run: `grep -n "isSectionVisible(" pages/podcasts/\[slug\]/guests/\[xHandle\]/index.tsx`
Expected: 3 hits, each using `defaultVisibilityFor(...)` as the third argument.

If you find any `isSectionVisible(..., true)` or `isSectionVisible(..., false)` literals, replace them with `defaultVisibilityFor(...)` too.

- [ ] **Step 4: Run typecheck**

Run: `npx tsc --noEmit`
Expected: PASS — no errors.

- [ ] **Step 5: Run all jest tests**

Run: `npx jest`
Expected: PASS.

- [ ] **Step 6: Manual smoke test (nomination page unchanged)**

Start the dev server: `npm run dev`

Open a guest nomination page with `podcast_nomination_metadata.page_config = NULL` (or one you know has no saved layout). Confirm:
- Hero renders normally
- Activity chiron (rotating activity ticker) is visible
- Stats card is hidden (matches current default)
- Topics carousel is hidden (matches current default)
- Context, Embedded Media, Catalysts, Updates, Topics & Questions (`shape`), What People Are Saying (`saying`), Supporters, Related sections all render
- Deep dive is hidden (matches current default)

In other words: the nomination page should look **exactly the same as before this change**.

Stop the dev server.

- [ ] **Step 7: Commit**

```bash
git add "pages/podcasts/[slug]/guests/[xHandle]/index.tsx"
git commit -m "refactor(nomination): use defaultVisibilityFor for isSectionVisible fallbacks"
```

---

## Task 7: Final verification + Brian's persistence scenario

**Files:** none modified

- [ ] **Step 1: Full type check**

Run: `npx tsc --noEmit`
Expected: PASS — no errors.

- [ ] **Step 2: Full test suite**

Run: `npx jest`
Expected: PASS — all suites pass.

- [ ] **Step 3: Production build**

Run: `npm run build`
Expected: PASS — Next.js build completes without errors.

- [ ] **Step 4: Manual scenario A — fresh defaults (V3 podcast)**

Start dev server: `npm run dev`

Pick a podcast with `page_config = NULL` (or temporarily clear one in dev DB). Load `/podcasts/<slug>`.

Verify:
- Hero shows only Nominations and Votes stats (no Questions, no Fans)
- No hero preview cards for Topics or Top Fans
- Only Guest Nominations section visible below hero
- No Topics & Questions, Community Highlights, Featured Episode, Latest Episodes, Featured Fans, Dive Deeper sections
- No pledge flow

- [ ] **Step 5: Manual scenario B — Brian's persistence bug**

On the same podcast page, click the admin "Edit page layout" button (admin must be authenticated).

In the modal:
1. Toggle Topics & Questions ON
2. Save

Verify:
- Topics & Questions section now renders on the page
- Reload the page (hard refresh) — section still renders
- Navigate to a different page (e.g. `/podcasts`) and back — section still renders
- Reopen the modal — Topics & Questions toggle reads ON

If any of these fail, the persistence bug is not fully resolved. Investigate (likely candidates: SWR cache invalidation in the page, or the save endpoint partially writing the config). Add a follow-up task for that fix.

- [ ] **Step 6: Manual scenario C — existing customized podcast unchanged**

Find a podcast that already has an explicit `page_config` saved (one where an admin has previously customized the layout). Load its page.

Verify:
- The page renders **exactly** what the saved config specifies — no fields silently flipped
- Hero stats that were on stay on; sections that were on stay on

If any field appears to have flipped, investigate which fallback in `V3PodcastPage.tsx` is reading a missing key from the saved config and decide whether the spec's "legacy rows missing keys" risk applies (acceptable per spec) or whether a saved-but-non-missing key is being misread (not acceptable — fix).

- [ ] **Step 7: Manual scenario D — nomination page unchanged**

Load a nomination page (any existing guest page). Verify it renders identically to before this change.

- [ ] **Step 8: Stop dev server and finalize**

If all four manual scenarios pass and there were no follow-up fixes needed, the work is complete. No additional commit required.

If any fix was needed during verification, commit it now with a descriptive message and re-run Steps 1–3.

---

## Out of scope

- Migrating existing rows. Per spec section "Existing rows", no DB migration is performed. Rows with non-null `page_config` are untouched.
- Reworking nomination types into `interfaces/nomination.ts`. Out of scope per spec section "Out of scope / follow-ups".
- Future flip of nomination defaults. Spec notes this is a one-line change in `lib/nomination/defaults.ts` when desired.
