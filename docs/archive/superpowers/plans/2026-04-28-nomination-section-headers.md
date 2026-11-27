# Nomination Section Headers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Standardize the nomination page section headers on the V3 podcast page pattern (heading + optional subheading + optional right-side CTA + sticky-on-scroll), add a "Suggest a topic or question" CTA on the Shape section and a "Submit Media" CTA on the What-People-Are-Saying section (the latter saving to embedded media for podcast/speaker/nomination), and remove the redundant bottom CTA below topics.

**Architecture:** Extend the existing `V3SectionHeader` component with two opt-in props (`titleNode`, `collapsible`) and widen `subtitle` to `ReactNode`. Reuse `V3SectionHeader` (with `collapsible={false}`) across seven nomination section components, slotting the existing `EditableSectionHeading` into the new `titleNode` so admin-editable titles keep working. Add public CTAs on only Shape and Voices. For the Voices CTA, extend the existing `SubmitPodcastEmbeddedMediaSchema` + `/api/v2/embedded-media/submit` endpoint + `SubmitHighlightModal` with optional `speaker_x_handle` + `show_on_*` flags so a single submission populates podcast/speaker/nomination scopes with a scope-aware `order`.

**Tech Stack:** Next.js Pages Router, TypeScript, TailwindCSS, Supabase (Postgres + service-role client), Zod, Jest with `node-mocks-http`.

**Spec:** [docs/superpowers/specs/2026-04-28-nomination-section-headers-design.md](../specs/2026-04-28-nomination-section-headers-design.md)

---

## File Structure

**Modify:**
- `schemas/podcast.ts` — extend `SubmitPodcastEmbeddedMediaSchema` with optional fields
- `pages/api/v2/embedded-media/submit.ts` — accept new fields; scope-aware order; persist `speaker_x_handle` + `show_on_*`
- `components/podcast/v3/V3SectionHeader.tsx` — add `titleNode`, `collapsible` props; widen `subtitle` to `ReactNode`
- `components/podcast/v3/SubmitHighlightModal.tsx` — add 4 optional props passed through to POST body
- `components/nomination/NominationContextSection.tsx` — wrap header in V3SectionHeader
- `components/nomination/NominationCatalystsSection.tsx` — wrap header (subtitle is ReactNode for rotating subtext)
- `components/nomination/NominationUpdatesSection.tsx` — wrap header
- `components/podcast/v2/NominationSupportersSection.tsx` — wrap header (preserves existing "{n} people catalyzing dialogue" subtitle)
- `components/nomination/RelatedNominations.tsx` — wrap each sub-section header; navigation arrows go into `rightContent`
- `components/nomination/ShapeDiscussionSection.tsx` — wrap header; add "Suggest a topic or question" CTA in `rightContent`; **delete** bottom button (lines 778-787)
- `components/nomination/NominationEmbeddedMediaSection.tsx` — wrap header (both empty and populated states); add "Submit Media" CTA + auth gate + `SubmitHighlightModal`

**Create:**
- `schemas/__tests__/podcast-submit-embedded-media.test.ts` — schema tests
- `pages/api/v2/embedded-media/__tests__/submit.test.ts` — endpoint tests

---

## Task 1: Extend `SubmitPodcastEmbeddedMediaSchema` with `speaker_x_handle` and `show_on_*` flags

**Files:**
- Modify: `schemas/podcast.ts:408-413`
- Create: `schemas/__tests__/podcast-submit-embedded-media.test.ts`

- [ ] **Step 1: Write failing schema tests**

```ts
// schemas/__tests__/podcast-submit-embedded-media.test.ts
import { SubmitPodcastEmbeddedMediaSchema } from "@/schemas/podcast";

describe("SubmitPodcastEmbeddedMediaSchema", () => {
  const baseInput = {
    podcast_id: "00000000-0000-4000-8000-000000000001",
    asset_url: "https://x.com/example/status/1",
  };

  it("accepts the minimal Community Highlights payload and applies defaults", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse(baseInput);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.show_on_podcast).toBe(true);
    expect(result.data.show_on_speaker).toBe(false);
    expect(result.data.show_on_nomination).toBe(false);
    expect(result.data.speaker_x_handle).toBeUndefined();
    expect(result.data.asset_type).toBe("media");
  });

  it("accepts a nomination submission with speaker handle and all show_on flags", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse({
      ...baseInput,
      speaker_x_handle: "@example",
      show_on_podcast: true,
      show_on_speaker: true,
      show_on_nomination: true,
      description: "Why this matters",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.speaker_x_handle).toBe("@example");
    expect(result.data.show_on_speaker).toBe(true);
    expect(result.data.show_on_nomination).toBe(true);
  });

  it("accepts speaker_x_handle as null", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse({
      ...baseInput,
      speaker_x_handle: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty string speaker_x_handle", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse({
      ...baseInput,
      speaker_x_handle: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects non-uuid podcast_id", () => {
    const result = SubmitPodcastEmbeddedMediaSchema.safeParse({
      ...baseInput,
      podcast_id: "not-a-uuid",
    });
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- schemas/__tests__/podcast-submit-embedded-media.test.ts`
Expected: tests for the new fields fail (defaults missing, accepting `null`, rejecting empty string).

- [ ] **Step 3: Update the schema**

Replace the existing `SubmitPodcastEmbeddedMediaSchema` block in `schemas/podcast.ts` (around line 408):

```ts
export const SubmitPodcastEmbeddedMediaSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format"),
  asset_url: z.string().url("Invalid asset URL"),
  description: z.string().max(500, "Description cannot exceed 500 characters").optional().nullable(),
  asset_type: z.enum(["media", "link"]).default("media"),
  // Optional fields for nomination/speaker submissions. Defaults preserve the
  // current Community Highlights behavior (podcast-only).
  speaker_x_handle: z.string().min(1, "speaker_x_handle cannot be empty").optional().nullable(),
  show_on_podcast: z.boolean().optional().default(true),
  show_on_speaker: z.boolean().optional().default(false),
  show_on_nomination: z.boolean().optional().default(false),
});
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- schemas/__tests__/podcast-submit-embedded-media.test.ts`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add schemas/podcast.ts schemas/__tests__/podcast-submit-embedded-media.test.ts
git commit -m "feat(schema): extend SubmitPodcastEmbeddedMediaSchema with speaker handle + show_on flags"
```

---

## Task 2: Extend `/api/v2/embedded-media/submit` to accept the new fields with scope-aware order

**Files:**
- Modify: `pages/api/v2/embedded-media/submit.ts`
- Create: `pages/api/v2/embedded-media/__tests__/submit.test.ts`

- [ ] **Step 1: Write failing endpoint tests**

```ts
// pages/api/v2/embedded-media/__tests__/submit.test.ts
import { createMocks } from "node-mocks-http";
import handler from "../submit";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

