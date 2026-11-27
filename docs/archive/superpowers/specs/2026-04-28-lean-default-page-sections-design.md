# Lean default page sections (podcast + nomination)

**Date:** 2026-04-28
**Branch:** feature/bld-1835
**Related:** Brian's report that podcast-page section toggle settings "don't retain when navigating away and back"

## Goal

Default-hide non-core sections on the V3 podcast page so the page lands lean and focused on guest nominations / votes. Admins can toggle any section back ON per page; toggle state must persist reliably across navigation. Apply the same structural defaults-extraction refactor to the nomination page so its modal and page can't drift either (no behavior change to nomination defaults today).

## Non-goals

- Changes to the V2 podcast page (V3 is the default; V2 only renders when `page_config.page_variant === "v2"`).
- Migrating existing podcasts/nominations whose admins have already saved a `page_config`. Those rows are left untouched (option A from brainstorming).
- Adding new toggles or new sections.
- Reworking the modal UX.

## Background

### Where defaults live today

**V3 podcast page** has two competing copies of the V3 section defaults:

- `components/podcast/v3/V3PodcastPage.tsx` lines 272–280 — `DEFAULT_V3_SECTIONS` used at render time when `page_config` is `NULL`. Has `top_fans` and `dive_deeper` as `visible: false`.
- `components/podcast/v2/EditPageLayoutModal.tsx` lines 60–68 — `DEFAULT_V3_SECTIONS` used by the admin modal. Has `top_fans` and `dive_deeper` as `visible: true`.

**These disagree.** When an admin opens the modal on a `page_config = NULL` podcast and saves (without changing anything), `top_fans` and `dive_deeper` flip from hidden to visible. This is the most plausible cause of Brian's "settings not retaining when navigating away and back" report.

The modal also has its own `DEFAULT_HERO`, `DEFAULT_V3_HERO_SECTIONS`, and `DEFAULT_V2_SECTIONS` constants at `EditPageLayoutModal.tsx:74-96`.

**Nomination page** has a single `DEFAULT_NOMINATION_SECTIONS` array at `components/nomination/EditNominationLayoutModal.tsx:84-97`, but the page renders three sections (`topics_carousel`, `stats`, `activity_chiron`) via explicit `isSectionVisible(localPageConfig?.sections, id, hardcodedDefault)` calls at `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:2893, 2907, 2911`. Those hardcoded fallback bools must match the defaults array; today they happen to (`false`, `false`, `true`), but nothing prevents drift.

### Section/stat mapping

User's "noise" list maps onto the existing config surface as follows.

**V3 podcast page:**

| User's name | Config field | Type |
|---|---|---|
| Topics & Questions | `sections[id=topics_questions].visible` | section |
| Community highlights | `sections[id=community_highlights].visible` | section |
| Featured episode | `sections[id=spotlight].visible` | section |
| Featured fans | `sections[id=top_fans].visible` | section |
| Dive deeper | `sections[id=dive_deeper].visible` | section |
| Latest episodes (added by user during brainstorming) | `sections[id=latest_episodes].visible` | section |
| Questions asked | `hero.show_stat_questions` | hero stat |
| Active fans | `hero.show_stat_fans` | hero stat |
| Pledge flow | `pledge_enabled` | top-level flag |

`hero.show_topics_questions` and `hero.show_top_fans` (V3 hero preview cards) are flipped to `false` to stay consistent with their parent sections being off — leaving them on would surface previews of sections that are otherwise hidden.

**Nomination page:** user direction is to keep current defaults. No behavior change.

## Approach

Extract defaults into shared files, flip the V3 podcast values, leave nomination values alone.

```
lib/podcast/defaults.ts      ← V3 podcast defaults (single source of truth)
lib/nomination/defaults.ts   ← Nomination defaults + defaultVisibilityFor() helper
```

Both `EditPageLayoutModal` (podcast) and `V3PodcastPage` import from `lib/podcast/defaults.ts`. The modal still owns the V2 modal UI and label maps, but the constants come from the new file.

Both `EditNominationLayoutModal` and the nomination page import from `lib/nomination/defaults.ts`. The three hardcoded `isSectionVisible(..., bool)` call sites in the page are replaced with `isSectionVisible(..., defaultVisibilityFor(id))`, so they cannot drift from the defaults array.

