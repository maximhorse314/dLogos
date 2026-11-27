# Editable Nomination Section Headings — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let admins rename the `<h2>` heading of five nomination-page sections (context, voices, catalysts, updates, shape) per-nomination through the existing pencil dropdown, plus flip the global default for the context section from "Why This Matters" to "The Case for This Conversation".

**Architecture:** Extend the existing `page_config.sections[]` JSON shape with an optional `title?: string` per entry (no DB migration). The 5 section components each render `customTitle || DEFAULT_TITLE`, own local `isEditingHeading` state, and swap the `<h2>` for an inline `<input>` mirroring `HeroSection.tsx`'s rename pattern. A shared page-level helper `saveSectionTitle()` writes to `podcast_nomination_metadata.page_config` through the existing PUT endpoint. The shared `AdminSectionControls` dropdown gets two new items ("Edit Heading", "Reset Heading"). The `voices` section's bare pencil is replaced by `AdminSectionControls` for consistency.

**Tech Stack:** Next.js (Pages Router), TypeScript, React, TanStack Query, Tailwind, Zod, Jest + RTL. Spec at `docs/superpowers/specs/2026-04-27-editable-nomination-section-headings-design.md`.

---

## File Structure

**Modified:**
- `components/nomination/EditNominationLayoutModal.tsx` — add `title?: string` to `NominationPageSection` type.
- `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts` — extend `PageConfigSchema` (zod) with `title`.
- `components/admin/AdminSectionControls.tsx` — add `onEditHeading` / `onResetHeading` props + dropdown items.
- `components/nomination/NominationContextSection.tsx` — global default rename + new heading-edit props.
- `components/nomination/NominationCatalystsSection.tsx` — new heading-edit props.
- `components/nomination/NominationUpdatesSection.tsx` — new heading-edit props.
- `components/nomination/ShapeDiscussionSection.tsx` — new heading-edit props (already takes a `title` prop; rename usage).
- `components/nomination/NominationEmbeddedMediaSection.tsx` — replace bare pencil with `AdminSectionControls`, add heading-edit props.
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — add `saveSectionTitle()` helper, wire props to all 5 sections.

**Created:**
- `components/nomination/sectionTitleHelpers.ts` — pure helper `applySectionTitle(config, sectionId, nextTitle)` for testability.
- `components/nomination/__tests__/sectionTitleHelpers.test.ts` — unit tests for the helper.
- `components/nomination/EditableSectionHeading.tsx` — small shared component handling the inline `<h2>` ↔ `<input>` swap; reused by all 5 sections to avoid copy-paste.
- `components/nomination/__tests__/EditableSectionHeading.test.tsx` — RTL tests for the inline editor.

**Untouched (explicitly):**
- DB column `podcast_nomination_metadata.why_this_matters`, related RPCs, `/api/v2/admin/why-this-matters/*` endpoints, the `WHY THIS MATTERS` link in `components/petition/NavigationBar.tsx`, seeding-tracker labels, edge-function logging strings.

---

## Task 1: Extend the page_config types and zod schema

**Files:**
- Modify: `components/nomination/EditNominationLayoutModal.tsx:35-43`
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts:42-77`

- [ ] **Step 1: Add the optional `title` field to `NominationPageSection`**

In `components/nomination/EditNominationLayoutModal.tsx`, replace the `NominationPageSection` interface:

```ts
export interface NominationPageSection {
  id: NominationSectionId;
  visible: boolean;
  order: number;
  /** Admin-set heading override. Empty/undefined = use the section's default. */
  title?: string;
}
```

- [ ] **Step 2: Allow `title` through the PUT endpoint's zod validation**

In `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts`, replace the inner section object inside `PageConfigSchema` (lines 46-50):

```ts
const PageConfigSchema = z
  .object({
    sections: z
      .array(
        z.object({
          id: NominationSectionIdSchema,
          visible: z.boolean(),
          order: z.number().int().min(0).max(100),
          title: z.string().trim().max(80).optional(),
        })
      )
      .max(20)
      .optional(),
  })
  .nullable();
```

Also extend the file-local `NominationPageSection` interface (lines 69-73) with `title?: string;` so the response type stays in sync:

```ts
interface NominationPageSection {
  id: string;
  visible: boolean;
  order: number;
  title?: string;
}
```

- [ ] **Step 3: Type-check passes**

Run: `npx tsc --noEmit`
Expected: 0 errors. (No call sites set `title` yet, so the optional field is invisible to existing code.)

- [ ] **Step 4: Commit**

```bash
git add components/nomination/EditNominationLayoutModal.tsx pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts
git commit -m "feat(nomination): allow optional title override on page_config sections"
```

---

## Task 2: Add a pure helper for updating a section's title

**Files:**
- Create: `components/nomination/sectionTitleHelpers.ts`
- Create: `components/nomination/__tests__/sectionTitleHelpers.test.ts`

- [ ] **Step 1: Write the failing tests first**

Create `components/nomination/__tests__/sectionTitleHelpers.test.ts`:

```ts
import { applySectionTitle, normalizeSectionTitle } from "../sectionTitleHelpers";
import {
  DEFAULT_NOMINATION_SECTIONS,
  type NominationPageConfig,
} from "../EditNominationLayoutModal";