jest.mock("@/utils/auth", () => ({
  getAllAuthUserProfileId: jest.fn(async () => null),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
const mockCreate = createBackendServiceRoleClient as jest.Mock;

type CountResult = { count: number };

function makeSupabase({
  podcastExists = true,
  countResults,
  insertResult = { data: { id: "media-1" }, error: null },
  captureInsert,
}: {
  podcastExists?: boolean;
  countResults: CountResult[];
  insertResult?: { data: any; error: any };
  captureInsert?: (row: any) => void;
}) {
  let countCallIdx = 0;
  return {
    from: jest.fn((table: string) => {
      if (table === "podcasts") {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve(
                podcastExists ? { data: { id: "p-1" }, error: null } : { data: null, error: null }
              ),
            }),
          }),
        };
      }
      // podcast_embedded_media
      const builder: any = {
        select: jest.fn(() => builder),
        eq: jest.fn(() => builder),
        insert: jest.fn((row: any) => {
          captureInsert?.(row);
          return {
            select: () => ({
              single: () => Promise.resolve(insertResult),
            }),
          };
        }),
        // Resolve count when await-ed (head:true / count:exact returns thenable)
        then: (resolve: any) => {
          const r = countResults[countCallIdx++] ?? { count: 0 };
          return Promise.resolve(r).then(resolve);
        },
      };
      return builder;
    }),
  };
}