## Detailed design

### `lib/podcast/defaults.ts`

Exports four constants and re-uses types from `interfaces/podcast.ts`. No behavior beyond constants.

```ts
import type { PodcastPageConfig, PodcastPageSection, SectionId } from "@/interfaces/podcast";

// V3 sections — only Guest Nominations visible by default.
export const DEFAULT_V3_SECTIONS: PodcastPageSection[] = [
  { id: "guest_suggestions",    visible: true,  order: 1 },
  { id: "topics_questions",     visible: false, order: 2 },
  { id: "community_highlights", visible: false, order: 3 },
  { id: "spotlight",            visible: false, order: 4 },
  { id: "latest_episodes",      visible: false, order: 5 },
  { id: "top_fans",             visible: false, order: 6 },
  { id: "dive_deeper",          visible: false, order: 7 },
];

// V3 hero — only nominations + votes stats; preview cards off.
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

// V3 hero sub-sections — order/visibility for hero composition.
export const DEFAULT_V3_HERO_SECTIONS: Array<{ id: "stats" | "activity_feed"; visible: boolean; order: number }> = [
  { id: "activity_feed", visible: true, order: 1 },
  { id: "stats",         visible: true, order: 2 },
];

// V2 defaults — unchanged from today, moved here so all defaults live in one file.
export const DEFAULT_V2_SECTIONS: PodcastPageSection[] = [
  { id: "latest_episodes",      visible: true, order: 1 },
  { id: "community_highlights", visible: true, order: 2 },
  { id: "topics_questions",     visible: true, order: 3 },
  { id: "guest_suggestions",    visible: true, order: 4 },
  { id: "dive_deeper",          visible: true, order: 5 },
];

// Top-level defaults
export const DEFAULT_PLEDGE_ENABLED = false;
```

### `lib/nomination/defaults.ts`

```ts
import type {
  NominationPageSection,
  NominationSectionId,
} from "@/components/nomination/EditNominationLayoutModal";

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

export const DEFAULT_ACTIVITY_FEED_SPEED = 30;

/** Look up the default visibility for a nomination section id, for use as the
 *  `defaultVisible` arg of `isSectionVisible`. Keeps page-render fallbacks in
 *  lockstep with the defaults array — they cannot drift apart. */
export function defaultVisibilityFor(id: NominationSectionId): boolean {
  return DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === id)?.visible ?? false;
}
```

The nomination types (`NominationSectionId`, `NominationPageSection`, `NominationPageConfig`) stay in `EditNominationLayoutModal.tsx` since they describe the data shape, not defaults. To avoid a circular import when the modal then imports defaults from the new file, we keep the type declarations in the modal and have `lib/nomination/defaults.ts` import only types (`import type`) from the modal. Since type-only imports erase at compile time, no circular runtime dependency results.

### Edits to consumers

**`components/podcast/v3/V3PodcastPage.tsx`:**
- Delete local `DEFAULT_V3_SECTIONS` (lines 272–280); import from `@/lib/podcast/defaults`.
- For hero stat reads, audit `?? true` fallbacks for `show_stat_questions`, `show_stat_fans`, `show_topics_questions`, `show_top_fans`. Flip those four to `?? false`. (Other hero stats like `show_stat_nominations` and `show_stat_votes` stay `?? true`.)

**`components/podcast/v2/EditPageLayoutModal.tsx`:**
- Delete local `DEFAULT_V3_SECTIONS`, `DEFAULT_V2_SECTIONS`, `DEFAULT_HERO`, `DEFAULT_V3_HERO_SECTIONS` (lines 30–96); import from `@/lib/podcast/defaults`.
- Rename the modal's local `DEFAULT_HERO` consumers to use `DEFAULT_V3_HERO` from the shared file (single name).

**`components/nomination/EditNominationLayoutModal.tsx`:**
- Delete local `DEFAULT_NOMINATION_SECTIONS` and `DEFAULT_ACTIVITY_FEED_SPEED` (lines 50, 84–97); import from `@/lib/nomination/defaults`.
- Re-export them from this file (no consumers besides the page should care, but minimizes risk of missed imports).
- Keep `SECTION_LABELS`, `NON_REORDERABLE_IDS`, `HIDDEN_FROM_MODAL` here — these are modal UI concerns, not defaults.

