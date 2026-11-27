# Nomination Custom Title — Preview Image & SEO Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When admin sets a `custom_title` on a nomination, drive (1) the default share image's heading text, (2) the SEO `<title>` tag, and (3) cache invalidation of all 5 stored guest share variants — with admin-side page reload triggering lazy regeneration.

**Architecture:** Thread an optional `customTitle` through the existing canvas-share pipeline (`types.ts → generate.ts → draw-default.ts`). Update `getServerSideProps` to fetch `custom_title` early so the SSR `pageTitle` honors it. Extend the metadata PUT handler to detect title changes and batch-delete the 5 storage objects under `seo-images/share/guest/{slug}/{handle}/`. Trigger `router.reload()` from the admin's inline edit handler so SSR re-runs with the new title and `useEnsureShareImages` regenerates the missing default image.

**Tech Stack:** Next.js (Pages Router), TypeScript, HTML Canvas API, Supabase Storage, Jest.

**Spec:** [`docs/superpowers/specs/2026-04-29-nomination-custom-title-preview-image-design.md`](../specs/2026-04-29-nomination-custom-title-preview-image-design.md).

---

## File Structure

```
lib/canvas-share/
  types.ts              MODIFY — add customTitle?: string to CanvasShareData
  draw-default.ts       MODIFY — extract buildDefaultTitleSegments(); branch on customTitle
  generate.ts           MODIFY — add customTitle?: string|null to GuestShareGenerationOpts +
                                  DefaultShareImagesOpts; forward into shareData
  useEnsureShareImages.ts  MODIFY — include guest.customTitle in dependency key
  __tests__/
    draw-default.test.ts  CREATE — unit tests for buildDefaultTitleSegments

components/podcast/v3/universal-share/
  types.ts              MODIFY — add customTitle?: string|null to VoteResult
  UniversalShare.tsx    MODIFY — forward shareNominee.customTitle into ensure* opts

components/nomination/
  HeroSection.tsx       MODIFY — call router.reload() after PUT success

pages/podcasts/[slug]/guests/[xHandle]/
  index.tsx             MODIFY — fetch custom_title in getServerSideProps before pageTitle
                                  (line ~720); thread localCustomTitle into guestShareOpts
                                  (line ~1263), into the direct ensureGuestShareImageDefault
                                  call (line ~2795); pass customTitle when opening UniversalShare

pages/api/v2/podcasts/[id]/nominations/[xHandle]/
  metadata.ts           MODIFY — detect custom_title change, resolve slug, delete 5 storage objects
  __tests__/
    metadata.test.ts    CREATE — unit tests for the new deletion path (or extend if file exists)
```

---

## Task 1: Add `customTitle` to canvas-share types

**Files:**
- Modify: `lib/canvas-share/types.ts`
- Modify: `lib/canvas-share/generate.ts`

This task is type-only plumbing; no behavior change yet. Subsequent tasks consume the new fields.

- [ ] **Step 1: Add field to `CanvasShareData`**

In `lib/canvas-share/types.ts`, add `customTitle` immediately below `customText`:

```ts
export interface CanvasShareData {
  guestName: string;
  podcastName: string;
  voteCount: number;
  guestImageUrl?: string;
  podcastImageUrl?: string;
  customText?: string;
  /**
   * Admin-set override for the title heading. When set on `guest_share`
   * + `default` tone, draw-default.ts renders this string in place of
   * the "Get {guest} on {podcast}" tri-color heading. Other templates
   * ignore this field. Empty/whitespace should be coerced to undefined
   * by callers — falsy → fallback to the default heading.
   */
  customTitle?: string;
}
```

- [ ] **Step 2: Add field to `GuestShareGenerationOpts`**

In `lib/canvas-share/generate.ts`, locate the `GuestShareGenerationOpts` interface (around line 98) and add the field:

```ts
export interface GuestShareGenerationOpts {
  podcastSlug: string;
  podcastName: string;
  podcastImageUrl?: string;
  guestName: string;
  guestXHandle: string;
  guestImageUrl?: string;
  voteCount: number;
  customTitle?: string | null;
  deferUntilIdle?: boolean;
}
```

- [ ] **Step 3: Add field to `DefaultShareImagesOpts`**

Same file, locate `DefaultShareImagesOpts` (around line 292) and add the field:

```ts
export interface DefaultShareImagesOpts {
  podcastSlug: string;
  podcastName: string;
  podcastImageUrl?: string;
  guestName: string;
  guestXHandle: string;
  guestImageUrl?: string;
  voteCount: number;
  customTitle?: string | null;
  deferUntilIdle?: boolean;
}
```

- [ ] **Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS (no new type errors). Existing call sites pass `customTitle` as `undefined` implicitly — that's fine because the field is optional.

- [ ] **Step 5: Commit**

```bash
git add lib/canvas-share/types.ts lib/canvas-share/generate.ts
git commit -m "feat(canvas-share): add optional customTitle to share data and opts"
```

---

## Task 2: Extract & test `buildDefaultTitleSegments` helper

**Files:**
- Modify: `lib/canvas-share/draw-default.ts`
- Create: `lib/canvas-share/__tests__/draw-default.test.ts`

The current `drawDefaultTemplate` builds the title segments inline. Extracting them into a pure helper makes the customTitle branch unit-testable without spinning up a canvas.