describe("normalizeSectionTitle", () => {
  it("returns null for empty/whitespace input", () => {
    expect(normalizeSectionTitle("")).toBeNull();
    expect(normalizeSectionTitle("   ")).toBeNull();
    expect(normalizeSectionTitle("\n\t")).toBeNull();
  });

  it("trims and returns non-empty input", () => {
    expect(normalizeSectionTitle("  Hello  ")).toBe("Hello");
    expect(normalizeSectionTitle("Title")).toBe("Title");
  });

  it("returns null for null input", () => {
    expect(normalizeSectionTitle(null)).toBeNull();
  });
});

describe("applySectionTitle", () => {
  it("seeds from DEFAULT_NOMINATION_SECTIONS when config is null", () => {
    const next = applySectionTitle(null, "context", "Custom Heading");
    const ctx = next.sections!.find((s) => s.id === "context")!;
    expect(ctx.title).toBe("Custom Heading");
    // Other sections from DEFAULT_NOMINATION_SECTIONS should still be present
    expect(next.sections!.length).toBe(DEFAULT_NOMINATION_SECTIONS.length);
  });

  it("seeds from DEFAULT_NOMINATION_SECTIONS when config has no sections", () => {
    const next = applySectionTitle({}, "voices", "Voices Custom");
    expect(next.sections!.find((s) => s.id === "voices")!.title).toBe("Voices Custom");
  });

  it("sets title on an existing section without disturbing order/visible", () => {
    const config: NominationPageConfig = {
      sections: [
        { id: "context", visible: false, order: 5 },
        { id: "voices", visible: true, order: 6 },
      ],
    };
    const next = applySectionTitle(config, "context", "New Heading");
    const ctx = next.sections!.find((s) => s.id === "context")!;
    expect(ctx.title).toBe("New Heading");
    expect(ctx.visible).toBe(false);
    expect(ctx.order).toBe(5);
    // Untouched section stays intact
    expect(next.sections!.find((s) => s.id === "voices")).toEqual({
      id: "voices",
      visible: true,
      order: 6,
    });
  });

  it("clears the title when nextTitle is null", () => {
    const config: NominationPageConfig = {
      sections: [{ id: "context", visible: true, order: 3, title: "Old" }],
    };
    const next = applySectionTitle(config, "context", null);
    expect(next.sections!.find((s) => s.id === "context")!.title).toBeUndefined();
  });

  it("normalizes whitespace input to a reset", () => {
    const config: NominationPageConfig = {
      sections: [{ id: "context", visible: true, order: 3, title: "Old" }],
    };
    const next = applySectionTitle(config, "context", "   ");
    expect(next.sections!.find((s) => s.id === "context")!.title).toBeUndefined();
  });

  it("does not mutate the input config", () => {
    const config: NominationPageConfig = {
      sections: [{ id: "context", visible: true, order: 3 }],
    };
    const snapshot = JSON.parse(JSON.stringify(config));
    applySectionTitle(config, "context", "Changed");
    expect(config).toEqual(snapshot);
  });

  it("appends the section if it isn't yet in saved config", () => {
    const config: NominationPageConfig = {
      sections: [{ id: "voices", visible: true, order: 1 }],
    };
    const next = applySectionTitle(config, "context", "New");
    const ctx = next.sections!.find((s) => s.id === "context")!;
    expect(ctx.title).toBe("New");
    expect(ctx.visible).toBe(true);
    // Should be appended after voices, with order > existing
    expect(ctx.order).toBeGreaterThan(1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest components/nomination/__tests__/sectionTitleHelpers.test.ts`
Expected: FAIL with "Cannot find module '../sectionTitleHelpers'".

- [ ] **Step 3: Implement the helper**

Create `components/nomination/sectionTitleHelpers.ts`:

```ts
import {
  DEFAULT_NOMINATION_SECTIONS,
  type NominationPageConfig,
  type NominationPageSection,
  type NominationSectionId,
} from "./EditNominationLayoutModal";

/**
 * Trim and normalize a heading override. Empty/whitespace becomes null
 * (i.e., "reset to default"). Caller passes the result into applySectionTitle.
 */
export function normalizeSectionTitle(input: string | null | undefined): string | null {
  if (input == null) return null;
  const trimmed = input.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Pure helper that returns a NEW NominationPageConfig with `sectionId`'s
 * title set (when nextTitle is a non-empty string) or cleared (when null).
 *
 * Behavior:
 * - When the input config is null/empty, seeds from DEFAULT_NOMINATION_SECTIONS
 *   so subsequent saves carry the full section list (matches the existing
 *   EditNominationLayoutModal save shape).
 * - When the target section isn't in the saved sections, appends it at the
 *   end of the list with default visibility and a sequential order.
 * - Never mutates the input.
 */
export function applySectionTitle(
  config: NominationPageConfig | null,
  sectionId: NominationSectionId,
  nextTitle: string | null,
): NominationPageConfig {
  const normalized = normalizeSectionTitle(nextTitle);

  const baseSections: NominationPageSection[] =
    config?.sections && config.sections.length > 0
      ? config.sections.map((s) => ({ ...s }))
      : DEFAULT_NOMINATION_SECTIONS.map((s) => ({ ...s }));

  const idx = baseSections.findIndex((s) => s.id === sectionId);
  if (idx === -1) {
    const def = DEFAULT_NOMINATION_SECTIONS.find((d) => d.id === sectionId);
    const maxOrder = baseSections.reduce((m, s) => Math.max(m, s.order), 0);
    baseSections.push({
      id: sectionId,
      visible: def?.visible ?? true,
      order: maxOrder + 1,
      ...(normalized != null ? { title: normalized } : {}),
    });
  } else {
    const current = baseSections[idx];
    if (normalized == null) {
      const { title: _drop, ...rest } = current;
      baseSections[idx] = rest;
    } else {
      baseSections[idx] = { ...current, title: normalized };
    }
  }

  return { sections: baseSections };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest components/nomination/__tests__/sectionTitleHelpers.test.ts`
Expected: PASS — all 9 tests green.

- [ ] **Step 5: Commit**

```bash
git add components/nomination/sectionTitleHelpers.ts components/nomination/__tests__/sectionTitleHelpers.test.ts
git commit -m "feat(nomination): add applySectionTitle helper for page_config heading overrides"
```

---

## Task 3: Add heading items to AdminSectionControls

**Files:**
- Modify: `components/admin/AdminSectionControls.tsx`

- [ ] **Step 1: Extend the props and add the menu items**

Replace the entire content of `components/admin/AdminSectionControls.tsx`:

```tsx
// components/admin/AdminSectionControls.tsx
//
// Thin wrapper around Popover + Pencil + a menu of admin actions
// (Edit Heading / Reset Heading / Edit Manually / Seed with AI / Paste from Claude).
// Mirrors the pattern used inline in V3PodcastPage for clip, deep-dive, and
// similar-pods sections — factored here so the nomination page (and eventually
// V3PodcastPage as a later refactor) share the code.

"use client";

import {
  Pencil,
  Sparkles,
  Pencil as EditIcon,
  Clipboard,
  Type,
  RotateCcw,
} from "lucide-react";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";

export interface AdminSectionControlsProps {
  isAdmin: boolean;
  onEditHeading?: () => void;
  onResetHeading?: () => void;
  onSeedWithAI?: () => void;
  onEditManually?: () => void;
  onPasteFromClaude?: () => void;
  editLabel?: string;
  className?: string;
}

export function AdminSectionControls({
  isAdmin,
  onEditHeading,
  onResetHeading,
  onSeedWithAI,
  onEditManually,
  onPasteFromClaude,
  editLabel = "Edit Manually",
  className = "",
}: AdminSectionControlsProps) {
  if (!isAdmin) return null;
  if (
    !onEditHeading &&
    !onResetHeading &&
    !onSeedWithAI &&
    !onEditManually &&
    !onPasteFromClaude
  ) {
    return null;
  }

  return (
    <div className={className}>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 hover:bg-accent/40 transition-colors"
            aria-label="Admin controls"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto min-w-[11rem] p-1" align="end">
          {onEditHeading && (
            <button
              type="button"
              onClick={onEditHeading}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <Type className="w-3.5 h-3.5 text-muted-foreground" />
              Edit Heading
            </button>
          )}
          {onResetHeading && (
            <button
              type="button"
              onClick={onResetHeading}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
              Reset Heading
            </button>
          )}
          {onEditManually && (
            <button
              type="button"
              onClick={onEditManually}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <EditIcon className="w-3.5 h-3.5 text-muted-foreground" />
              {editLabel}
            </button>
          )}
          {onSeedWithAI && (
            <button
              type="button"
              onClick={onSeedWithAI}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <Sparkles className="w-3.5 h-3.5 text-muted-foreground" />
              Seed with AI
            </button>
          )}
          {onPasteFromClaude && (
            <button
              type="button"
              onClick={onPasteFromClaude}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
            >
              <Clipboard className="w-3.5 h-3.5 text-muted-foreground" />
              Paste from Claude
            </button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
```

- [ ] **Step 2: Verify the existing call sites still type-check**

Run: `npx tsc --noEmit`
Expected: 0 errors. Existing usages (which pass only `onEditManually` / `onSeedWithAI` / `onPasteFromClaude`) remain valid because the two new props are optional.

- [ ] **Step 3: Commit**

```bash
git add components/admin/AdminSectionControls.tsx
git commit -m "feat(admin): add Edit Heading / Reset Heading items to AdminSectionControls"
```

---

## Task 4: Build the EditableSectionHeading component (with tests)

**Files:**
- Create: `components/nomination/EditableSectionHeading.tsx`
- Create: `components/nomination/__tests__/EditableSectionHeading.test.tsx`

- [ ] **Step 1: Write the failing tests first**

Create `components/nomination/__tests__/EditableSectionHeading.test.tsx`:

```tsx
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import {
  EditableSectionHeading,
  type EditableSectionHeadingHandle,
} from "../EditableSectionHeading";

describe("EditableSectionHeading", () => {
  it("renders the customTitle when provided", () => {
    render(<EditableSectionHeading defaultTitle="Default" customTitle="Custom" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Custom");
  });

  it("renders the default when customTitle is undefined or empty", () => {
    const { rerender } = render(<EditableSectionHeading defaultTitle="Default" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Default");

    rerender(<EditableSectionHeading defaultTitle="Default" customTitle="" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Default");
  });

  it("enters edit mode when the imperative handle's enterEdit() is called", async () => {
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            customTitle="Custom"
            onSave={jest.fn()}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByText("edit"));
    expect(screen.getByRole("textbox")).toHaveValue("Custom");
  });

  it("commits on Enter and calls onSave with the trimmed value", async () => {
    const onSave = jest.fn();
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            customTitle="Custom"
            onSave={onSave}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("edit"));

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "  Hello World  ");
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSave).toHaveBeenCalledWith("Hello World");
    // After commit, exits edit mode
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("commits an empty value as null (reset)", async () => {
    const onSave = jest.fn();
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            customTitle="Custom"
            onSave={onSave}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("edit"));

    const input = screen.getByRole("textbox");
    await user.clear(input);
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSave).toHaveBeenCalledWith(null);
  });

  it("cancels on Escape without calling onSave", async () => {
    const onSave = jest.fn();
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            customTitle="Custom"
            onSave={onSave}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("edit"));

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "Discarded");
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Custom");
  });

  it("commits on blur", async () => {
    const onSave = jest.fn();
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            onSave={onSave}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("edit"));

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "Blurred Value");
    fireEvent.blur(input);

    expect(onSave).toHaveBeenCalledWith("Blurred Value");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest components/nomination/__tests__/EditableSectionHeading.test.tsx`
Expected: FAIL with "Cannot find module '../EditableSectionHeading'".

- [ ] **Step 3: Implement the component**

Create `components/nomination/EditableSectionHeading.tsx`:

```tsx
"use client";

import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  useEffect,
} from "react";

export interface EditableSectionHeadingHandle {
  /** Switch into edit mode and focus the input. */
  enterEdit: () => void;
}

interface EditableSectionHeadingProps {
  /** Fallback text when no custom override is set. */
  defaultTitle: string;
  /** Admin override; when set and non-empty, displays in place of defaultTitle. */
  customTitle?: string | null;
  /**
   * Commit handler. Called with the trimmed new title, or null when the input
   * is empty/whitespace (reset to default). Not called on Escape/cancel.
   */
  onSave?: (next: string | null) => void;
  /** Optional className applied to both the <h2> and the editing <input>. */
  className?: string;
}

const HEADING_CLASS =
  "font-author text-2xl sm:text-4xl font-bold text-gray-900 dark:text-white tracking-tight";

export const EditableSectionHeading = forwardRef<
  EditableSectionHeadingHandle,
  EditableSectionHeadingProps
>(function EditableSectionHeading(
  { defaultTitle, customTitle, onSave, className = "" },
  ref,
) {
  const display = customTitle && customTitle.trim().length > 0 ? customTitle : defaultTitle;
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<string>(display);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useImperativeHandle(ref, () => ({
    enterEdit: () => {
      setDraft(display);
      setIsEditing(true);
    },
  }));

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const commit = () => {
    const trimmed = draft.trim();
    onSave?.(trimmed.length === 0 ? null : trimmed);
    setIsEditing(false);
  };

  const cancel = () => {
    setIsEditing(false);
    setDraft(display);
  };

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={draft}
        maxLength={80}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }}
        onBlur={commit}
        className={`${HEADING_CLASS} ${className} bg-transparent border-b-2 border-dld-violet/50 focus:border-dld-violet outline-none pb-1 w-full`}
      />
    );
  }

  return <h2 className={`${HEADING_CLASS} ${className}`}>{display}</h2>;
});
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest components/nomination/__tests__/EditableSectionHeading.test.tsx`
Expected: PASS — all 7 tests green.

- [ ] **Step 5: Commit**

```bash
git add components/nomination/EditableSectionHeading.tsx components/nomination/__tests__/EditableSectionHeading.test.tsx
git commit -m "feat(nomination): add EditableSectionHeading component with inline rename"
```

---

## Task 5: Wire EditableSectionHeading into NominationContextSection (+ global default rename)

**Files:**
- Modify: `components/nomination/NominationContextSection.tsx`

- [ ] **Step 1: Update imports, props, and rendering**

In `components/nomination/NominationContextSection.tsx`:

1. At the top of the file, add the new import after the existing imports:

```ts
import { useRef } from "react";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
```

(Note: `useState`, `useMemo` are already imported from React; merge `useRef` into the existing React import line if needed.)

2. Extend `NominationContextSectionProps` (lines 18-35) — add three new optional props at the bottom of the interface (just before the closing `}`):

```ts
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
```

3. Destructure the new props in the function signature (lines 90-105):

```ts
export function NominationContextSection({
  hook,
  whyThisMatters,
  sources = [],
  speakerName,
  isAdmin = false,
  onEdit,
  isEditing = false,
  hideTitle = false,
  onSeedWithAI,
  isSeedingWithAI = false,
  onPasteFromClaude,
  podcastId,
  xHandle,
  podcastName,
  customTitle,
  onSaveHeading,
  onResetHeading,
}: NominationContextSectionProps) {
```

4. Inside the function body (after `const [seedOpen, setSeedOpen] = useState(false);`), add:

```ts
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
```

5. Replace the existing `<h2>` block (lines 145-148) and the `AdminSectionControls` invocation (lines 149-160). Replace lines 145-161 with:

```tsx
      {!hideTitle && <div className="flex items-center justify-between gap-3">
        <EditableSectionHeading
          ref={headingRef}
          defaultTitle="The Case for This Conversation"
          customTitle={customTitle}
          onSave={onSaveHeading}
        />
        {isAdmin && (
          <AdminSectionControls
            isAdmin={isAdmin}
            onEditHeading={
              onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
            }
            onResetHeading={onResetHeading}
            onEditManually={onEdit}
            onSeedWithAI={
              canUseSeedDialog
                ? () => setSeedOpen(true)
                : onSeedWithAI
            }
            onPasteFromClaude={onPasteFromClaude}
          />
        )}
      </div>}
```

6. Update the truncation comment at line 135 from `// Truncate "Why This Matters" if too long` to `// Truncate the body content if too long`.

- [ ] **Step 2: Type-check passes**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 3: Visual check via Storybook (manual)**

Run: `npm run storybook`
Open the existing `NominationContextSection` story (if present) — confirm the heading reads "The Case for This Conversation" by default. If no story exists, this step is a no-op for now and will be exercised end-to-end in Task 10.

- [ ] **Step 4: Commit**

```bash
git add components/nomination/NominationContextSection.tsx
git commit -m "feat(nomination): rename context heading default + wire EditableSectionHeading"
```

---

## Task 6: Wire EditableSectionHeading into NominationCatalystsSection

**Files:**
- Modify: `components/nomination/NominationCatalystsSection.tsx`

- [ ] **Step 1: Add imports + props + ref**

1. At the top of the file, add:

```ts
import { useRef } from "react";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
```

2. Extend `NominationCatalystsSectionProps` (lines 40-46) — add three new optional props before the closing `}`:

```ts
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
```

3. Destructure in the function signature alongside the existing props.

4. Inside the function body, near the other `useRef`/`useState` declarations, add:

```ts
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
```

- [ ] **Step 2: Replace the heading + admin block**

Replace the entire header-row block (the `<div className="flex items-center justify-between">` and everything inside it, ending at its matching `</div>`; in the unmodified file this spans roughly lines 385-426 — search for `Key Catalysts` to anchor). Keep the outer wrapping `<div>` (the one that groups header + rotating subtext) and the rotating-subtext `<p>` below untouched. The replacement **starts with the same `<div className="flex items-center justify-between">` wrapper**, so don't accidentally double up:

```tsx
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <EditableSectionHeading
            ref={headingRef}
            defaultTitle="Key Catalysts"
            customTitle={customTitle}
            onSave={onSaveHeading}
          />
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors">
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
        {isAdmin && (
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
        )}
      </div>
```

(Note: `AdminSectionControls` now always renders for admins so the heading edit item is reachable, even when `canUseSeedDialog` is false. The previous conditional made `AdminSectionControls` admin-only AND seed-capable; we keep `onSeedWithAI` and `onEditManually` conditional so existing behavior is preserved.)

- [ ] **Step 3: Type-check passes**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Run the existing test suite to make sure nothing broke**

Run: `npx jest`
Expected: PASS for all currently green tests.

- [ ] **Step 5: Commit**

```bash
git add components/nomination/NominationCatalystsSection.tsx
git commit -m "feat(nomination): wire EditableSectionHeading into Key Catalysts section"
```

---

## Task 7: Wire EditableSectionHeading into NominationUpdatesSection

**Files:**
- Modify: `components/nomination/NominationUpdatesSection.tsx`

- [ ] **Step 1: Add imports + props + ref**

1. Top of the file, add:

```ts
import { useRef } from "react";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
```

2. Extend `NominationUpdatesSectionProps` (lines 30-41):

```ts
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
```

3. Destructure in the function signature.

4. Inside the function body, add:

```ts
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
```

- [ ] **Step 2: Replace the heading block**

Replace lines 165-190 with:

```tsx
      <div className="flex items-center justify-between">
        <EditableSectionHeading
          ref={headingRef}
          defaultTitle="Updates"
          customTitle={customTitle}
          onSave={onSaveHeading}
        />
        {isAdmin && (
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
        )}
      </div>
```

(Same pattern: `AdminSectionControls` always renders for admin so the heading items are reachable; `onSeedWithAI` is still gated on `canUseSeedDialog`.)

- [ ] **Step 3: Type-check passes**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add components/nomination/NominationUpdatesSection.tsx
git commit -m "feat(nomination): wire EditableSectionHeading into Updates section"
```

---

## Task 8: Wire EditableSectionHeading into ShapeDiscussionSection

**Files:**
- Modify: `components/nomination/ShapeDiscussionSection.tsx`

The component already accepts a `title?: string` prop that the page passes (see `index.tsx` line ~3013). We replace usage of that prop with the new override-aware system: `customTitle` becomes the source of truth; the literal default `"Shape What Gets Discussed"` is hardcoded inside the new `EditableSectionHeading`.

- [ ] **Step 1: Locate the existing `title` prop and inspect callers**

Find the `title?: string` field on `ShapeDiscussionSectionProps`. Verify that the page (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`) does NOT currently pass a `title` prop to `<ShapeDiscussionSection>` (search the existing render-switch case `"shape"`). If a `title` is being passed today, the migration must not regress it.

Run: `grep -n "title=" pages/podcasts/\[slug\]/guests/\[xHandle\]/index.tsx | grep -i shape || echo "no match"`

Expected: `no match` — confirms the existing `title` prop is unused at this call site. (It exists so other consumers can pass an alternate title, but the nomination page does not.)

- [ ] **Step 2: Add imports + props + ref**

1. Top of the file, add:

```ts
import { useRef } from "react";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
```

2. Add the three new props to `ShapeDiscussionSectionProps`. Keep the existing `title?: string` prop untouched for backwards compatibility (other consumers may still rely on it; the nomination call site won't pass it):

```ts
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
```

3. Destructure in the function signature.

4. Inside the function body, add:

```ts
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
```

- [ ] **Step 3: Replace the heading block**

Replace lines 565-580 with:

```tsx
        <div className="mb-6 flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle={title || "Shape What Gets Discussed"}
              customTitle={customTitle}
              onSave={onSaveHeading}
              className="!font-author"
            />
            <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5">
              {subtitle || "Suggest topics and questions you want covered"}
            </p>
          </div>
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
```

Note: `defaultTitle={title || "Shape What Gets Discussed"}` preserves the existing legacy `title` prop's behavior — if a non-nomination caller passes `title="Some Custom Default"`, that becomes the default; `customTitle` (the per-nomination admin override) still wins over it.

- [ ] **Step 4: Type-check passes**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 5: Commit**

```bash
git add components/nomination/ShapeDiscussionSection.tsx
git commit -m "feat(nomination): wire EditableSectionHeading into Shape Discussion section"
```

---

## Task 9: Replace voices section's bare pencil with AdminSectionControls + heading editor

**Files:**
- Modify: `components/nomination/NominationEmbeddedMediaSection.tsx`

- [ ] **Step 1: Add imports + props + ref**

1. Top of the file, add:

```ts
import { useRef } from "react";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
```

(Verify `AdminSectionControls` isn't already imported. If it is, skip the duplicate.)

2. Locate the props interface for `NominationEmbeddedMediaSection` and add:

```ts
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
```

3. Destructure in the function signature.

4. Inside the function body, add:

```ts
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
```

- [ ] **Step 2: Replace the empty-state header (around lines 258-274)**

In the empty-state branch (`if (sortedMedia.length === 0 && sortedLinks.length === 0 && isAdmin)`), replace the inner `<div>` block (lines 258-275) with:

```tsx
        <div className="flex items-start justify-between p-6 border-2 border-dashed border-gray-300 dark:border-dld-white/10 rounded-xl bg-gray-50 dark:bg-dld-white/[0.03]">
          <div>
            {!hideTitle && (
              <EditableSectionHeading
                ref={headingRef}
                defaultTitle="What People Are Saying"
                customTitle={customTitle}
                onSave={onSaveHeading}
              />
            )}
            <p className="font-dm-sans mt-1 text-gray-500 dark:text-gray-400">
              No media added yet. Add tweets, videos, or other embeds to showcase
              public voices.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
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
          </div>
        </div>
```

- [ ] **Step 3: Replace the populated-state header (around lines 298-322)**

Inside the main return block, replace the section header (lines 298-322 in the original) with:

```tsx
      {/* Section header */}
      {!hideTitle && (
        <div className="flex items-start justify-between">
          <div>
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="What People Are Saying"
              customTitle={customTitle}
              onSave={onSaveHeading}
            />
            <p className="font-dm-sans mt-1 text-gray-500 dark:text-gray-400">
              Voices already speaking out in support of this conversation.
            </p>
          </div>

          {/* Admin: dropdown with heading + manage media items */}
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
      )}
```

(Removes the bare `<Button variant="ghost" size="sm" onClick={() => setShowManager(true)}>` pencil and folds its action into `AdminSectionControls` as `onEditManually` with label "Manage Media".)

- [ ] **Step 4: Remove the now-unused `Pencil` import if unreferenced**

Run: `grep -n "Pencil" components/nomination/NominationEmbeddedMediaSection.tsx`
If `Pencil` is no longer used elsewhere in the file (the populated-state pencil button is the only consumer being removed, but verify), remove `Pencil` from the lucide import. If it's still referenced in another spot (e.g., empty-state), leave it.

- [ ] **Step 5: Type-check passes**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
git add components/nomination/NominationEmbeddedMediaSection.tsx
git commit -m "feat(nomination): replace voices bare pencil with AdminSectionControls + heading editor"
```

---

## Task 10: Wire `saveSectionTitle` into the page render switch

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

- [ ] **Step 1: Add the imports (top of file)**

Locate the existing import block. Add:

```ts
import { applySectionTitle } from "@/components/nomination/sectionTitleHelpers";
import { getFEAccessToken } from "@/utils/auth";
```

(Verify `getFEAccessToken` isn't already imported — it likely is. If yes, skip.)

- [ ] **Step 2: Add the `saveSectionTitle` helper inside the page component**

After the existing `localPageConfig` / `setLocalPageConfig` declarations (around line 1316), add:

```tsx
  const saveSectionTitle = async (
    sectionId: NominationSectionId,
    nextTitle: string | null,
  ) => {
    if (!podcast?.id || !formattedXHandle) return;

    const previousConfig = localPageConfig;
    const nextConfig = applySectionTitle(localPageConfig, sectionId, nextTitle);
    setLocalPageConfig(nextConfig); // optimistic

    try {
      const accessToken = await getFEAccessToken();
      const normalizedHandle = formattedXHandle.replace(/^@/, "").toLowerCase();
      const res = await fetch(
        `/api/v2/podcasts/${podcast.id}/nominations/${normalizedHandle}/metadata`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ page_config: nextConfig }),
        },
      );
      const data = await res.json();
      if (!res.ok || data?.success === false) {
        setLocalPageConfig(previousConfig);
        toast.error(data?.error || "Couldn't save heading");
        return;
      }
      // Refresh server snapshot so the next read replaces the optimistic value.
      queryClient.invalidateQueries({
        queryKey: guestPageKeys.nominationMetadata(podcast.id, formattedXHandle),
      });
    } catch (err) {
      console.error("Failed to save section heading:", err);
      setLocalPageConfig(previousConfig);
      toast.error("Couldn't save heading");
    }
  };
```

(Imports `NominationSectionId` should already be in scope via `EditNominationLayoutModal`. Verify the existing imports in the page; if not present, add it from `@/components/nomination/EditNominationLayoutModal`.)

- [ ] **Step 3: Wire the helper into each of the 5 section invocations**

Inside the existing `resolvedSections.map(...)` switch, augment each of the 5 section bodies to pass `customTitle`, `onSaveHeading`, and `onResetHeading`. Helper to keep things DRY:

Just below the `saveSectionTitle` declaration, add:

```ts
  const buildSectionTitleHandlers = (sectionId: NominationSectionId, currentTitle?: string) => ({
    customTitle: currentTitle,
    onSaveHeading: (next: string | null) => saveSectionTitle(sectionId, next),
    onResetHeading: currentTitle ? () => saveSectionTitle(sectionId, null) : undefined,
  });
```

Now update each section render. In the switch (around lines 2927-3063), replace each case as follows:

**`case "context"` (around line 2928-2954):**

```tsx
                  case "context":
                    if (nominationData) {
                      body = (
                        <NominationContextSection
                          hook={localHook || null}
                          whyThisMatters={localWhyThisMatters}
                          sources={localSources}
                          speakerName={nominationData.speaker.name}
                          isAdmin={isAdmin}
                          onEdit={() => setShowContextEditModal(true)}
                          isEditing={isGeneratingWhyThisMatters}
                          onSeedWithAI={
                            isAdmin && podcast?.id && formattedXHandle
                              ? handleSeedWhyThisMatters
                              : undefined
                          }
                          isSeedingWithAI={isGeneratingWhyThisMatters}
                          onPasteFromClaude={
                            isAdmin ? () => setIsPasteFromClaudeOpen(true) : undefined
                          }
                          podcastId={podcast?.id}
                          xHandle={formattedXHandle || undefined}
                          podcastName={podcast?.name}
                          {...buildSectionTitleHandlers("context", section.title)}
                        />
                      );
                    }
                    break;
```

**`case "voices"` (around line 2955-2966):**

```tsx
                  case "voices":
                    body = (
                      <NominationEmbeddedMediaSection
                        podcastId={podcast?.id}
                        xHandle={formattedXHandle || undefined}
                        podcast={podcast ?? undefined}
                        media={embeddedMedia}
                        onMediaUpdate={() => mutateEmbeddedMedia()}
                        initialLinks={initialNominationLinks}
                        {...buildSectionTitleHandlers("voices", section.title)}
                      />
                    );
                    break;
```

**`case "catalysts"` (around line 2967-2978):**

```tsx
                  case "catalysts":
                    if (nominationData && podcastId && speakerXHandle) {
                      body = (
                        <NominationCatalystsSection
                          podcastId={podcastId}
                          xHandle={speakerXHandle}
                          speakerName={nominationData.speaker.name}
                          podcastName={podcast?.name}
                          {...buildSectionTitleHandlers("catalysts", section.title)}
                        />
                      );
                    }
                    break;
```

**`case "updates"` (around line 2979-3010):**

Add the spread props at the end of the `<NominationUpdatesSection>` JSX before the closing `/>`:

```tsx
                          onSeedSuccess={() => mutateNominationUpdates?.()}
                          {...buildSectionTitleHandlers("updates", section.title)}
                        />
```

(Locate the existing `<NominationUpdatesSection>` props — keep all existing props, append the spread.)

**`case "shape"` (around line 3011-3063):**

Same approach — append the spread to the existing `<ShapeDiscussionSection>` JSX before the closing `/>`:

```tsx
                          openCreateTrigger={shapeOpenTrigger}
                          {...buildSectionTitleHandlers("shape", section.title)}
                        />
```

Note: `isAdmin={isAdmin}` is already passed to all five sections via existing props (catalysts uses `useIsAdmin()` internally; voices/updates/context already accept it; shape passes via the page). The new `onSaveHeading` is only meaningful when admin — non-admin visitors never see the dropdown trigger.

- [ ] **Step 4: Type-check passes**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 5: Commit**

```bash
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx
git commit -m "feat(nomination): wire saveSectionTitle into the 5 editable section render cases"
```

---

## Task 11: End-to-end manual verification

**Files:** none (manual smoke test)

- [ ] **Step 1: Build + dev server**

Run: `npm run dev`
Expected: dev server starts at http://localhost:3000 (or whatever port the project uses).

- [ ] **Step 2: Verify default rename**

Open any nomination page (e.g., `/podcasts/<slug>/guests/<xHandle>`) signed out. Confirm the context section heading reads **"The Case for This Conversation"** (not "Why This Matters").

- [ ] **Step 3: Verify per-nomination edit + persistence**

Sign in as an admin (a `@dlogos.com` email account). On the same nomination page:

1. Click the pencil dropdown for the context section. Confirm "Edit Heading" is the first item.
2. Click "Edit Heading". The `<h2>` becomes an inline input. Type a new title. Press Enter.
3. Toast appears (or none — toast on success is intentionally omitted; failure shows error toast). The heading updates immediately.
4. Hard reload the page (`Ctrl+Shift+R`). The new heading persists in SSR HTML.
5. Open the dropdown again. Confirm "Reset Heading" now appears as the second item.
6. Click "Reset Heading". The heading reverts to "The Case for This Conversation". Hard reload — confirms persistence.

- [ ] **Step 4: Verify the four other sections**

Repeat step 3 for each of: voices ("What People Are Saying"), catalysts ("Key Catalysts"), updates ("Updates"), shape ("Shape What Gets Discussed").

- [ ] **Step 5: Verify Esc/blur behavior**

In edit mode for any section: type a value, press Esc → heading reverts unchanged, no save fires. Re-enter edit mode, type a value, click somewhere outside the input → heading saves on blur.

- [ ] **Step 6: Verify reset via empty input**

Enter edit mode on a section with an existing override. Clear the input completely. Press Enter. Confirm the heading falls back to its default (this is the "blank = reset" path) AND the "Reset Heading" item disappears from the dropdown.

- [ ] **Step 7: Verify non-admin view**

Open the same page in an incognito window (signed out). Confirm:
- The custom headings set above are visible to the public visitor (overrides apply).
- No pencil dropdowns are visible.
- No edit affordances appear.

- [ ] **Step 8: Verify the full Jest suite still passes**

Run: `npx jest`
Expected: all tests pass — the two new test files (Task 2, Task 4) plus all pre-existing tests.

- [ ] **Step 9: Verify the type-check is clean**

Run: `npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 10: Commit any small final fixes (if needed)**

If manual testing surfaces small bugs, fix them and commit. Otherwise this task closes the plan.

---

## Self-Review Checklist (run after writing this plan)

- [x] **Spec coverage:**
  - §3 (global rename) → Task 5 step 1 (`defaultTitle="The Case for This Conversation"`).
  - §4 (storage) → Task 1 (interface + zod schema).
  - §5 (component contract) → Task 4 (EditableSectionHeading), Tasks 5-9 (per-section wiring).
  - §6 (AdminSectionControls changes) → Task 3.
  - §7 (voices consolidation) → Task 9.
  - §8 (page save path) → Task 10.
  - §9 (edge cases — whitespace, length cap, optimistic, non-admin, SSR) → Tasks 2 (whitespace test), 4 (length cap maxLength=80, optimistic paint via local ref), 10 (SSR via existing TanStack hydration), 11 (manual non-admin verification).
  - §10 (Storybook/tests) → Tasks 2 and 4 cover the testable layers; Storybook updates skipped because no story exists for the wrapper components today and adding new stories isn't required by the spec — covered by manual verification in Task 11.
  - §12 (acceptance criteria) → all 8 criteria are exercised in Task 11 steps 2-7.

- [x] **No placeholders:** every step contains real code, real commands, or specific manual actions.
- [x] **Type consistency:** `applySectionTitle`, `normalizeSectionTitle`, `EditableSectionHeading`, `EditableSectionHeadingHandle`, `saveSectionTitle`, `buildSectionTitleHandlers` — names referenced consistently across tasks.
- [x] **Frequent commits:** every task ends with a commit.
- [x] **TDD where it fits:** Tasks 2 and 4 are pure TDD (test first, then implement). UI integration tasks (5-10) rely on `tsc --noEmit` for compile-time safety + the manual smoke test in Task 11 — appropriate because the UI logic is thin glue and the testable units are already covered.
