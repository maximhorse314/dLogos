import type { SAVED_PAGES } from "./savedPages";

/**
 * EVERY ROUTE THE ROOT LAYOUT PREFETCHES, AND NOTHING ELSE (docs/playbooks/caching.md §7, "The root
 * shell prefetch list").
 *
 * The root layout hands the router these routes' App Shells, in this order, one at a time from
 * hydration (`RootShellPrefetch`, `app/_shared/primitives/SavedShellPrefetch.tsx`).
 * Each entry is a shell only, from a page on the CDN: a detail route's saved page (`saved`, a
 * `SAVED_PAGES` key) or the bare path of a `static` or `flow` page (`PAGE_CLASSES`, `routes.ts`).
 *
 * At most `ROOT_SHELL_PREFETCH_CAP` entries (`staticPageRegistry.test.ts`). Nothing is added
 * without the engineer's approval; past the cap an addition is measured and prioritized against
 * the others first.
 */

export const ROOT_SHELL_PREFETCH_CAP = 10;

export type RootShellPrefetchEntry =
  | { kind: "saved"; route: keyof typeof SAVED_PAGES; reason: string }
  | { kind: "static" | "flow"; href: string; reason: string; warm?: ShellWarm };

/**
 * JS a flow step's frame cannot commit without, loaded right after its shell (`ShellPrefetch`):
 * `picker`, the picker's own chunk (`warmPickerStage`). A step's other lazy parts each draw their
 * pulse while they load (`loading`), so they need none.
 */
export type ShellWarm = "picker";

export const ROOT_SHELL_PREFETCH: readonly RootShellPrefetchEntry[] = [
  { kind: "saved", route: "nomination", reason: "the site's main detail page, linked from every index and rail" },
  { kind: "saved", route: "podcast", reason: "a show's page, linked from every nomination and index" },
  { kind: "saved", route: "profile", reason: "a nominee's page, linked from every nomination and index" },
  { kind: "saved", route: "episode", reason: "an episode's page, linked from every show page" },
  {
    kind: "flow",
    href: "/nominate",
    reason: "the nominate flow's entry; its links carry a query string, so they cannot prefetch it themselves",
    warm: "picker",
  },
  { kind: "flow", href: "/nominate/comment", reason: "the step after a vote; every `?…` link to it reuses the bare step's shell" },
  { kind: "flow", href: "/nominate/pledge", reason: "the step after a vote on a pair that takes pledges; every `?…` link to it reuses the bare step's shell" },
  { kind: "flow", href: "/nominate/rally", reason: "the step after the comment; every `?…` link to it reuses the bare step's shell" },
  { kind: "flow", href: "/nominate/boost", reason: "the nomination page's Boost; every `?…` link to it reuses the bare step's shell" },
];