- [ ] **Step 1: Write failing test for the helper**

Create `lib/canvas-share/__tests__/draw-default.test.ts`:

```ts
import { buildDefaultTitleSegments } from "../draw-default";

describe("buildDefaultTitleSegments", () => {
  it("returns the tri-color 'Get X on Y' segments when customTitle is null", () => {
    const result = buildDefaultTitleSegments(null, "Elon Musk", "Lex Fridman");
    expect(result).toEqual([
      { text: "Get ", color: "#FFFFFF", bold: false },
      { text: "Elon Musk", color: "#FFCC5F", bold: true },
      { text: " on ", color: "#FFFFFF", bold: false },
      { text: "Lex Fridman", color: "#826BFF", bold: true },
    ]);
  });

  it("returns the tri-color segments when customTitle is undefined", () => {
    const result = buildDefaultTitleSegments(undefined, "Guest", "Podcast");
    expect(result).toHaveLength(4);
    expect(result[0].text).toBe("Get ");
    expect(result[3].text).toBe("Podcast");
  });

  it("returns the tri-color segments when customTitle is empty string", () => {
    const result = buildDefaultTitleSegments("", "Guest", "Podcast");
    expect(result).toHaveLength(4);
    expect(result[0].text).toBe("Get ");
  });

  it("returns a single white-bold segment when customTitle is set", () => {
    const result = buildDefaultTitleSegments(
      "The Question Only Lex Can Ask",
      "Elon Musk",
      "Lex Fridman"
    );
    expect(result).toEqual([
      { text: "The Question Only Lex Can Ask", color: "#FFFFFF", bold: true },
    ]);
  });

  it("ignores guest/podcast names when customTitle is set", () => {
    const result = buildDefaultTitleSegments("Custom", "Ignored Guest", "Ignored Podcast");
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Custom");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest lib/canvas-share/__tests__/draw-default.test.ts -t buildDefaultTitleSegments`
Expected: FAIL with `buildDefaultTitleSegments is not a function` (or similar import error).

- [ ] **Step 3: Implement the helper and refactor `drawDefaultTemplate`**

In `lib/canvas-share/draw-default.ts`, export the helper above the `drawDefaultTemplate` function, then refactor the template to call it. Also accept the new `customTitle` from `data`.

Replace the existing "─── Title helpers ───" section header through the end of the file with:

```ts
// ─── Title helpers ───────────────────────────────────────────────────────

interface TitleSegment {
  text: string;
  color: string;
  bold: boolean;
}

/**
 * Build the title segments for the default guest share template.
 *
 * When `customTitle` is set, returns a single white-bold segment so the
 * admin's override renders in the same heading typography (Author 58px
 * bold) as the existing tri-color heading. The wrap behavior is unchanged
 * — drawWrappedTitle handles single- and multi-segment input identically.
 *
 * When `customTitle` is null/undefined/empty, returns the legacy tri-color
 * "Get {guest} on {podcast}" segments.
 */
export function buildDefaultTitleSegments(
  customTitle: string | null | undefined,
  guestName: string,
  podcastName: string
): TitleSegment[] {
  if (customTitle && customTitle.trim().length > 0) {
    return [{ text: customTitle, color: WHITE, bold: true }];
  }
  return [
    { text: "Get ", color: WHITE, bold: false },
    { text: guestName, color: GOLD, bold: true },
    { text: " on ", color: WHITE, bold: false },
    { text: podcastName, color: PURPLE, bold: true },
  ];
}

interface LayoutToken {
  text: string;
  color: string;
  bold: boolean;
  x: number;
}

function drawWrappedTitle(
```

(keep the body of `drawWrappedTitle` exactly as it is today — no changes)

Then update `drawDefaultTemplate` (around line 152) to read `customTitle` and call the helper:

```ts
export function drawDefaultTemplate(
  ctx: CanvasRenderingContext2D,
  data: CanvasShareData,
  images: LoadedImages
): void {
  const { guestName, podcastName, customTitle } = data;

  // 1. Draw background image (all decorations are baked in)
  if (images.background) {
    ctx.drawImage(images.background, 0, 0, W, H);
  } else {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Title — custom override or "Get {guest} on {podcast}"
  const segments = buildDefaultTitleSegments(customTitle, guestName, podcastName);
  drawWrappedTitle(ctx, segments, TITLE_CENTER_X, TITLE_START_Y, TITLE_MAX_W, TITLE_LINE_H, TITLE_FONT_SIZE, TITLE_MAX_LINES);

  // 3. Guest circular photo
  if (images.guest) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(SPEAKER_CX, SPEAKER_CY, SPEAKER_R, 0, Math.PI * 2);
    ctx.clip();
    drawImageCover(ctx, images.guest,
      SPEAKER_CX - SPEAKER_R, SPEAKER_CY - SPEAKER_R,
      SPEAKER_R * 2, SPEAKER_R * 2,
      "top center"
    );
    ctx.restore();
  }

  // 4. Podcast rounded-rect artwork
  if (images.podcast) {
    ctx.save();
    roundedRectPath(ctx, POD_X, POD_Y, POD_W, POD_H, POD_CORNER);
    ctx.clip();
    drawImageCover(ctx, images.podcast, POD_X, POD_Y, POD_W, POD_H);
    ctx.restore();
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest lib/canvas-share/__tests__/draw-default.test.ts -t buildDefaultTitleSegments`
Expected: PASS for all 5 cases.

