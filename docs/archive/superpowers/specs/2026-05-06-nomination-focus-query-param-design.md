# Nomination page: `?f=` focus query param

## Goal

Allow links to the nomination page to deep-scroll to a specific section by passing `?f=<sectionId>` in the URL. Used for share links, email CTAs, etc.

## Behavior

- On the nomination page (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`), read `f` from `router.query` once `router.isReady` is true.
- If `f` matches a valid navId in `NAV_SECTION_MAP` (`context`, `why`, `catalysts`, `updates`, `shape`, `supporters`, `featured_videos`), wait 1200ms after the page mounts, then call the existing `scrollToSection(f)`.
- The 1200ms delay gives async-loaded sections (topics, supporters, etc.) time to render so the scroll lands on the correct offset.
- Fires once per page load, gated by a `useRef` flag — manually scrolling away after the auto-scroll will not retrigger it.
- Unknown / missing values: do nothing.
- The `f` param is left in the URL (not cleaned up), so the link is shareable and survives refresh.

## Implementation

A single `useEffect` in the page component, placed near the existing `scrollToSection` definition (~line 2286). Roughly:

```ts
const focusHandledRef = useRef(false);

useEffect(() => {
  if (!router.isReady || focusHandledRef.current) return;
  const f = router.query.f;
  const sectionId = typeof f === "string" ? f : Array.isArray(f) ? f[0] : null;
  if (!sectionId) return;
  if (!Object.values(NAV_SECTION_MAP).some((v) => v.navId === sectionId)) return;

  focusHandledRef.current = true;
  const t = setTimeout(() => scrollToSection(sectionId), 1200);
  return () => clearTimeout(t);
}, [router.isReady, router.query.f, scrollToSection]);
```

Validation reuses `NAV_SECTION_MAP` so the allowed set always matches the sticky-nav tabs. No changes to `scrollToSection`, `NAV_SECTION_MAP`, `DEFAULT_NOMINATION_SECTIONS`, or admin section config.

## Out of scope

- No URL-cleanup `router.replace`.
- No respect for the section being hidden via admin config — if a section is invisible, `scrollToSection` already no-ops because the ref isn't registered, which is the correct behavior.
- No tests. This is glue calling an existing helper; the load-bearing logic (`scrollToSection`, `NAV_SECTION_MAP`) is unchanged.
