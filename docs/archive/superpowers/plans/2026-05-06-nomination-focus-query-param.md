# Nomination `?f=` Focus Query Param Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `?f=<sectionId>` URL query param to the nomination page that auto-scrolls to the named section 1200ms after mount.

**Architecture:** Single `useEffect` in `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`. Reuses the existing `scrollToSection` helper and validates against `NAV_SECTION_MAP`. Fires once per page load, gated by a `useRef` flag. The `f` param is left in the URL for shareability.

**Tech Stack:** Next.js Pages Router (`next/router`), React (`useEffect`, `useRef`).

**Spec:** `docs/superpowers/specs/2026-05-06-nomination-focus-query-param-design.md`

---

## File Structure

**Modify only:** `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`
- Add a `useRef<boolean>` flag (one line) alongside other refs in the component.
- Add a `useEffect` immediately after the `scrollToSection` definition (after line ~2316, the closing `}, []);` of `scrollToSection`).

`router` is already destructured at line 1385 (`const router = useRouter();`). `useRef` and `useEffect` are already imported. `NAV_SECTION_MAP` is in the same file (line 202).

No other files change. No new tests — `scrollToSection` and `NAV_SECTION_MAP` already exist and are exercised by every existing nav-tab click.

---

### Task 1: Add focus-query-param auto-scroll

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

- [ ] **Step 1: Locate the `scrollToSection` definition**

Open the file and confirm `scrollToSection` is defined starting at line 2286 with `const scrollToSection = useCallback((sectionId: string) => {` and ends with `}, []);` (around line 2316). The new effect goes immediately after the closing of this `useCallback`.

- [ ] **Step 2: Add the auto-scroll `useEffect`**

Insert the following block immediately after the closing `}, []);` of `scrollToSection`:

```tsx
  // ?f=<sectionId> — auto-scroll to a named section once on page load.
  // Waits 1200ms so async-loaded sections (topics, supporters, etc.) have
  // rendered and the offset lands correctly. Fires once per mount.
  const focusHandledRef = useRef(false);
  useEffect(() => {
    if (!router.isReady || focusHandledRef.current) return;
    const raw = router.query.f;
    const sectionId = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : null;
    if (!sectionId) return;
    const validNavIds = Object.values(NAV_SECTION_MAP).map((v) => v.navId);
    if (!validNavIds.includes(sectionId)) return;

    focusHandledRef.current = true;
    const t = setTimeout(() => scrollToSection(sectionId), 1200);
    return () => clearTimeout(t);
  }, [router.isReady, router.query.f, scrollToSection]);
```

Notes:
- `router.isReady` ensures `router.query` is populated (Next.js Pages Router quirk on the first render).
- The `Array.isArray` branch handles the unlikely case of `?f=a&f=b` — Next.js parses repeated keys into an array.
- Validation against `NAV_SECTION_MAP` navIds (not keys) — keys differ from navIds (e.g. `voices` → `why`).
- `focusHandledRef.current = true` is set before the timeout so a fast re-render can't double-schedule.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS (no new errors). If there are pre-existing errors unrelated to this change, confirm they are not in `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`.

- [ ] **Step 4: Manual smoke test**

Run: `npm run dev`

Visit each of the following URLs against any podcast/guest pair and confirm the listed behavior. Replace `<slug>` and `<xHandle>` with a real podcast/guest in your dev DB.

1. `http://localhost:3000/podcasts/<slug>/guests/<xHandle>?f=shape`
   - Expected: page loads at top, then ~1.2s later smooth-scrolls to the "Topics & Questions" section. The active sticky-nav tab updates to "Topics & Questions". URL still contains `?f=shape`.
2. `http://localhost:3000/podcasts/<slug>/guests/<xHandle>?f=supporters`
   - Expected: scrolls to the Supporters section after 1.2s.
3. `http://localhost:3000/podcasts/<slug>/guests/<xHandle>?f=nonsense`
   - Expected: no scroll, page behaves normally.
4. `http://localhost:3000/podcasts/<slug>/guests/<xHandle>` (no `f`)
   - Expected: no scroll, page behaves normally.
5. With `?f=shape` loaded and after the auto-scroll fires, manually scroll to the top.
   - Expected: page stays where you scroll it. The auto-scroll does NOT retrigger.

If any of these fail, stop and diagnose before committing.

- [ ] **Step 5: Commit**

```bash
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx
git commit -m "feat(nom): add ?f=<section> query param to auto-scroll on load"
```

---

## Self-Review

**Spec coverage:**
- Read `f` from `router.query` once `router.isReady` — Step 2 ✓
- Validate against `NAV_SECTION_MAP` navIds — Step 2 ✓
- 1200ms delay before scroll — Step 2 ✓
- Fires once per page load — Step 2 (`focusHandledRef`) ✓
- Unknown values: do nothing — Step 2 (early return) ✓
- Param left in URL — Step 2 (no `router.replace`) ✓
- Smoke-test all four scenarios — Step 4 ✓

**Placeholder scan:** None.

**Type consistency:** `scrollToSection: (sectionId: string) => void` — matches usage. `router.query.f` typed as `string | string[] | undefined` per Next.js — handled. `NAV_SECTION_MAP` value shape `{ navId: string; label: string }` — `.navId` access matches the existing `navigationSections` mapper at line 1718.