- [ ] **Step 5: Run TypeScript check**

Run: `npx tsc --noEmit`
Expected: PASS (no new errors).

- [ ] **Step 6: Commit**

```bash
git add lib/canvas-share/draw-default.ts lib/canvas-share/__tests__/draw-default.test.ts
git commit -m "feat(canvas-share): render customTitle override in default template"
```

---

## Task 3: Thread `customTitle` through `generate.ts`

**Files:**
- Modify: `lib/canvas-share/generate.ts`

The generation functions need to pass `customTitle` from opts into the `CanvasShareData` they construct.

- [ ] **Step 1: Update `ensureGuestShareImages`**

In `lib/canvas-share/generate.ts`, find the `ensureGuestShareImages` function (around line 113). The `shareData` is built once outside the loop (around line 118). Add `customTitle`:

Replace:

```ts
  const shareData: CanvasShareData = {
    guestName: opts.guestName,
    podcastName: opts.podcastName,
    voteCount: opts.voteCount,
    guestImageUrl: opts.guestImageUrl,
    podcastImageUrl: opts.podcastImageUrl,
  };
```

With:

```ts
  const shareData: CanvasShareData = {
    guestName: opts.guestName,
    podcastName: opts.podcastName,
    voteCount: opts.voteCount,
    guestImageUrl: opts.guestImageUrl,
    podcastImageUrl: opts.podcastImageUrl,
    customTitle: opts.customTitle ?? undefined,
  };
```

- [ ] **Step 2: Update `ensureGuestShareImageDefault`**

Same file, find `ensureGuestShareImageDefault` (around line 159). The `shareData` is built inside the try block (around line 175). Make the same change:

Replace:

```ts
    const shareData: CanvasShareData = {
      guestName: opts.guestName,
      podcastName: opts.podcastName,
      voteCount: opts.voteCount,
      guestImageUrl: opts.guestImageUrl,
      podcastImageUrl: opts.podcastImageUrl,
    };
```

With:

```ts
    const shareData: CanvasShareData = {
      guestName: opts.guestName,
      podcastName: opts.podcastName,
      voteCount: opts.voteCount,
      guestImageUrl: opts.guestImageUrl,
      podcastImageUrl: opts.podcastImageUrl,
      customTitle: opts.customTitle ?? undefined,
    };
```

- [ ] **Step 3: Update `ensureDefaultShareImages` to forward `customTitle`**

Same file, find `ensureDefaultShareImages` (around line 307). It calls `ensureGuestShareImageDefault` with explicit fields. Add `customTitle`:

Replace:

```ts
    ensureGuestShareImageDefault({
      podcastSlug: opts.podcastSlug,
      podcastName: opts.podcastName,
      podcastImageUrl: opts.podcastImageUrl,
      guestName: opts.guestName,
      guestXHandle: opts.guestXHandle,
      guestImageUrl: opts.guestImageUrl,
      voteCount: opts.voteCount,
      deferUntilIdle: opts.deferUntilIdle,
    }),
```

With:

```ts
    ensureGuestShareImageDefault({
      podcastSlug: opts.podcastSlug,
      podcastName: opts.podcastName,
      podcastImageUrl: opts.podcastImageUrl,
      guestName: opts.guestName,
      guestXHandle: opts.guestXHandle,
      guestImageUrl: opts.guestImageUrl,
      voteCount: opts.voteCount,
      customTitle: opts.customTitle,
      deferUntilIdle: opts.deferUntilIdle,
    }),
```

- [ ] **Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/canvas-share/generate.ts
git commit -m "feat(canvas-share): forward customTitle through ensure*ShareImage(s)"
```

---

## Task 4: Include `customTitle` in `useEnsureShareImages` dependency key

**Files:**
- Modify: `lib/canvas-share/useEnsureShareImages.ts`

A `customTitle` change must re-trigger the effect so the (now-deleted from storage) image regenerates with the new title. Without this, React would skip the effect because the dep key string didn't change.

- [ ] **Step 1: Update the `guestKey` dependency string**

In `lib/canvas-share/useEnsureShareImages.ts`, find the `guestKey` builder around line 64-66. Replace:

```ts
  const guestKey = guest
    ? `${guest.podcastSlug}|${guest.guestXHandle}|${guest.guestName}|${guest.guestImageUrl ?? ""}`
    : "";
```

With:

```ts
  const guestKey = guest
    ? `${guest.podcastSlug}|${guest.guestXHandle}|${guest.guestName}|${guest.guestImageUrl ?? ""}|${guest.customTitle ?? ""}`
    : "";
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS. (`guest.customTitle` is the field added in Task 1.)

- [ ] **Step 3: Commit**

```bash
git add lib/canvas-share/useEnsureShareImages.ts
git commit -m "feat(canvas-share): re-trigger guest share regen when customTitle changes"
```

---

## Task 5: Page-level call sites — pass `localCustomTitle`

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

Two call sites on the nomination page must pass the live `localCustomTitle` so regeneration uses the override. (The third caller, `UniversalShare.tsx`, is handled in Task 8.)