describe("POST /api/v2/embedded-media/submit", () => {
  beforeEach(() => jest.clearAllMocks());

  it("inserts a podcast-only submission with show_on_podcast=true (defaults preserved)", async () => {
    let captured: any;
    mockCreate.mockReturnValue(
      makeSupabase({
        countResults: [{ count: 4 }],
        captureInsert: (r) => (captured = r),
      })
    );

    const { req, res } = createMocks({
      method: "POST",
      body: {
        podcast_id: "00000000-0000-4000-8000-000000000001",
        asset_url: "https://x.com/example/status/1",
      },
    });

    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(201);
    expect(captured.show_on_podcast).toBe(true);
    expect(captured.show_on_speaker).toBe(false);
    expect(captured.show_on_nomination).toBe(false);
    expect(captured.speaker_x_handle).toBeNull();
    expect(captured.order).toBe(4);
  });

  it("inserts a nomination submission with all three show_on flags + speaker_x_handle", async () => {
    let captured: any;
    mockCreate.mockReturnValue(
      makeSupabase({
        countResults: [{ count: 2 }], // nomination scope count
        captureInsert: (r) => (captured = r),
      })
    );

    const { req, res } = createMocks({
      method: "POST",
      body: {
        podcast_id: "00000000-0000-4000-8000-000000000001",
        asset_url: "https://x.com/example/status/1",
        speaker_x_handle: "@example",
        show_on_podcast: true,
        show_on_speaker: true,
        show_on_nomination: true,
      },
    });

    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(201);
    expect(captured.show_on_podcast).toBe(true);
    expect(captured.show_on_speaker).toBe(true);
    expect(captured.show_on_nomination).toBe(true);
    expect(captured.speaker_x_handle).toBe("@example");
    expect(captured.order).toBe(2);
  });

  it("rejects show_on_nomination=true without speaker_x_handle", async () => {
    mockCreate.mockReturnValue(
      makeSupabase({ countResults: [{ count: 0 }] })
    );

    const { req, res } = createMocks({
      method: "POST",
      body: {
        podcast_id: "00000000-0000-4000-8000-000000000001",
        asset_url: "https://x.com/example/status/1",
        show_on_nomination: true,
      },
    });

    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(400);
    const body = JSON.parse(res._getData());
    expect(body.error).toMatch(/speaker_x_handle/i);
  });

  it("returns 404 when podcast not found", async () => {
    mockCreate.mockReturnValue(
      makeSupabase({ podcastExists: false, countResults: [{ count: 0 }] })
    );

    const { req, res } = createMocks({
      method: "POST",
      body: {
        podcast_id: "00000000-0000-4000-8000-000000000001",
        asset_url: "https://x.com/example/status/1",
      },
    });

    await handler(req as any, res as any);
    expect(res._getStatusCode()).toBe(404);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- pages/api/v2/embedded-media/__tests__/submit.test.ts`
Expected: failures around the new fields/order/validation behaviors.

- [ ] **Step 3: Update the endpoint**

Replace the entire body of `pages/api/v2/embedded-media/submit.ts` with:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { SubmitPodcastEmbeddedMediaSchema } from "@/schemas/podcast";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/auth";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    const validationResult = SubmitPodcastEmbeddedMediaSchema.safeParse(req.body);

    if (!validationResult.success) {
      const errorMessage = validationResult.error.errors
        .map((err) => `${err.path.join(".")}: ${err.message}`)
        .join(", ");
      return res.status(400).json(errorResponse(`Validation error: ${errorMessage}`));
    }

    const {
      podcast_id,
      asset_url,
      description,
      asset_type,
      speaker_x_handle,
      show_on_podcast,
      show_on_speaker,
      show_on_nomination,
    } = validationResult.data;

    // A nomination-scoped submission needs a speaker handle to know which
    // nomination it attaches to.
    if (show_on_nomination && !speaker_x_handle) {
      return res.status(400).json(
        errorResponse("speaker_x_handle is required when show_on_nomination is true")
      );
    }

    const adminSupabase = createBackendServiceRoleClient();

    let creatorId: string | null = null;
    try {
      creatorId = await getAllAuthUserProfileId(req, adminSupabase);
    } catch {
      // Profile not found — proceed without creator_id
    }

    // Verify podcast exists
    const { data: podcast } = await adminSupabase
      .from("podcasts")
      .select("id")
      .eq("id", podcast_id)
      .single();

    if (!podcast) {
      return res.status(404).json(errorResponse("Podcast not found"));
    }

    const resolvedAssetType = asset_type || "media";

    // Order computation: append at the end of the most-specific scope so the
    // submission lands at the bottom of the page the user is on. Admins can
    // run "Auto-order" later if a global resequence is desired.
    let countQuery = adminSupabase
      .from("podcast_embedded_media")
      .select("*", { count: "exact", head: true })
      .eq("podcast_id", podcast_id)
      .eq("asset_type", resolvedAssetType);

    if (show_on_nomination && speaker_x_handle) {
      countQuery = countQuery
        .eq("show_on_nomination", true)
        .eq("speaker_x_handle", speaker_x_handle);
    } else if (show_on_speaker && speaker_x_handle) {
      countQuery = countQuery
        .eq("show_on_speaker", true)
        .eq("speaker_x_handle", speaker_x_handle);
    } else {
      countQuery = countQuery.eq("show_on_podcast", true);
    }

    const { count: itemCount } = await countQuery;
    const resolvedOrder = itemCount ?? 0;

    const now = new Date().toISOString();
    const { data: media, error: insertError } = await adminSupabase
      .from("podcast_embedded_media")
      .insert({
        podcast_id,
        asset_url,
        description: description || null,
        asset_type: resolvedAssetType,
        status: "approved",
        approved_at: now,
        creator_id: creatorId,
        speaker_x_handle: speaker_x_handle ?? null,
        show_on_podcast,
        show_on_speaker,
        show_on_nomination,
        order: resolvedOrder,
      })
      .select()
      .single();

    if (insertError) {
      console.error("Error inserting embedded media:", insertError);
      if (insertError.code === "23505") {
        return res.status(400).json(
          errorResponse("This media has already been submitted for this podcast")
        );
      }
      return res.status(500).json(errorResponse("Failed to save submission"));
    }

    return res.status(201).json(
      successResponse({
        message: "Media submitted successfully",
        id: media.id,
      })
    );
  } catch (error) {
    console.error("Error in embedded-media submit handler:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- pages/api/v2/embedded-media/__tests__/submit.test.ts`
Expected: all four tests pass.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/embedded-media/submit.ts pages/api/v2/embedded-media/__tests__/submit.test.ts
git commit -m "feat(api): scope-aware order + speaker_x_handle in /embedded-media/submit"
```

---

## Task 3: Pass new fields through `SubmitHighlightModal`

**Files:**
- Modify: `components/podcast/v3/SubmitHighlightModal.tsx`

- [ ] **Step 1: Update props interface**

Replace the `SubmitHighlightModalProps` interface (around line 11):

```tsx
interface SubmitHighlightModalProps {
  isOpen: boolean;
  onClose: () => void;
  podcastId: string;
  podcastName: string;
  onSuccess?: () => void;
  // Optional. Defaults preserve current Community Highlights behavior.
  speakerXHandle?: string | null;
  showOnPodcast?: boolean;
  showOnSpeaker?: boolean;
  showOnNomination?: boolean;
}
```

- [ ] **Step 2: Pull defaults in the function signature**

Replace the function signature destructure (around line 19):

```tsx
export function SubmitHighlightModal({
  isOpen,
  onClose,
  podcastId,
  podcastName,
  onSuccess,
  speakerXHandle = null,
  showOnPodcast = true,
  showOnSpeaker = false,
  showOnNomination = false,
}: SubmitHighlightModalProps) {
```

- [ ] **Step 3: Pass the fields through to the POST body**

Replace the `fetch("/api/v2/embedded-media/submit", { ... body: JSON.stringify({ ... }) })` body (around line 90-99):

```tsx
const res = await fetch("/api/v2/embedded-media/submit", {
  method: "POST",
  headers,
  body: JSON.stringify({
    podcast_id: podcastId,
    asset_url: submitUrl.trim(),
    description: submitMessage.trim() || undefined,
    asset_type: "media",
    speaker_x_handle: speakerXHandle ?? undefined,
    show_on_podcast: showOnPodcast,
    show_on_speaker: showOnSpeaker,
    show_on_nomination: showOnNomination,
  }),
});
```

Update the `useCallback` dependency array on the same `handleSubmit` (around line 118):

```tsx
}, [
  submitUrl,
  submitMessage,
  podcastId,
  accessToken,
  onSuccess,
  onClose,
  speakerXHandle,
  showOnPodcast,
  showOnSpeaker,
  showOnNomination,
]);
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add components/podcast/v3/SubmitHighlightModal.tsx
git commit -m "feat(submit-modal): pass speaker handle + show_on flags to API"
```

---

## Task 4: Extend `V3SectionHeader` with `titleNode`, `collapsible`, and `ReactNode` subtitle

**Files:**
- Modify: `components/podcast/v3/V3SectionHeader.tsx`

- [ ] **Step 1: Update the props interface**

Replace the `V3SectionHeaderProps` interface (around line 9):

```tsx
interface V3SectionHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  rightContent?: React.ReactNode;
  defaultOpen?: boolean;
  /**
   * Optional override for the default <h2> rendering. Receives `isStuck` so
   * the caller can swap font sizes (matches the built-in 4xl ↔ 2xl behavior).
   */
  titleNode?: (isStuck: boolean) => React.ReactNode;
  /**
   * When false, hides the chevron and disables click-to-toggle. Section
   * stays open at all times. Defaults to true (current V3 behavior).
   */
  collapsible?: boolean;
  children: React.ReactNode;
}
```

- [ ] **Step 2: Update the function signature destructure (around line 18)**

```tsx
export function V3SectionHeader({
  title,
  subtitle,
  badge,
  rightContent,
  defaultOpen = true,
  titleNode,
  collapsible = true,
  children,
}: V3SectionHeaderProps) {
```

- [ ] **Step 3: Render `titleNode` when provided, and gate chevron + click behavior on `collapsible`**

Replace the entire JSX `return` block (lines 54-119) with:

```tsx
  const handleToggle = () => {
    if (collapsible) setIsOpen(!isOpen);
  };

  const renderedTitle = titleNode
    ? titleNode(isStuck)
    : (
        <h2
          className={`font-author font-bold text-gray-900 dark:text-white group-hover:text-gray-700 dark:group-hover:text-gray-200 transition-all duration-200 leading-tight ${
            isStuck ? "text-xl sm:text-2xl" : "text-3xl sm:text-4xl"
          }`}
        >
          {title}
        </h2>
      );

  return (
    <div className="relative">
      {/* Sentinel — marks the natural top of the header for stuck detection */}
      <div ref={sentinelRef} className="absolute top-0 h-px w-full pointer-events-none" aria-hidden />

      {/* Sticky header block */}
      <div
        className={`sticky top-0 md:top-[47px] z-20 transition-all duration-200 ease-in-out ${
          isStuck
            ? "bg-white/95 dark:bg-[#090909]/95 backdrop-blur-sm shadow-sm py-2 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 after:absolute after:bottom-0 after:left-1/2 after:-translate-x-1/2 after:w-screen after:h-px after:bg-gray-100 dark:after:bg-white/5"
            : "mb-5 sm:mb-8"
        }`}
      >
        {/* Title row */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={handleToggle}
            disabled={!collapsible}
            className={`flex items-start gap-2.5 sm:gap-3 group text-left min-w-0 ${
              collapsible ? "" : "cursor-default"
            }`}
          >
            {collapsible && !isStuck && (
              <ChevronRight
                className={`w-5 h-5 mt-1.5 sm:mt-2 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 flex-shrink-0 transition-transform duration-200 ${
                  isOpen ? "rotate-90" : ""
                }`}
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {renderedTitle}
                {badge}
              </div>
              {isOpen && subtitle && !isStuck && (
                <div className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
                  {subtitle}
                </div>
              )}
            </div>
          </button>

          {/* CTA buttons — always right-aligned when open */}
          {isOpen && rightContent && (
            <div
              className={`flex-shrink-0 transition-all duration-200 origin-right ${
                isStuck ? "scale-[0.88]" : "hidden sm:block"
              }`}
            >
              {rightContent}
            </div>
          )}
        </div>

        {/* CTA button — below title on mobile, only when not stuck */}
        {isOpen && rightContent && !isStuck && (
          <div className={`mt-4 sm:hidden ${collapsible ? "pl-[30px]" : ""}`}>
            {rightContent}
          </div>
        )}
      </div>

      {isOpen && children}
    </div>
  );
}
```

Notes on the changes:
- `subtitle` switched from `<p>` to `<div>` so it can wrap arbitrary `ReactNode` (catalysts uses a keyed `<p>` for animation).
- `disabled={!collapsible}` removes the keyboard click-to-toggle when not collapsible; the chevron is also hidden.
- Mobile CTA wrapper drops the `pl-[30px]` indent when there is no chevron (collapsible=false), keeping the CTA flush-left under the title.

- [ ] **Step 4: Type-check + verify existing V3 callers still compile**

Run: `npx tsc --noEmit`
Expected: no errors. (`subtitle?: string` callers still work because `string` is a `ReactNode`.)

- [ ] **Step 5: Commit**

```bash
git add components/podcast/v3/V3SectionHeader.tsx
git commit -m "feat(v3-section-header): add titleNode + collapsible props; subtitle: ReactNode"
```

---

## Task 5: Refactor `NominationContextSection` to use V3SectionHeader

**Files:**
- Modify: `components/nomination/NominationContextSection.tsx:150-176`

- [ ] **Step 1: Add the import**

Add to the import block at the top of the file:

```tsx
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
```

- [ ] **Step 2: Wrap the section in V3SectionHeader**

Replace the JSX that starts at line 150 (`return ( <section className="space-y-4 pt-8 sm:pt-14 ...`) and ends at line 176 (the `</div>` after the AdminSectionControls block). Replace the whole header block, **keeping** the body (Hook, Why-This-Matters, Sources, SectionSeedDialog) intact.

The new return:

```tsx
  return (
    <section className="pt-8 sm:pt-14 border-t border-gray-200 dark:border-white/10">
      {hideTitle ? (
        renderBody()
      ) : (
        <V3SectionHeader
          title="The Case for This Conversation"
          collapsible={false}
          titleNode={(isStuck) => (
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="The Case for This Conversation"
              customTitle={customTitle}
              onSave={onSaveHeading}
              className={isStuck ? "text-xl sm:text-2xl" : undefined}
            />
          )}
          rightContent={
            isAdmin ? (
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditManually={onEdit}
                onSeedWithAI={
                  canUseSeedDialog ? () => setSeedOpen(true) : onSeedWithAI
                }
                onPasteFromClaude={onPasteFromClaude}
              />
            ) : undefined
          }
        >
          {renderBody()}
        </V3SectionHeader>
      )}
    </section>
  );

  function renderBody() {
    return (
      <div className="space-y-4">
        {/* Empty State for Admin */}
        {!hasContent && isAdmin && (
          <div className="bg-gray-50 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm rounded-xl p-6 text-center">
            <Text variant="bodyM" className="text-gray-500 dark:text-gray-400 mb-3">
              Add context to help supporters understand why this conversation matters.
            </Text>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={onEdit}
                disabled={isEditing || isSeedingWithAI}
              >
                {isEditing ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <Pencil1Icon className="w-4 h-4 mr-1" />
                )}
                {isEditing ? "Generating..." : "Add Context"}
              </Button>
              {onSeedWithAI && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onSeedWithAI}
                  disabled={isSeedingWithAI || isEditing}
                >
                  {isSeedingWithAI ? (
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4 mr-1" />
                  )}
                  {isSeedingWithAI ? "Seeding..." : "Seed with AI"}
                </Button>
              )}
              {onPasteFromClaude && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onPasteFromClaude}
                  disabled={isSeedingWithAI || isEditing}
                >
                  Paste from Claude
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Hook - Headline pitch */}
        {hook && (
          <div className="bg-purple-50 dark:bg-purple-950/30 border-l-4 border-purple-500 rounded-r-lg p-4">
            <div
              className="prose prose-sm dark:prose-invert max-w-none text-gray-900 dark:text-white leading-relaxed font-semibold [&>p]:mb-0"
              dangerouslySetInnerHTML={{ __html: marked.parse(hook, { async: false, breaks: true }) as string }}
            />
          </div>
        )}

        {/* Why This Matters body */}
        {parsedContent && (
          <div className="space-y-2">
            <div
              className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 leading-relaxed [&>p]:mb-3 [&>ul]:mb-3 [&>ol]:mb-3"
              dangerouslySetInnerHTML={{ __html: marked.parse(displayedContent || "", { async: false, breaks: true }) as string }}
            />
            {needsTruncation && (
              <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="text-sm text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
              >
                {isExpanded ? (
                  <>
                    Show less
                    <ChevronUpIcon className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    Read more
                    <ChevronDownIcon className="w-4 h-4" />
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Sources as Pills */}
        {allSources.length > 0 && (
          <div className="space-y-2 pt-2">
            <Text variant="caption" as="h4" className="text-gray-700 dark:text-gray-300 uppercase tracking-wide">
              Sources
            </Text>
            <div className="flex flex-wrap gap-2">
              {allSources.map((source, index) => (
                <a
                  key={index}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm bg-gray-100 dark:bg-dld-white/10 text-gray-700 dark:text-gray-300 hover:bg-purple-100 dark:hover:bg-purple-900/50 hover:text-purple-700 dark:hover:text-purple-300 transition-colors border border-gray-200 dark:border-dld-white/10 hover:border-purple-300 dark:hover:border-purple-700"
                >
                  <span className="truncate max-w-[200px]">
                    {source.source || new URL(source.url).hostname.replace('www.', '')}
                  </span>
                  <ExternalLinkIcon className="w-3 h-3 flex-shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}
        {podcastId && xHandle && podcastName && (
          <SectionSeedDialog
            open={seedOpen}
            onOpenChange={setSeedOpen}
            title="Why This Matters"
            podcastId={podcastId}
            podcastName={podcastName}
            seedEndpoint="/api/v2/admin/seed-nomination/why-this-matters"
            seedParams={{ x_handle: xHandle }}
            promptKey="why_this_matters"
            renderReview={(data, _onChange) => (
              <div className="prose dark:prose-invert text-sm whitespace-pre-wrap">
                {data?.why_this_matters || "(no content)"}
              </div>
            )}
            onSave={async () => { /* server already persisted by the endpoint */ }}
          />
        )}
      </div>
    );
  }
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add components/nomination/NominationContextSection.tsx
git commit -m "refactor(nomination): wrap context section header in V3SectionHeader"
```

---

## Task 6: Refactor `NominationCatalystsSection` to use V3SectionHeader

**Files:**
- Modify: `components/nomination/NominationCatalystsSection.tsx:388-448`

- [ ] **Step 1: Add the import**

Add to the import block at the top:

```tsx
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
```

- [ ] **Step 2: Replace the header block**

Locate the `return (` block starting around line 388 — replace from the opening `<section>` through the closing of the `<p>` rotating subtext block (around line 448) with the new structure.

Specifically, replace:

```tsx
  return (
    <section className={`space-y-6 pt-8 sm:pt-14 border-t border-gray-200 dark:border-white/10 ${className}`}>
      {/* Header + subtext grouped … */}
      <div>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <EditableSectionHeading … />
          <TooltipProvider> … </TooltipProvider>
        </div>
        {isAdmin && ( … )}
      </div>

      {/* Subtext — rotates every 6s through a pool of phrasings */}
      <p key={subtextIndex} … >
        {SUBTEXT_ROTATION[subtextIndex]}
      </p>
      </div>
```

with:

```tsx
  return (
    <section className={`pt-8 sm:pt-14 border-t border-gray-200 dark:border-white/10 ${className}`}>
      <V3SectionHeader
        title="Key Catalysts"
        collapsible={false}
        subtitle={
          <p
            key={subtextIndex}
            className="text-base transition-opacity duration-500 animate-in fade-in"
          >
            {SUBTEXT_ROTATION[subtextIndex]}
          </p>
        }
        titleNode={(isStuck) => (
          <div className="flex items-center gap-2">
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="Key Catalysts"
              customTitle={customTitle}
              onSave={onSaveHeading}
              className={isStuck ? "text-xl sm:text-2xl" : undefined}
            />
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent
                  side="right"
                  className="max-w-xs bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 shadow-lg p-3"
                >
                  {tooltipContent}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        )}
        rightContent={
          isAdmin ? (
            <div className="flex items-center gap-1">
              <Button
                onClick={handleAddCatalyst}
                size="sm"
                className="gap-2 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 text-white border-0"
              >
                <Plus className="w-4 h-4" />
                Add Catalyst
              </Button>
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditManually={canUseSeedDialog ? handleAddCatalyst : undefined}
                onSeedWithAI={canUseSeedDialog ? () => setSeedOpen(true) : undefined}
              />
            </div>
          ) : undefined
        }
      >
        <div className="space-y-6">
```

Then **add a closing wrapper** at the bottom: find the section's closing `</section>` (after all loading/empty/list/manager content) and insert a closing `</V3SectionHeader>` and a wrapping `</div>` immediately before it. Specifically, the existing tail looks like:

```tsx
          {/* manager modal etc */}
          {…}
        </section>
      );
```

becomes:

```tsx
          {/* manager modal etc */}
          {…}
        </div>
      </V3SectionHeader>
    </section>
  );
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add components/nomination/NominationCatalystsSection.tsx
git commit -m "refactor(nomination): wrap catalysts section header in V3SectionHeader"
```

---

## Task 7: Refactor `NominationUpdatesSection` to use V3SectionHeader

**Files:**
- Modify: `components/nomination/NominationUpdatesSection.tsx:170-203`

- [ ] **Step 1: Add the import**

```tsx
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
```

- [ ] **Step 2: Replace the header block**

Replace the JSX from the section opener through the closing `</div>` of the header `flex items-center justify-between` block (lines ~170-203):

```tsx
  return (
    <section className="pt-8 sm:pt-14 border-t border-gray-200 dark:border-white/10">
      <V3SectionHeader
        title="Updates"
        collapsible={false}
        titleNode={(isStuck) => (
          <EditableSectionHeading
            ref={headingRef}
            defaultTitle="Updates"
            customTitle={customTitle}
            onSave={onSaveHeading}
            className={isStuck ? "text-xl sm:text-2xl" : undefined}
          />
        )}
        rightContent={
          isAdmin ? (
            <div className="flex items-center gap-1">
              {onAddUpdate && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onAddUpdate}
                  className="text-gray-500 hover:text-gray-900 dark:hover:text-white"
                >
                  <PlusIcon className="w-4 h-4 mr-1" />
                  Post Update
                </Button>
              )}
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onSeedWithAI={canUseSeedDialog ? () => setSeedOpen(true) : undefined}
              />
            </div>
          ) : undefined
        }
      >
        <div className="space-y-4">
```

- [ ] **Step 3: Add the closing wrappers**

Find the section's closing `</section>` and replace with:

```tsx
        </div>
      </V3SectionHeader>
    </section>
  );
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add components/nomination/NominationUpdatesSection.tsx
git commit -m "refactor(nomination): wrap updates section header in V3SectionHeader"
```

---

## Task 8: Refactor `NominationSupportersSection` to use V3SectionHeader

**Files:**
- Modify: `components/podcast/v2/NominationSupportersSection.tsx:320-346`

- [ ] **Step 1: Add the import**

```tsx
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
```

- [ ] **Step 2: Replace the header block**

Replace the section opener + header (lines ~320-346):

```tsx
  return (
    <section className="pt-8 sm:pt-14 border-t border-gray-200 dark:border-white/10 scroll-mt-24">
      {hideTitle ? (
        renderBody()
      ) : (
        <V3SectionHeader
          title="Supporters"
          collapsible={false}
          subtitle={`${totalCount.toLocaleString()} people catalyzing dialogue`}
          titleNode={(isStuck) => (
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="Supporters"
              customTitle={customTitle}
              onSave={onSaveHeading}
              className={isStuck ? "text-xl sm:text-2xl" : undefined}
            />
          )}
          rightContent={
            isAdmin ? (
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                className="flex-shrink-0"
              />
            ) : undefined
          }
        >
          {renderBody()}
        </V3SectionHeader>
      )}
    </section>
  );

  function renderBody() {
    return (
      <>
        {/* Tabs */}
```

…and append the existing tabs/content/pagination JSX inside `renderBody()`. Find the existing `</section>` at the bottom of the component and replace it with `</>`. The component's outer `<section>` and `<V3SectionHeader>` are now the wrappers.

(If extracting `renderBody()` is awkward — e.g., the body uses local hooks — instead inline the body as `<V3SectionHeader>`'s `children` directly and skip the helper. Either is acceptable; the `hideTitle` branch must still render the body without the header.)

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add components/podcast/v2/NominationSupportersSection.tsx
git commit -m "refactor(nomination): wrap supporters section header in V3SectionHeader"
```

---

## Task 9: Refactor `RelatedNominations` to use V3SectionHeader (per sub-section)

**Files:**
- Modify: `components/nomination/RelatedNominations.tsx:194-260` (inside `RelatedNominationsSection`)

- [ ] **Step 1: Add the import**

```tsx
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
```

- [ ] **Step 2: Refactor `RelatedNominationsSection` to use V3SectionHeader**

Replace the existing `return ( <div className="space-y-4">…)` of the inner component with:

```tsx
  // Carousel navigation lives in rightContent so it sits next to the title.
  const showNavigation = nominations.length > 3;

  return (
    <V3SectionHeader
      title={title}
      collapsible={false}
      titleNode={() => (
        titleStart ? (
          <h2 className="font-author text-2xl sm:text-4xl font-bold text-gray-900 dark:text-white tracking-tight">
            {titleStart}
            <span
              className={
                isMoreVoicesSection
                  ? "bg-gradient-to-r from-purple-500 via-purple-600 to-purple-700 bg-clip-text text-transparent"
                  : "bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent"
              }
            >
              {highlightedName}
            </span>
            {titleEnd}
          </h2>
        ) : (
          <h2 className="font-author text-2xl sm:text-4xl font-bold text-gray-900 dark:text-white tracking-tight">
            {title}
          </h2>
        )
      )}
      rightContent={
        showNavigation ? (
          <CarouselNavSlot />
        ) : undefined
      }
    >
      <div className="relative">
        <Carousel
          opts={{ loop: true, align: "start" }}
          slidesToShow={1}
          slidesToScroll={1}
          responsive={{
            md: { slidesToShow: 2, slidesToScroll: 1 },
            lg: { slidesToShow: 3, slidesToScroll: 1 },
          }}
          className="w-full"
        >
          <CarouselContent className="-ml-4">
            {nominations.map((nomination) => (
              <CarouselItem key={nomination.id} className="pl-4">
                <NominationCard
                  nomination={nomination}
                  onVoteClick={onVoteClick}
                  isVoting={isVoting}
                  votingNominationId={votingNominationId}
                />
              </CarouselItem>
            ))}
          </CarouselContent>

          {showNavigation && (
            <div className="flex items-center gap-2 mt-4 justify-end" id="carousel-nav-portal">
              <CarouselPrevious
                className="static translate-x-0 translate-y-0 h-9 w-9 rounded-lg border border-gray-300 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
              />
              <CarouselNext
                className="static translate-x-0 translate-y-0 h-9 w-9 rounded-lg border border-gray-300 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
              />
            </div>
          )}
        </Carousel>
      </div>
    </V3SectionHeader>
  );

  // Tiny placeholder so V3SectionHeader has a non-undefined rightContent slot;
  // the actual nav buttons render inside the carousel (they need its context).
  function CarouselNavSlot() { return null; }
```

> **Why no nav in `rightContent`:** `CarouselPrevious`/`CarouselNext` need to be inside `<Carousel>` to read its embla context. The cleanest move is keeping the nav buttons inside the Carousel (right-aligned below it as `mt-4 justify-end`) and leaving `rightContent` empty. If you prefer the nav to sit in the header right slot, refactor with a custom embla hook — out of scope for this task.

If keeping the original `-top-12` floating nav is preferred over the inline footer nav, **revert this step** and leave the inner JSX of `RelatedNominationsSection` mostly untouched, just wrapping it: `<V3SectionHeader title={title} collapsible={false} titleNode={…}>{originalJSX}</V3SectionHeader>`. This is acceptable; the visual goal is consistent header behavior on scroll, not nav repositioning.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add components/nomination/RelatedNominations.tsx
git commit -m "refactor(nomination): wrap related nominations sub-section headers in V3SectionHeader"
```

---

## Task 10: Refactor `ShapeDiscussionSection` — header in V3SectionHeader, add right-side CTA, remove bottom CTA

**Files:**
- Modify: `components/nomination/ShapeDiscussionSection.tsx:573-787`

- [ ] **Step 1: Add the import**

```tsx
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
```

- [ ] **Step 2: Replace the header block**

Replace the existing header `<div className="mb-6 flex items-start justify-between gap-4">…</div>` block (lines ~580-602) with the V3SectionHeader wrap. The existing `<section id="shape" ref={ref} …>` opener stays.

Insert immediately after the section opener:

```tsx
      <V3SectionHeader
        title={title || "Shape What Gets Discussed"}
        collapsible={false}
        subtitle={subtitle || "Suggest topics and questions you want covered"}
        titleNode={(isStuck) => (
          <EditableSectionHeading
            ref={headingRef}
            defaultTitle={title || "Shape What Gets Discussed"}
            customTitle={customTitle}
            onSave={onSaveHeading}
            className={isStuck ? "text-xl sm:text-2xl" : undefined}
          />
        )}
        rightContent={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddTopicOrQuestion}
              className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95 inline-flex items-center gap-1.5"
            >
              <Lightbulb className="w-4 h-4" />
              Suggest a topic or question
            </button>
            {(canUseSeedDialog || onSaveHeading) && (
              <AdminSectionControls
                isAdmin={true}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onSeedWithAI={canUseSeedDialog ? () => setSeedOpen(true) : undefined}
              />
            )}
          </div>
        }
      >
```

Delete the old header `<div className="mb-6 flex items-start justify-between gap-4">…</div>` block entirely.

- [ ] **Step 3: Add the closing `</V3SectionHeader>` before `</section>`**

After the existing tabs/content blocks but before the section's closing `</section>`, find this block to delete (lines 778-787):

```tsx
        {/* Suggest button at the bottom */}
        <div className="mt-6">
          <GoldButton
            variant="secondary"
            onClick={handleAddTopicOrQuestion}
          >
            <Lightbulb className="w-4 h-4 mr-1.5" />
            Suggest topic or question
          </GoldButton>
        </div>
```

**Delete that block.** Then close the V3SectionHeader. The end of the section should look like:

```tsx
        {/* AtomicTopics Modal */}
        {podcastId && podcastSlug && (
          <AtomicTopics … />
        )}

        {/* Admin Seed Dialog */}
        {canUseSeedDialog && podcastId && speakerXHandle && podcastName && (
          <SectionSeedDialog … />
        )}

        {/* Share Modal */}
        <ShareTopicModal … />
      </V3SectionHeader>
    </section>
  );
```

- [ ] **Step 4: Drop unused imports**

If `Button as GoldButton` is no longer referenced anywhere else in the file, remove its import line at the top:

```tsx
import { Button as GoldButton } from "@/components/ui/atoms/button/Button";
```

(`Lightbulb` from `lucide-react` is still used in the new header CTA — keep it.)

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add components/nomination/ShapeDiscussionSection.tsx
git commit -m "refactor(nomination): move 'Suggest a topic or question' CTA into shape header"
```

---

## Task 11: Refactor `NominationEmbeddedMediaSection` — header in V3SectionHeader, add Submit Media CTA + auth gate

**Files:**
- Modify: `components/nomination/NominationEmbeddedMediaSection.tsx`

- [ ] **Step 1: Add the imports**

Add to the import block at the top:

```tsx
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { SubmitHighlightModal } from "@/components/podcast/v3/SubmitHighlightModal";
import { useAuthState } from "@/hooks/useAuthState";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
```

(Verify `AuthenticationDialog` import path — if it lives elsewhere, use the path used by `CommunityHighlightsV2.tsx`.)

- [ ] **Step 2: Add new state + handlers**

Inside the function body, after the existing `useState`/`useRef` declarations (around line 118):

```tsx
  const { userSignedIn } = useAuthState();
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);

  const handleSubmitClick = () => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }
    setShowSubmitModal(true);
  };

  const handleAuthComplete = (result?: any) => {
    setShowAuthDialog(false);
    if (result) setShowSubmitModal(true);
  };
```

- [ ] **Step 3: Replace the admin empty-state header with V3SectionHeader**

Locate the admin empty-state branch (around line 253-302, the `if (sortedMedia.length === 0 && sortedLinks.length === 0 && isAdmin)` block).

Replace its `return ( <section …>…)` with:

```tsx
    return (
      <section
        ref={ref}
        id="why"
        className={`pt-8 sm:pt-14 border-t border-gray-200 dark:border-white/10 scroll-mt-[160px] ${className}`}
      >
        <V3SectionHeader
          title="What People Are Saying"
          collapsible={false}
          subtitle="Voices already speaking out in support of this conversation."
          titleNode={(isStuck) =>
            !hideTitle ? (
              <EditableSectionHeading
                ref={headingRef}
                defaultTitle="What People Are Saying"
                customTitle={customTitle}
                onSave={onSaveHeading}
                className={isStuck ? "text-xl sm:text-2xl" : undefined}
              />
            ) : null
          }
          rightContent={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSubmitClick}
                className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
              >
                Submit Media
              </button>
              {isAdmin && (
                <>
                  <Button onClick={() => setShowManager(true)}>
                    <Plus className="w-4 h-4 mr-2" />
                    Add Media
                  </Button>
                  <AdminSectionControls
                    isAdmin={isAdmin}
                    onEditHeading={
                      onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                    }
                    onResetHeading={onResetHeading}
                  />
                </>
              )}
            </div>
          }
        >
          <div className="p-6 border-2 border-dashed border-gray-300 dark:border-dld-white/10 rounded-xl bg-gray-50 dark:bg-dld-white/[0.03]">
            <p className="font-dm-sans text-gray-500 dark:text-gray-400">
              No media added yet. Add tweets, videos, or other embeds to showcase
              public voices.
            </p>
          </div>
        </V3SectionHeader>

        {/* Admin media manager modal */}
        <PodcastEmbeddedMediaManager
          open={showManager}
          onOpenChange={handleManagerOpenChange}
          initialMode="add"
          podcast={v3Podcast}
          speaker={v3Speaker}
          assetType="media"
        />
      </section>
    );
```

- [ ] **Step 4: Replace the populated-state header**

Locate the populated branch's `return ( <section …>…)` (around line 306). Replace its header `<div className="flex items-start justify-between">…</div>` block (lines 313-341) with the V3SectionHeader wrap.

Replace the section opener + header through the start of the tab strip with:

```tsx
  return (
    <section
      ref={ref}
      id="why"
      className={`pt-8 sm:pt-14 border-t border-gray-200 dark:border-white/10 scroll-mt-[160px] ${className}`}
    >
      <V3SectionHeader
        title="What People Are Saying"
        collapsible={false}
        subtitle={!hideTitle ? "Voices already speaking out in support of this conversation." : undefined}
        titleNode={(isStuck) =>
          !hideTitle ? (
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="What People Are Saying"
              customTitle={customTitle}
              onSave={onSaveHeading}
              className={isStuck ? "text-xl sm:text-2xl" : undefined}
            />
          ) : null
        }
        rightContent={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSubmitClick}
              className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
            >
              Submit Media
            </button>
            {isAdmin && (
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditManually={() => setShowManager(true)}
                editLabel="Manage Media"
                className="flex-shrink-0"
              />
            )}
          </div>
        }
      >
        <div className="space-y-8">
```

- [ ] **Step 5: Close the wrapper before `</section>`**

Before the existing closing `</section>` of the populated branch, add `</div></V3SectionHeader>` to close `space-y-8` and the header. Final tail:

```tsx
        </div>
      </V3SectionHeader>

      {/* Admin media manager modal */}
      {isAdmin && (
        <PodcastEmbeddedMediaManager
          open={showManager}
          onOpenChange={handleManagerOpenChange}
          initialMode="manage"
          podcast={v3Podcast}
          speaker={v3Speaker}
          assetType="media"
        />
      )}

      {/* Public submit modal */}
      {podcast && (
        <SubmitHighlightModal
          isOpen={showSubmitModal}
          onClose={() => setShowSubmitModal(false)}
          podcastId={podcast.id}
          podcastName={podcast.name}
          speakerXHandle={xHandle ?? null}
          showOnPodcast={true}
          showOnSpeaker={true}
          showOnNomination={true}
          onSuccess={() => onMediaUpdate?.()}
        />
      )}

      {/* Auth dialog */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={handleAuthComplete}
        allowEditEmail={true}
        title="Sign in to submit media"
        description={`Join the community to submit clips and posts.`}
      />
    </section>
  );
```

> **Note:** Mount `SubmitHighlightModal` and `AuthenticationDialog` at the bottom of **both** branches (admin empty-state and populated). Repeat the same JSX before `</section>` in the empty-state branch's tail.

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add components/nomination/NominationEmbeddedMediaSection.tsx
git commit -m "feat(nomination): add 'Submit Media' CTA + auth gate in voices section header"
```

---

## Task 12: End-to-end smoke test + final type-check

**Files:** none (manual)

- [ ] **Step 1: Type-check the whole project**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 2: Run all changed tests**

Run: `npm test -- schemas/__tests__/podcast-submit-embedded-media.test.ts pages/api/v2/embedded-media/__tests__/submit.test.ts`
Expected: all pass.

- [ ] **Step 3: Start dev server and visit a nomination page**

Run: `npm run dev`
Then open: `http://localhost:3000/podcasts/<known-slug>/guests/<known-handle>`

Verify:
- Each section's header sits at its natural position when not scrolled.
- Scrolling past a section pins the header at the top (just below the section nav), title shrinks (4xl → 2xl), subtitle hides, no chevron appears.
- "Suggest a topic or question" CTA appears on the right of the Shape header. Clicking it opens the same flow the bottom button used to open. The bottom button is gone.
- "Submit Media" CTA appears on the right of the What-People-Are-Saying header.
  - Signed-out: clicking opens the auth dialog.
  - Signed-in: clicking opens the submit modal.
  - Submitting a tweet URL succeeds (toast appears) and the media list revalidates.
- After a successful submission, navigate to the podcast page and confirm the new tweet appears in Community Highlights.
- Navigate to the speaker's profile page (if it lists embedded media) and confirm it appears there too.

- [ ] **Step 4: Mobile width spot-check**

In dev tools, set viewport to ≤ 640px wide. Verify:
- CTAs render below the title (mobile pattern from V3SectionHeader).
- Sticky title behavior still works.

- [ ] **Step 5: Verify Community Highlights regression**

Open a podcast page (no nomination): `http://localhost:3000/podcasts/<known-slug>`
Click Community Highlights' "Submit Media" → submit a URL → confirm the existing flow still works (`show_on_podcast=true`, others false). Verify in DB or network panel that the request body has `show_on_speaker=false`, `show_on_nomination=false`.

- [ ] **Step 6: Final commit (if any docs/manual notes were updated)**

If no further changes, this task ends here.

---

## Self-review checklist (already verified)

- **Spec coverage:** All 5 numbered scope items in the spec map to tasks: V3SectionHeader extension → Task 4; section refactors → Tasks 5-11; public CTAs → Tasks 10-11; bottom CTA removal → Task 10; submit-media wiring (schema/API/modal/call site) → Tasks 1-3, 11.
- **Placeholder scan:** No "TBD"/"TODO"/"implement later" anywhere; all code blocks are concrete.
- **Type consistency:** `titleNode: (isStuck: boolean) => React.ReactNode`, `collapsible: boolean`, `subtitle: React.ReactNode` are consistent across Task 4 (definition) and Tasks 5-11 (usage). API field names (`speaker_x_handle`, `show_on_podcast`, `show_on_speaker`, `show_on_nomination`) match across schema (Task 1), endpoint (Task 2), and modal (Task 3). `SubmitHighlightModal` prop names (`speakerXHandle`, `showOnPodcast`, etc.) are camelCase on the React side, snake_case in the POST body — consistent across Tasks 3 and 11.