**`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`:**
- Replace `isSectionVisible(localPageConfig?.sections, "topics_carousel", false)` → `isSectionVisible(localPageConfig?.sections, "topics_carousel", defaultVisibilityFor("topics_carousel"))` (line 2893).
- Same swap at lines 2907 and 2911 for `"stats"` and `"activity_chiron"`.
- Import `defaultVisibilityFor` from `@/lib/nomination/defaults`.

### Persistence behavior

By eliminating the modal/page default mismatch on the V3 podcast surface, the bug Brian reported should be resolved as a side effect: when an admin opens the modal on a `page_config = NULL` podcast and saves without changing anything, the saved state will match what the page was already rendering. No section will spontaneously appear or disappear on save.

If a separate persistence bug surfaces during manual verification (see Testing below), it will be addressed under the same effort but is not specified here.

### Existing rows

No DB migration. The change only affects rows where:
- `podcasts.page_config IS NULL` (gets new defaults at render time), or
- `podcasts.page_config` is non-null but missing one of the four flipped hero stat keys (`?? false` fallback now applies).

Rows where admins have explicitly toggled the flipped fields keep their saved values exactly as before.

## Testing

### Automated

- **Snapshot tests** for the two new defaults files (`lib/podcast/defaults.ts`, `lib/nomination/defaults.ts`). A test that asserts the exact array contents catches accidental drift in either direction.
- **Existing test** at `components/nomination/__tests__/isSectionVisible.test.ts` keeps passing unchanged.
- **Type check:** `npx tsc --noEmit` must pass.

### Manual verification

For each scenario, use a dev podcast and a dev nomination page.

**Podcast page — fresh defaults render (NULL `page_config`):**
1. Find or create a podcast with `page_config = NULL`.
2. Load `/podcasts/<slug>` (V3).
3. Confirm visible: hero with Guest Nominations and Votes stats only; Guest Nominations section.
4. Confirm hidden: Topics & Questions, Community Highlights, Featured Episode, Latest Episodes, Featured Fans, Dive Deeper, Questions-asked stat, Active-fans stat, hero topics/top-fans preview cards, Pledge flow.

**Podcast page — toggle persistence (Brian's bug):**
1. From the page above, open the admin "Edit page layout" modal.
2. Toggle Topics & Questions ON, save.
3. Reload the page → section should be visible.
4. Navigate to a different page, then back → section still visible.
5. Open the modal again → toggle should still read ON.

**Podcast page — existing customized rows untouched:**
1. Pick a podcast with explicit `page_config` already saved.
2. Confirm rendering matches its saved config exactly (no fields silently flipped).

**Nomination page — no behavior change:**
1. Load any nomination page with `page_config = NULL`.
2. Confirm same sections visible as before this change (Hero, Activity chiron, Context, Embedded Media, Catalysts, Updates, Topics & Questions, What People Are Saying, Supporters, Related).
3. Open admin modal, save without changes, reload — confirm nothing flipped.

## Risks

- **Hero `?? true` → `?? false` fallback flip touches existing rows** with non-null `page_config.hero` that lack the four specific keys. This is technically a behavior change for those rows, but in practice rows saved through the modal always include all hero keys (the modal sets them on every save), so the affected set is limited to legacy rows from before those keys existed. Acceptable per option A intent (defaults can change; explicit user choices are preserved).
- **Nomination type import path:** `lib/nomination/defaults.ts` imports types from `components/nomination/EditNominationLayoutModal.tsx`. This is a one-way type-only import (`import type`) so it doesn't create a runtime circular dependency, but if the modal later needs to import a runtime value from defaults (it will, for `DEFAULT_NOMINATION_SECTIONS`), the cycle is types-only-one-direction + values-other-direction, which TypeScript and bundlers handle correctly.

## Out of scope / follow-ups

- Eventually moving nomination types out of `EditNominationLayoutModal.tsx` into `interfaces/nomination.ts` (parallel to `interfaces/podcast.ts`) for cleaner module structure. Not required for this work.
- A future flip of nomination defaults to "lean" if the user decides the same minimalism applies there. The structure put in place here makes that a one-line change in `lib/nomination/defaults.ts`.