- [ ] **Step 1: Add `customTitle` to `guestShareOpts`**

In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, find the `guestShareOpts` builder around line 1263. Replace:

```ts
  const guestShareOpts = podcast && shareGuestHandle && shareGuestName
    ? {
        podcastSlug: podcast.slug,
        podcastName: podcast.name ?? "",
        podcastImageUrl: podcast.image_url ?? undefined,
        guestName: shareGuestName,
        guestXHandle: shareGuestHandle,
        guestImageUrl: nominee?.image_url ?? undefined,
        voteCount: nomination?.votes_count ?? 0,
      }
    : undefined;
```

With:

```ts
  const guestShareOpts = podcast && shareGuestHandle && shareGuestName
    ? {
        podcastSlug: podcast.slug,
        podcastName: podcast.name ?? "",
        podcastImageUrl: podcast.image_url ?? undefined,
        guestName: shareGuestName,
        guestXHandle: shareGuestHandle,
        guestImageUrl: nominee?.image_url ?? undefined,
        voteCount: nomination?.votes_count ?? 0,
        customTitle: localCustomTitle,
      }
    : undefined;
```

- [ ] **Step 2: Add `customTitle` to the post-photo-replace direct call**

Same file, find the `ensureGuestShareImageDefault` call around line 2795 (inside the speaker-photo replace handler). Replace:

```ts
                      ensureGuestShareImageDefault({
                        podcastSlug: podcast.slug,
                        podcastName: podcast.name ?? "",
                        podcastImageUrl: podcast.image_url ?? undefined,
                        guestName: shareGuestName,
                        guestXHandle: shareGuestHandle,
                        guestImageUrl: bustedUrl,
                        voteCount: nomination?.votes_count ?? 0,
                        deferUntilIdle: false,
                      }).catch(() => {});
```

With:

```ts
                      ensureGuestShareImageDefault({
                        podcastSlug: podcast.slug,
                        podcastName: podcast.name ?? "",
                        podcastImageUrl: podcast.image_url ?? undefined,
                        guestName: shareGuestName,
                        guestXHandle: shareGuestHandle,
                        guestImageUrl: bustedUrl,
                        voteCount: nomination?.votes_count ?? 0,
                        customTitle: localCustomTitle,
                        deferUntilIdle: false,
                      }).catch(() => {});
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add pages/podcasts/\[slug\]/guests/\[xHandle\]/index.tsx
git commit -m "feat(nomination): thread custom_title into share image generation"
```

---

## Task 6: Server-side SEO — fetch `custom_title` and use in `pageTitle`

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

The SSR `pageTitle` is built at line 720, but `custom_title` is currently only fetched on the user path (after the bot fast-path returns). To make both paths honor the override, add a small targeted query before line 720.

- [ ] **Step 1: Add the metadata fetch**

In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, locate the section around line 706-720 that builds SEO metadata (starts with `// 6. Build SEO metadata`). Add the `custom_title` fetch immediately above the `displayName` line. Replace:

```ts
    // 6. Build SEO metadata
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXT_PUBLIC_BASE_URL ||
      "https://dlogos.xyz";
    const displayName = generateDisplayName(nominee);
    const canonicalUrl = `${baseUrl}${generatePodGuestUrl(podcast.slug, formattedHandle) || ""}`;

    // Use share image as primary OG image, fall back to high-res nominee avatar
    // If ?t= param provided and valid, use that variant; otherwise use default (gd)
    const shareParam = templateParam && isValidShareParam(templateParam) ? templateParam : "gd";
    const imageUrl = getGuestShareImageUrl(podcast.slug, formattedHandle, shareParam)
      ?? (nominee.image_url ? getHighResTwitterAvatar(nominee.image_url) : "");

    const pageTitle = `Get ${displayName} on ${podcast.name} | dLogos`;
```

With:

```ts
    // 6. Build SEO metadata
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXT_PUBLIC_BASE_URL ||
      "https://dlogos.xyz";
    const displayName = generateDisplayName(nominee);
    const canonicalUrl = `${baseUrl}${generatePodGuestUrl(podcast.slug, formattedHandle) || ""}`;

    // Fetch admin-set custom_title (if any) so the SSR <title> and the
    // OG image both honor the override. Runs before the user-path
    // metadata Promise.allSettled so the bot fast-path also sees it.
    const { data: customTitleRow } = await supabase
      .from("podcast_nomination_metadata")
      .select("custom_title")
      .eq("podcast_id", podcast.id)
      .eq("x_handle", formattedHandle)
      .maybeSingle();
    const customTitle = customTitleRow?.custom_title?.trim() || null;

    // Use share image as primary OG image, fall back to high-res nominee avatar
    // If ?t= param provided and valid, use that variant; otherwise use default (gd)
    const shareParam = templateParam && isValidShareParam(templateParam) ? templateParam : "gd";
    const imageUrl = getGuestShareImageUrl(podcast.slug, formattedHandle, shareParam)
      ?? (nominee.image_url ? getHighResTwitterAvatar(nominee.image_url) : "");

    const pageTitle = customTitle
      ? `${customTitle} | dLogos`
      : `Get ${displayName} on ${podcast.name} | dLogos`;
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Manual smoke test (server-side)**

Start dev server: `npm run dev`
Visit any nomination URL with a known `custom_title` set (or set one via the existing inline edit, then refresh). View page source and confirm `<title>` shows `{custom_title} | dLogos`. Visit a nomination without a custom title and confirm `<title>` shows `Get {speaker} on {podcast} | dLogos` (legacy format).

- [ ] **Step 4: Commit**

```bash
git add pages/podcasts/\[slug\]/guests/\[xHandle\]/index.tsx
git commit -m "feat(seo): use custom_title for nomination page <title> and OG title"
```

---

## Task 7: PUT handler — detect `custom_title` change and delete storage variants

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts`
- Create or extend: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/__tests__/metadata.test.ts`

When the admin saves a new `custom_title`, the 5 stored guest share variants (`gd`/`gc`/`gt`/`gr`/`gh`) at `seo-images/share/guest/{slug}/{handle}/` must be deleted so the next page load (or share-modal open) regenerates them with the override.

- [ ] **Step 1: Write a failing test for the deletion path**

Create `pages/api/v2/podcasts/[id]/nominations/[xHandle]/__tests__/metadata.test.ts`:

```ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../metadata";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
}));
jest.mock("@/utils/auth", () => ({
  getAllAuthUserProfileId: jest.fn().mockResolvedValue("admin-profile-id"),
}));
jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (message: string) => ({ success: false, error: message, data: null }),
}));
jest.mock("@/utils/utils", () => ({
  ...jest.requireActual("@/utils/utils"),
  isDLogosEmail: () => true, // Treat all auth as admin in tests
  formatTwitterHandle: (h: string) => h.replace(/^@/, "").toLowerCase(),
}));

import { createBackendSupabaseClient } from "@/services/backendAuthService";

interface MockSupabase {
  storage: {
    from: jest.Mock;
  };
  from: jest.Mock;
}

function buildSupabaseMock({
  previousCustomTitle,
  podcastSlug,
  upsertedRow,
  storageRemove,
}: {
  previousCustomTitle: string | null;
  podcastSlug: string;
  upsertedRow: Record<string, unknown>;
  storageRemove: jest.Mock;
}): MockSupabase {
  const fromImpl = (table: string) => {
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({ data: { email: "admin@dlogos.xyz" }, error: null }),
          }),
        }),
      };
    }
    if (table === "podcasts") {
      return {
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({ data: { slug: podcastSlug }, error: null }),
          }),
        }),
      };
    }
    if (table === "podcast_nomination_metadata") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: jest.fn().mockResolvedValue({
                data: previousCustomTitle === null ? null : { custom_title: previousCustomTitle },
                error: null,
              }),
            }),
          }),
        }),
        upsert: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: upsertedRow, error: null }),
          }),
        }),
      };
    }
    throw new Error(`Unexpected table: ${table}`);
  };

  return {
    storage: {
      from: jest.fn(() => ({ remove: storageRemove })),
    },
    from: jest.fn(fromImpl),
  };
}

describe("PUT /api/v2/podcasts/[id]/nominations/[xHandle]/metadata — custom_title change", () => {
  const PODCAST_ID = "00000000-0000-4000-8000-000000000001";
  const X_HANDLE = "elonmusk";
  const SLUG = "lex-fridman";

  const baseUpsertedRow = {
    id: "metadata-id",
    podcast_id: PODCAST_ID,
    x_handle: X_HANDLE,
    why_this_matters: null,
    hook: null,
    custom_title: "New Title",
    sources: [],
    nomination_status: "accepted",
    status_url: null,
    status_note: null,
    page_config: null,
    created_at: "2026-04-29T00:00:00Z",
    updated_at: "2026-04-29T00:00:00Z",
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("deletes all 5 guest share variants when custom_title changes from null to a value", async () => {
    const remove = jest.fn().mockResolvedValue({ data: [], error: null });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(
      buildSupabaseMock({
        previousCustomTitle: null,
        podcastSlug: SLUG,
        upsertedRow: baseUpsertedRow,
        storageRemove: remove,
      })
    );

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: X_HANDLE },
      body: { custom_title: "New Title" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith([
      `share/guest/${SLUG}/${X_HANDLE}/gd.jpg`,
      `share/guest/${SLUG}/${X_HANDLE}/gc.jpg`,
      `share/guest/${SLUG}/${X_HANDLE}/gt.jpg`,
      `share/guest/${SLUG}/${X_HANDLE}/gr.jpg`,
      `share/guest/${SLUG}/${X_HANDLE}/gh.jpg`,
    ]);
  });

  it("deletes variants when custom_title changes from a value to null", async () => {
    const remove = jest.fn().mockResolvedValue({ data: [], error: null });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(
      buildSupabaseMock({
        previousCustomTitle: "Old Title",
        podcastSlug: SLUG,
        upsertedRow: { ...baseUpsertedRow, custom_title: null },
        storageRemove: remove,
      })
    );

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: X_HANDLE },
      body: { custom_title: null },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("does NOT delete variants when custom_title is unchanged", async () => {
    const remove = jest.fn();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(
      buildSupabaseMock({
        previousCustomTitle: "Same Title",
        podcastSlug: SLUG,
        upsertedRow: { ...baseUpsertedRow, custom_title: "Same Title" },
        storageRemove: remove,
      })
    );

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: X_HANDLE },
      body: { custom_title: "Same Title" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(remove).not.toHaveBeenCalled();
  });

  it("does NOT delete variants when custom_title is not in the body", async () => {
    const remove = jest.fn();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(
      buildSupabaseMock({
        previousCustomTitle: "Existing Title",
        podcastSlug: SLUG,
        upsertedRow: baseUpsertedRow,
        storageRemove: remove,
      })
    );

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: X_HANDLE },
      body: { hook: "Some hook update, no title change" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(remove).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/__tests__/metadata.test.ts`
Expected: FAIL — the handler doesn't currently call `storage.remove` at all, so the deletion-expecting tests fail.

- [ ] **Step 3: Implement the deletion logic in the handler**

In `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts`, locate the PUT branch (starts at line 200). Add the previous-title read before the upsert and the storage cleanup after.

Insert immediately after the line `if (!isAdmin) { return res.status(403)... }` (around line 237) and before `// Build update object with only provided fields` (around line 239), the previous-title fetch:

```ts
      // Read existing custom_title (and podcast slug) so we can detect a
      // change after the upsert and invalidate stored share image variants.
      // We only need this when custom_title is part of the request — skip
      // the round-trip otherwise.
      let previousCustomTitle: string | null = null;
      let podcastSlug: string | null = null;
      const customTitleInRequest = custom_title !== undefined;
      if (customTitleInRequest) {
        const [prevMetadataRes, podcastRes] = await Promise.all([
          supabase
            .from("podcast_nomination_metadata")
            .select("custom_title")
            .eq("podcast_id", podcastId)
            .eq("x_handle", normalizedHandle)
            .maybeSingle(),
          supabase
            .from("podcasts")
            .select("slug")
            .eq("id", podcastId)
            .single(),
        ]);
        previousCustomTitle = prevMetadataRes.data?.custom_title ?? null;
        podcastSlug = podcastRes.data?.slug ?? null;
      }
```

Then after the upsert, locate the response building block (around line 294, starting `const response: NominationMetadata = {`). Insert the deletion logic immediately before that:

```ts
      // If custom_title changed (and we resolved a slug), invalidate the
      // 5 stored guest share image variants so the next visit regenerates
      // them with the new heading. Idempotent — remove() succeeds on
      // missing files. Best-effort: storage failures are logged but do
      // not roll back the DB update.
      if (customTitleInRequest && podcastSlug) {
        const newCustomTitle: string | null = (data?.custom_title as string | null) ?? null;
        if (newCustomTitle !== previousCustomTitle) {
          const variantPaths = ["gd", "gc", "gt", "gr", "gh"].map(
            (code) => `share/guest/${podcastSlug}/${normalizedHandle}/${code}.jpg`
          );
          const { error: removeError } = await supabase.storage
            .from("seo-images")
            .remove(variantPaths);
          if (removeError) {
            console.warn(
              "[metadata PUT] Failed to invalidate share image variants:",
              removeError
            );
          }
        }
      }
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx jest pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/__tests__/metadata.test.ts`
Expected: PASS for all 4 cases.

- [ ] **Step 5: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/metadata.ts \
        pages/api/v2/podcasts/\[id\]/nominations/\[xHandle\]/__tests__/metadata.test.ts
git commit -m "feat(api): invalidate guest share variants when custom_title changes"
```

---

## Task 8: Forward `customTitle` through `UniversalShare` modal

**Files:**
- Modify: `components/podcast/v3/universal-share/types.ts`
- Modify: `components/podcast/v3/universal-share/UniversalShare.tsx`
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

The share modal generates default + 4 tone variants when opened. Without threading `customTitle`, a race exists: if the admin opens the share modal before `useEnsureShareImages` finishes the page-level idle-deferred regeneration, the modal would regenerate `gd.jpg` without the override.

- [ ] **Step 1: Add `customTitle` to `VoteResult`**

In `components/podcast/v3/universal-share/types.ts`, around line 33, replace:

```ts
export interface VoteResult {
  nominee: ProfileSearchResult;
  votesCount: number;
}
```

With:

```ts
export interface VoteResult {
  nominee: ProfileSearchResult;
  votesCount: number;
  /** Admin-set heading override for the default share image. */
  customTitle?: string | null;
}
```

- [ ] **Step 2: Forward `customTitle` from `shareNominee` into the modal's ensure* opts**

In `components/podcast/v3/universal-share/UniversalShare.tsx`, find the effect that pre-generates share images when the modal opens (around line 179). Locate the `opts` builder around line 184 and add `customTitle`:

Replace:

```ts
    if (shareNominee?.nominee?.x_handle) {
      const nominee = shareNominee.nominee;
      const opts = {
        podcastSlug: podcast.slug,
        podcastName: podcast.name ?? "",
        podcastImageUrl: podcast.image_url ?? undefined,
        guestName: `${nominee.first_name ?? ""} ${nominee.last_name ?? ""}`.trim() || nominee.x_handle,
        guestXHandle: nominee.x_handle,
        guestImageUrl: nominee.image_url ?? undefined,
        voteCount: shareNominee.votesCount ?? 0,
      };
```

With:

```ts
    if (shareNominee?.nominee?.x_handle) {
      const nominee = shareNominee.nominee;
      const opts = {
        podcastSlug: podcast.slug,
        podcastName: podcast.name ?? "",
        podcastImageUrl: podcast.image_url ?? undefined,
        guestName: `${nominee.first_name ?? ""} ${nominee.last_name ?? ""}`.trim() || nominee.x_handle,
        guestXHandle: nominee.x_handle,
        guestImageUrl: nominee.image_url ?? undefined,
        voteCount: shareNominee.votesCount ?? 0,
        customTitle: shareNominee.customTitle ?? null,
      };
```

- [ ] **Step 3: Pass `customTitle` when constructing `VoteResult` objects on the nomination page**

In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, three places build a `VoteResult`-shaped object that flows into `<UniversalShare>` and have `localCustomTitle` in scope. Add `customTitle: localCustomTitle` to each.

**Place 1 — `handleShare` around line 2243:**

Replace:

```ts
  const handleShare = () => {
    if (!podcast || !nominee) return;
    setUniversalShareNominee({
      nominee: {
        id: nominee.id || "",
        first_name: nominee.first_name,
```

(...then a few lines further down...)

```ts
      },
      votesCount: totalSignatures || fallbackSignaturesCount || 0,
    });
    setShowUniversalShare(true);
  };
```

With (only the closing object literal — the `nominee:` block above stays unchanged):

```ts
      },
      votesCount: totalSignatures || fallbackSignaturesCount || 0,
      customTitle: localCustomTitle,
    });
    setShowUniversalShare(true);
  };
```

**Place 2 — `handleOpenCommentFlow` around line 2262:**

Same pattern — find the `votesCount: totalSignatures || fallbackSignaturesCount || 0,` line inside `setUniversalShareNominee({...})` and add `customTitle: localCustomTitle,` immediately after it.

**Place 3 — `onSuggestTopic` callback around line 3146:**

Find:

```ts
                            setUniversalShareVoteResult({
                              nominee: {
                                id: nominee.id || "",
                                first_name: nominee.first_name || undefined,
```

(...keep the nominee block unchanged...)

```ts
                              votesCount: totalSignatures || fallbackSignaturesCount || 0,
                            });
```

Replace the closing 2 lines with:

```ts
                              votesCount: totalSignatures || fallbackSignaturesCount || 0,
                              customTitle: localCustomTitle,
                            });
```

**Skip** the recovery-flow construction sites at line 1451 (`setUniversalShareVoteResult({ nominee: pending.nominee, votesCount: pending.votesCount })`) and line 2058 (the auth-bounce recovery): both restore state from a stored `pending` object that doesn't carry `customTitle`. These flows don't fire right after a title save and the modal's HEAD-check skips regen if the (page-reloaded) `gd.jpg` already exists.

- [ ] **Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/podcast/v3/universal-share/types.ts \
        components/podcast/v3/universal-share/UniversalShare.tsx \
        pages/podcasts/\[slug\]/guests/\[xHandle\]/index.tsx
git commit -m "feat(share): forward customTitle through universal share modal"
```

---

## Task 9: HeroSection — `router.reload()` after PUT success

**Files:**
- Modify: `components/nomination/HeroSection.tsx`

After the admin saves a new `custom_title`, force a hard reload so SSR re-runs (picking up the new title for `<title>` and OG image regen) and `useEnsureShareImages` re-renders the missing default share image with the override.

- [ ] **Step 1: Import `useRouter` and add the reload call**

In `components/nomination/HeroSection.tsx`, add `useRouter` to the imports near the top:

```ts
import { useRouter } from "next/router";
```

Then, inside the `HeroSection` component (above the `handleEditSave` definition), get the router instance:

```ts
    const router = useRouter();
```

Modify `handleEditSave` (around line 46-78) to trigger a reload after success. Replace:

```ts
    const handleEditSave = async () => {
      if (!podcastId || !xHandle) return;
      const trimmed = editValue.trim();
      // If empty or same as default, clear custom title
      const newTitle = trimmed && trimmed !== defaultTitle ? trimmed : null;

      setIsSaving(true);
      try {
        const accessToken = await getFEAccessToken();
        if (!accessToken) {
          toast.error("Authentication required");
          setIsSaving(false);
          return;
        }
        const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(xHandle)}/metadata`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ custom_title: newTitle }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "Failed to save");
        onCustomTitleSaved?.(newTitle);
        setIsEditingTitle(false);
        toast.success("Title updated");
      } catch (err) {
        toast.error("Failed to save title");
      } finally {
        setIsSaving(false);
      }
    };
```

With:

```ts
    const handleEditSave = async () => {
      if (!podcastId || !xHandle) return;
      const trimmed = editValue.trim();
      // If empty or same as default, clear custom title
      const newTitle = trimmed && trimmed !== defaultTitle ? trimmed : null;
      const titleChanged = (newTitle ?? null) !== (customTitle ?? null);

      setIsSaving(true);
      try {
        const accessToken = await getFEAccessToken();
        if (!accessToken) {
          toast.error("Authentication required");
          setIsSaving(false);
          return;
        }
        const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(xHandle)}/metadata`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ custom_title: newTitle }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "Failed to save");
        onCustomTitleSaved?.(newTitle);
        setIsEditingTitle(false);
        toast.success("Title updated");
        // When the title actually changed, the PUT handler invalidated the
        // 5 stored share image variants. Reload so SSR rebuilds with the
        // new <title>/OG title and useEnsureShareImages re-generates the
        // default share image with the override.
        if (titleChanged) {
          router.reload();
        }
      } catch (err) {
        toast.error("Failed to save title");
      } finally {
        setIsSaving(false);
      }
    };
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add components/nomination/HeroSection.tsx
git commit -m "feat(nomination): reload after custom_title save to refresh SSR + OG image"
```

---

## Task 10: End-to-end verification

This is a manual-only task. UI / canvas / OG flow can't be unit-tested end-to-end without browser automation, so verify by hand.

- [ ] **Step 1: Start the dev server**

Run: `npm run dev`
Wait for: `ready started server on http://localhost:3000`.

- [ ] **Step 2: Verify legacy fallback (no `custom_title` set)**

Navigate to a nomination URL where `podcast_nomination_metadata.custom_title` is null (use the Supabase dashboard or psql to confirm). Confirm:

- Page renders with hero showing `Get {speaker} on {podcast}`.
- Browser tab title (DevTools → Elements → `<head>` → `<title>`) reads `Get {speaker} on {podcast} | dLogos`.
- After ~2-3 seconds (idle defer) the OG image at `/storage/v1/object/public/seo-images/share/guest/{slug}/{handle}/gd.jpg` exists and shows the tri-color heading. Open it directly in a new tab to view.

- [ ] **Step 3: Set a `custom_title` via the inline admin edit**

Sign in as a `@dlogos.xyz` user. Click the pencil icon next to the hero title. Enter a custom title (e.g. `"Why this is the conversation we need now"`). Click the check.

Confirm:

- Toast shows "Title updated".
- Page reloads automatically.
- Hero now renders the custom title.
- `<title>` in the head reads `Why this is the conversation we need now | dLogos`.
- After idle defer, `gd.jpg` regenerates and displays the custom title in white Author 58px bold (no gold/purple segments). Verify by opening the URL directly with a cache-busting query param like `?_=` + `Date.now()`.

- [ ] **Step 4: Verify all 5 storage variants got cleared**

Open the Supabase Dashboard → Storage → `seo-images` bucket → `share/guest/{slug}/{handle}/`. Immediately after the save in Step 3 (before the page reload completes its regeneration), confirm `gd.jpg`, `gc.jpg`, `gt.jpg`, `gr.jpg`, `gh.jpg` are all gone or being recreated. After a few seconds, `gd.jpg` should reappear; the other 4 reappear only after opening the share modal.

- [ ] **Step 5: Verify share modal regenerates other tone variants with `customTitle`**

Open the universal share modal for the nomination (click the Share button). Wait a few seconds. Open the Supabase storage UI again — `gc/gt/gr/gh.jpg` should now exist. Open `gd.jpg` from storage: it shows the custom title (white). Open the others: they show the legacy `guestName` / `podcastName` heading (custom title is intentionally NOT applied to non-default tones — see spec §1 out-of-scope).

- [ ] **Step 6: Clear the `custom_title` and verify rollback**

Click the pencil icon, clear the input (empty string), click check. Confirm:

- Toast "Title updated".
- Page reloads.
- Hero reverts to `Get {speaker} on {podcast}`.
- `<title>` reverts to `Get {speaker} on {podcast} | dLogos`.
- `gd.jpg` regenerates with the tri-color "Get X on Y" heading (after a few seconds).

- [ ] **Step 7: Verify SEO bot path**

Run: `curl -s -A "Twitterbot/1.0" http://localhost:3000/podcasts/{slug}/guests/{handle} | grep -E "<title>|og:title"`
Expected: title contains the current `custom_title` (or the legacy format if cleared in Step 6).

- [ ] **Step 8: Run all tests**

Run: `npx jest`
Expected: PASS — including the new tests from Tasks 2 and 7, plus all pre-existing tests.

- [ ] **Step 9: Run the full TypeScript check**

Run: `npx tsc --noEmit`
Expected: PASS, no errors.

- [ ] **Step 10: Final review pass**

Inspect `git log --oneline feature/bld-1951` since the start of this plan — confirm one commit per task (8 implementation commits + 1 spec amendment), no WIP markers, no skipped hooks. Push the branch when ready.

---

## Notes for executors

- The custom title is rendered as **single-string white Author 58px bold**, matching the heading typography but not the tri-color segmentation. This is the user-approved choice — do not introduce gold/purple accenting for arbitrary text.
- Only `draw-default.ts` reads `customTitle`. Do NOT modify `draw-casual.ts`, `draw-thoughtful.ts`, `draw-rally.ts`, or `draw-hype.ts` — their multi-element heading stacks aren't a fit for arbitrary strings, and that scope was explicitly excluded by the user.
- The unrelated `customText` field on `CanvasShareData` is for footer pills in casual/thoughtful/rally/hype — leave it alone, do not repurpose.
- `remove()` from Supabase storage is idempotent — silently OK if a file isn't present. Don't add extra "exists?" checks.
- The reload in Task 9 must come AFTER `toast.success` so the admin sees the confirmation. The `router.reload()` call is non-blocking from React's perspective; the next render is the SSR'd page.
