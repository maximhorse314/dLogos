# Unified Section + Layout Editor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate the admin section-edit card and page-layout card into single, surface-parameterized primitives shared by the Manage modal and the seed Review step (and by the nomination ↔ podcast surfaces), and let the rendered podcast page consume admin heading overrides.

**Architecture:** Two staged PRs on one branch. **PR1 (consolidation):** split `RowListEditor` into three display groups (existing / manual / AI-drafted), fix the empty-state add path, delete the duplicate legacy `RowListEditor`, extract one `SectionEditorCard` adopted by both flows, and rename Paste-from-LLM → Paste-from-AI. **PR2 (layout + titles):** one surface-parameterized `PageLayoutCard` with a per-row pencil toggle revealing title+subtitle (both surfaces), then thread title/subtitle overrides into the rendered podcast page. Per-section in-card AI generation (spec §D) is **deferred** — do not build it.

**Tech Stack:** Next.js (Pages Router) + TypeScript, React, TailwindCSS, Radix UI, Zod, Jest + React Testing Library, framer-motion (`Reorder`), lucide-react.

## Global Constraints

- **Spec governs:** `docs/superpowers/specs/2026-06-29-unified-section-and-layout-editor-design.md`. This plan implements PR1 + PR2 only; spec §D (per-section "Seed with AI") is **out of scope**.
- **Branch:** `feature/podcast-seeding-manage`. Remote: `dLogos`. **PR #1914 already tracks this branch (→ `develop`); do NOT open a new PR.** Commit + push per task; keep the branch green.
- **Keep green at every task:**
  - `npx tsc --noEmit`
  - `npx jest components/admin hooks/queries services/admin services/seeding`
  - `cd ops-runner && npm run typecheck && npm test`
  - `npx next lint` on changed files (warnings-only OK; podcast registry files use single quotes by convention).
- **Known pre-existing failure (NOT this work):** `pages/api/v2/admin/__tests__/seed.save.test.ts` — 5 cases, documented in `docs/tech-debt.md`. Do not try to "fix" it.
- **Rename decision (user, 2026-06-29):** the **"Add …" → "Manually add"** rename is **dropped for now** — keep all existing add-button labels ("Add catalyst", "Add topic", "Add source", …) **as-is**. Only the **Paste-from-LLM → Paste-from-AI** rename is in scope.
- **DRY / YAGNI / TDD:** `SectionEditorCard` and `PageLayoutCard` are pure render components; one row list; one layout card; no per-group pagination (existing group only); no `_aiSeeded` marker (the gold group keys off `_tempId`); no seed props on `SectionEditorCard` (those are §D, deferred).
- **Row-marker contract (the heart of PR1):** a row's display group is decided by markers — `id:string` → **existing**; else `_tempId:string` → **AI-drafted**; else → **manual**. `deriveOpsQueue` (`utils/admin/saveTargets/opsQueue.ts`) classifies saves by `id` presence only and ignores `_tempId`, so the regrouping is purely cosmetic for persistence.
- **Docs:** update `docs/features/admin-ops/architecture.md` for the consolidation; log any deferred cleanup in `docs/tech-debt.md` (same PR).

---

# PR1 — Consolidation

## Task 1: `RowListEditor` three-group split + markerless internal add + empty-state fix

**Files:**
- Modify: `components/admin/ui/shared/RowListEditor.tsx`
- Test (new): `components/admin/ui/shared/__tests__/RowListEditor.groups.test.tsx`
- Modify (test): `components/admin/ui/shared/__tests__/RowListEditor.softdelete.test.tsx` (no assertion change expected; re-run to confirm green under new DOM)
- Modify (test, comment only): `components/admin/seeding/__tests__/reviewSave.batched.test.tsx` (stale comment at ~line 349)

**Interfaces:**
- Consumes: `makeTempId`, `deriveOpsQueue` from `utils/admin/saveTargets/opsQueue.ts` (unchanged).
- Produces: a `RowListEditor` whose internal "Add" button emits a **markerless** row (`onChange([...items, onAddRow()])`, no `_tempId`), and which renders three containers with stable DOM hooks: solid existing card `data-row-list-existing`; blue dashed manual card `data-row-list-new` (header text "New (unsaved)"); gold dashed AI card `data-row-list-ai` (header text "AI drafted"). Existing group paginates (`pageSize`, default 10); manual + AI groups render in full.

### Context (current behavior to change)

Today `isEstablishedRow` treats **both** `id` and `_tempId` rows as "established" → they render in the **solid** card; only markerless rows go to the blue dashed "New (unsaved)" card (`components/admin/ui/shared/RowListEditor.tsx:217-334`). The internal footer "Add" button stamps `_tempId` via `makeTempId()` (`:493`), so a manual add lands in the solid card (the empty-state bug). We change classification to three groups and make the internal add markerless.

- [ ] **Step 1: Write the failing test** — `components/admin/ui/shared/__tests__/RowListEditor.groups.test.tsx`

```tsx
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { RowListEditor } from "../RowListEditor";

type Row = { id?: string; _tempId?: string; text: string };

function renderEditor(items: Row[], extra: Partial<React.ComponentProps<typeof RowListEditor<Row>>> = {}) {
  const onChange = jest.fn();
  render(
    <RowListEditor<Row>
      items={items}
      onChange={onChange}
      renderRow={(item, _i, on) => (
        <input data-testid={`row-${item.id ?? item._tempId ?? item.text}`} value={item.text}
          onChange={(e) => on({ ...item, text: e.target.value })} />
      )}
      {...extra}
    />,
  );
  return { onChange };
}

test("an existing row (id) renders in the solid existing card, not a dashed group", () => {
  renderEditor([{ id: "r1", text: "saved" }]);
  expect(screen.getByTestId("row-list-shell").querySelector("[data-row-list-existing]")).toBeInTheDocument();
  expect(screen.queryByText("New (unsaved)")).not.toBeInTheDocument();
  expect(screen.queryByText("AI drafted")).not.toBeInTheDocument();
});

test("a markerless row renders in the blue 'New (unsaved)' group — even as the only item", () => {
  renderEditor([{ text: "fresh" }]);
  const blue = screen.getByText("New (unsaved)").closest("[data-row-list-new]")!;
  expect(within(blue as HTMLElement).getByTestId("row-fresh")).toBeInTheDocument();
  // never the solid card:
  expect(document.querySelector("[data-row-list-existing]")).toBeNull();
});

test("a _tempId row (no id) renders in the gold 'AI drafted' group", () => {
  renderEditor([{ _tempId: "t1", text: "generated" }]);
  const gold = screen.getByText("AI drafted").closest("[data-row-list-ai]")!;
  expect(within(gold as HTMLElement).getByTestId("row-t1")).toBeInTheDocument();
});

test("all three groups coexist and route by marker", () => {
  renderEditor([{ id: "r1", text: "saved" }, { text: "manual" }, { _tempId: "t1", text: "ai" }]);
  expect(document.querySelector("[data-row-list-existing]")).toBeInTheDocument();
  expect(screen.getByText("New (unsaved)")).toBeInTheDocument();
  expect(screen.getByText("AI drafted")).toBeInTheDocument();
});

test("the internal Add button emits a MARKERLESS row (no _tempId, no id)", () => {
  const { onChange } = renderEditor([], { onAddRow: () => ({ text: "" }), addLabel: "Add row" });
  fireEvent.click(screen.getByRole("button", { name: /add row/i }));
  const next: Row[] = onChange.mock.calls[0][0];
  expect(next).toHaveLength(1);
  expect(next[0]._tempId).toBeUndefined();
  expect(next[0].id).toBeUndefined();
});

test("pagination applies to the existing group only", () => {
  const existing = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, text: `e${i}` }));
  renderEditor(existing, { pageSize: 10 });
  expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument();

  const ai = Array.from({ length: 12 }, (_, i) => ({ _tempId: `t${i}`, text: `a${i}` }));
  render(
    <RowListEditor<Row> items={ai} onChange={jest.fn()}
      renderRow={(it) => <span>{it.text}</span>} pageSize={10} />,
  );
  // AI group is not paginated → all 12 shown, no second paginator added.
  expect(screen.getAllByText(/Page 1 of 2/)).toHaveLength(1);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest components/admin/ui/shared/__tests__/RowListEditor.groups.test.tsx`
Expected: FAIL — `data-row-list-existing` / `data-row-list-ai` / "AI drafted" not found; the markerless-add test fails because the internal add stamps `_tempId`; the `_tempId` row currently renders in the solid card.

- [ ] **Step 3: Implement the three-group split**

In `components/admin/ui/shared/RowListEditor.tsx`, replace the two-way classification + cards with a three-way one.

3a. Add a `Sparkles` import (gold-group marker icon) to the lucide import on line 31:
```tsx
import { ChevronDown, ChevronUp, Plus, Sparkles, Trash2 } from "lucide-react";
```

3b. Replace the classification block (`isEstablishedRow` + the `newItems/existingItems` partition, currently `:217-254`) with a three-group partition:
```tsx
  // Three display groups, decided purely by markers (cosmetic — deriveOpsQueue
  // classifies saves by `id` only and ignores `_tempId`):
  //   id        → existing  (solid card; the ONLY group that paginates)
  //   _tempId   → AI-drafted (gold dashed "AI drafted")
  //   neither   → manual    (blue dashed "New (unsaved)")
  const rowGroup = (item: T): "existing" | "ai" | "manual" => {
    const r = item as unknown as { id?: unknown; _tempId?: unknown };
    if (typeof r?.id === "string") return "existing";
    if (typeof r?._tempId === "string") return "ai";
    return "manual";
  };
  const existingItems: T[] = [];
  const aiItems: T[] = [];
  const manualItems: T[] = [];
  const existingIdxMap: number[] = [];
  const aiIdxMap: number[] = [];
  const manualIdxMap: number[] = [];
  items.forEach((item, idx) => {
    const g = rowGroup(item);
    if (g === "existing") { existingItems.push(item); existingIdxMap.push(idx); }
    else if (g === "ai") { aiItems.push(item); aiIdxMap.push(idx); }
    else { manualItems.push(item); manualIdxMap.push(idx); }
  });
  const hasExistingRows = existingItems.length > 0;
  const hasManualRows = manualItems.length > 0;
  const hasAiRows = aiItems.length > 0;
  const showEmptyCard = !showDraftCard && !hasExistingRows && !hasManualRows && !hasAiRows;
```

3c. Update the scroll-into-view effect (currently keyed on `newItems.length`, `:244-254`) to track manual additions:
```tsx
  const rootRef = React.useRef<HTMLDivElement>(null);
  const prevManualCount = React.useRef(manualItems.length);
  React.useEffect(() => {
    if (manualItems.length > prevManualCount.current) {
      const all = rootRef.current?.querySelectorAll<HTMLElement>('[data-row-new]');
      scrollRowIntoView(all && all.length ? all[all.length - 1] : null);
    }
    prevManualCount.current = manualItems.length;
  }, [manualItems.length]);
```

3d. Update pagination to read the existing group (rename the `paginatedItems`/`paginatedIdxMap` source, `:258-259`):
```tsx
  const paginatedItems = existingItems;
  const paginatedIdxMap = existingIdxMap;
```

3e. Extract a single dashed-group renderer so manual (blue) and AI (gold) share one code path. Replace the `newRowsCard` definition (`:275-334`) with a helper + two instances:
```tsx
  // Shared dashed-group renderer (blue "New (unsaved)" for manual rows, gold
  // "AI drafted" for _tempId rows). Identical chrome; only color + label differ.
  const renderDashedGroup = (
    groupItems: T[],
    idxMap: number[],
    opts: {
      tone: "manual" | "ai";
      listAttr: "data-row-list-new" | "data-row-list-ai";
      heading: string;
    },
  ) => {
    if (groupItems.length === 0) return null;
    const tone =
      opts.tone === "ai"
        ? { border: "border-dld-gold2/50", head: "bg-dld-gold2/10 text-dld-gold2", chip: "bg-dld-gold2/15 text-dld-gold2" }
        : { border: "border-primary/40", head: "bg-primary/5 text-primary", chip: "bg-primary/10 text-primary" };
    return (
      <div {...{ [opts.listAttr]: "" }} className={`rounded-xl border-2 border-dashed ${tone.border} bg-card overflow-hidden divide-y`}>
        <div className={`px-5 py-2 ${tone.head} text-[11px] font-semibold uppercase tracking-wide flex items-center gap-1.5`}>
          {opts.tone === "ai" && <Sparkles className="h-3 w-3" />}
          {opts.heading}
        </div>
        {groupItems.map((item, sliceIdx) => {
          const idx = idxMap[sliceIdx];
          const key = getKey ? getKey(item, idx) : (defaultRowKey(item, idx) ?? `${opts.tone}-${idx}`);
          const isDeleted = !!(item as { _deleted?: boolean })._deleted;
          const rowErrors = isDeleted ? null : errorsFor(item);
          return (
            <div
              key={key}
              data-row-new={opts.tone === "manual" || undefined}
              className={`group relative isolate flex items-start gap-4 px-5 py-4${isDeleted ? " opacity-50" : ""}${rowErrors ? " ring-1 ring-inset ring-destructive/50" : ""}`}
            >
              {isDeleted && <div className="pointer-events-none absolute inset-0 rounded bg-black/40 z-10" />}
              <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone.chip} text-[11px] font-semibold tabular-nums mt-0.5`}>
                {opts.tone === "ai" ? <Sparkles className="h-3 w-3" /> : "+"}
              </div>
              <div className="flex-1 min-w-0">
                {!isDeleted && (
                  <FieldErrorProvider errors={rowErrors ?? {}}>
                    {renderRow(item, idx, (next) => replaceAt(idx, next))}
                  </FieldErrorProvider>
                )}
              </div>
              <div className="flex flex-col items-center gap-0.5 shrink-0 relative z-20">
                {isDeleted ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => restore(idx)} disabled={disabled} className="h-7 px-2 rounded-md text-xs">Restore</Button>
                ) : (
                  <Button type="button" size="sm" variant="ghost" onClick={() => remove(idx)} disabled={disabled} className="h-7 w-7 p-0 rounded-md text-destructive hover:text-destructive hover:bg-destructive/10" title="Delete row">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };
  const manualRowsCard = renderDashedGroup(manualItems, manualIdxMap, { tone: "manual", listAttr: "data-row-list-new", heading: "New (unsaved)" });
  const aiRowsCard = renderDashedGroup(aiItems, aiIdxMap, { tone: "ai", listAttr: "data-row-list-ai", heading: "AI drafted" });
```

3f. In the returned JSX (`:336-501`):
  - Add `data-testid="row-list-shell"` and `data-row-list-existing` to the **solid card** wrapper `<div className="rounded-xl border bg-card overflow-hidden divide-y">` (currently `:350`), and gate it on `(showDraftCard || hasExistingRows)` (unchanged). Wrap the whole return root `<div className="space-y-3" ref={rootRef}>` to also carry `data-testid="row-list-shell"`.
  - The solid card's inner row map iterates **existing rows only** (it already iterates `visibleItems` = existing page slice). Remove the now-dead `data-row-new={!isEstablishedRow(item) ...}` attribute from the solid-card row (existing rows are never "new").
  - Replace the single `{newRowsCard}` line (`:487`) with the two new cards, in order existing → manual → AI:
```tsx
      {manualRowsCard}
      {aiRowsCard}
```

3g. Make the internal Add button markerless — change `:493`:
```tsx
          onClick={() => onChange([...items, onAddRow()])}
```
  Remove the now-unused `makeTempId` import (line 33) **only if** no other reference remains in this file (it does not after this change).

- [ ] **Step 4: Run the new test to verify it passes**

Run: `npx jest components/admin/ui/shared/__tests__/RowListEditor.groups.test.tsx`
Expected: PASS (all 6 cases).

- [ ] **Step 5: Run the existing RowListEditor + seeding suites**

Run: `npx jest components/admin/ui/shared/__tests__/RowListEditor.softdelete.test.tsx components/admin/seeding/__tests__/reviewSave.batched.test.tsx`
Expected: PASS. `softdelete` is unaffected (delete/restore by `getByTitle`/`getByRole` resolve in any group). If `reviewSave.batched` fails, it is a **comment**-only staleness at ~`:349` ("generated rows carry _tempId and count as established"); update that comment to "generated rows carry `_tempId` → the gold 'AI drafted' group; footer-added rows stay markerless → the blue 'New (unsaved)' group." Do not change assertions.

- [ ] **Step 6: Typecheck + broad app suite + lint**

Run: `npx tsc --noEmit && npx jest components/admin hooks/queries services/admin services/seeding && npx next lint components/admin/ui/shared/RowListEditor.tsx`
Expected: PASS (the documented `seed.save.test.ts` failure may still appear — ignore it).

- [ ] **Step 7: Commit + push**

```bash
git add components/admin/ui/shared/RowListEditor.tsx components/admin/ui/shared/__tests__/RowListEditor.groups.test.tsx components/admin/seeding/__tests__/reviewSave.batched.test.tsx
git commit -m "feat(admin): RowListEditor three-group split (existing/manual/AI-drafted) + markerless add"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 2: Remove the legacy `components/admin/RowListEditor.tsx` (migrate consumers safely)

**Files:**
- Create: `utils/admin/stripDeletedRows.ts`
- Test (new): `utils/admin/__tests__/stripDeletedRows.test.ts`
- Modify (import swap): `components/admin/seedNomination/reviews/CatalystsReview.tsx`, `TopicsQuestionsReview.tsx`, `SeedCommentsReview.tsx`, `UpdatesReview.tsx`, `EmbeddedMediaReview.tsx`
- Modify (save handlers — strip `_deleted`): `components/admin/SeedNominationModal/SeedNominationModal.tsx`, `components/nomination/NominationCatalystsSection.tsx`, `components/nomination/ShapeDiscussionSection.tsx`, `components/nomination/NominationUpdatesSection.tsx`, `components/nomination/NominationEmbeddedMediaSection.tsx`
- Delete: `components/admin/RowListEditor.tsx`

**Interfaces:**
- Consumes: shared `RowListEditor` (Task 1) with soft-delete + grouping; `showOrderControls?: boolean`.
- Produces: `stripDeletedRows<T extends { _deleted?: boolean }>(rows: T[]): T[]` — drops soft-deleted rows before persisting.

### Context (the risk this task neutralizes)

The legacy editor **hard-deletes** (filters the row out); the shared editor **soft-deletes** (keeps the row with `_deleted: true` so it can be restored). Every legacy consumer's save handler maps its draft array straight to the API payload **without stripping `_deleted`** — so after the import swap, a deleted row would be persisted. We add `stripDeletedRows` at each save site. Embedded media's carousel position is read from `order` (`NominationEmbeddedMediaSection.tsx:260,85`), and the legacy editor always showed up/down; the shared editor defaults them off — so `EmbeddedMediaReview` must opt into `showOrderControls`. `WTMReview.tsx` does **not** use `RowListEditor` (it is a textarea) — leave it untouched. The 5 review components all pass `onAddRow`, which after Task 1 emits markerless rows (matching legacy behavior).

- [ ] **Step 1: Write the failing test** — `utils/admin/__tests__/stripDeletedRows.test.ts`

```ts
import { stripDeletedRows } from "../stripDeletedRows";

test("drops rows marked _deleted, keeps the rest in order", () => {
  const rows = [{ id: "a" }, { id: "b", _deleted: true }, { _tempId: "t", text: "new" }];
  expect(stripDeletedRows(rows)).toEqual([{ id: "a" }, { _tempId: "t", text: "new" }]);
});

test("returns a new array and never mutates the input", () => {
  const rows = [{ id: "a", _deleted: true }];
  const out = stripDeletedRows(rows);
  expect(out).toEqual([]);
  expect(rows).toHaveLength(1);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest utils/admin/__tests__/stripDeletedRows.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the helper** — `utils/admin/stripDeletedRows.ts`

```ts
// utils/admin/stripDeletedRows.ts
//
// The shared RowListEditor soft-deletes (keeps the row with `_deleted: true`
// so it stays restorable). Legacy save handlers map their draft array straight
// to the API payload, so they MUST drop soft-deleted rows before persisting —
// otherwise a row the admin deleted would be saved. Pure; never mutates input.
export function stripDeletedRows<T extends { _deleted?: boolean }>(rows: T[]): T[] {
  return rows.filter((r) => !r?._deleted);
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx jest utils/admin/__tests__/stripDeletedRows.test.ts`
Expected: PASS.

- [ ] **Step 5: Swap the import in the 5 legacy review components**

In each of `CatalystsReview.tsx`, `TopicsQuestionsReview.tsx`, `SeedCommentsReview.tsx`, `UpdatesReview.tsx`, `EmbeddedMediaReview.tsx` (all under `components/admin/seedNomination/reviews/`), change the import:
```tsx
// before:
import { RowListEditor } from "@/components/admin/RowListEditor";
// after:
import { RowListEditor } from "@/components/admin/ui/shared/RowListEditor";
```
In `EmbeddedMediaReview.tsx` only, add `showOrderControls` to the `<RowListEditor ... />` usage (line ~29) to preserve carousel reordering:
```tsx
      showOrderControls
```

- [ ] **Step 6: Strip `_deleted` at every save site**

Add the import `import { stripDeletedRows } from "@/utils/admin/stripDeletedRows";` to each file below, then wrap the rows.

6a. `components/admin/SeedNominationModal/SeedNominationModal.tsx` — in `applySectionBody` (the non-WTM branch, ~`:303-310`), change the returned `rows` to stripped:
```tsx
  const rows = stripDeletedRows(
    sec.id === "topics_questions" ? topicsDraft :
    sec.id === "seed_comments"    ? commentsDraft :
    sec.id === "updates"          ? updatesDraft :
    sec.id === "catalysts"        ? catalystsDraft :
    sec.id === "embedded_media"   ? mediaDraft :
    [],
  );
  if (rows.length === 0) return null;
```

6b. `components/nomination/NominationCatalystsSection.tsx` (~`:684`):
```tsx
  const rows: CatalystRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
```

6c. `components/nomination/ShapeDiscussionSection.tsx` (~`:878`):
```tsx
  const rows: TopicQuestionRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
```

6d. `components/nomination/NominationUpdatesSection.tsx` (~`:300`):
```tsx
  const rows: UpdateRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
```

6e. `components/nomination/NominationEmbeddedMediaSection.tsx` — **both** `onSave` handlers (~`:535` and ~`:825`):
```tsx
  const rows: EmbeddedMediaRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
```

- [ ] **Step 7: Delete the legacy file + confirm no importers remain**

```bash
git rm components/admin/RowListEditor.tsx
grep -rn "@/components/admin/RowListEditor\"" --include="*.ts" --include="*.tsx" . | grep -v node_modules
```
Expected: the grep prints **nothing** (all importers migrated).

- [ ] **Step 8: Typecheck + suites + lint**

Run: `npx tsc --noEmit && npx jest components/admin hooks/queries services/admin services/seeding utils/admin && npx next lint components/admin/seedNomination/reviews components/admin/SeedNominationModal/SeedNominationModal.tsx components/nomination/NominationCatalystsSection.tsx components/nomination/ShapeDiscussionSection.tsx components/nomination/NominationUpdatesSection.tsx components/nomination/NominationEmbeddedMediaSection.tsx`
Expected: PASS (ignore the documented `seed.save.test.ts`).

- [ ] **Step 9: Commit + push**

```bash
git add -A
git commit -m "refactor(admin): delete legacy RowListEditor; migrate seedNomination reviews to shared editor + strip soft-deleted rows on save"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 3: Extract `SectionEditorCard` (one card, both flows)

**Files:**
- Create: `components/admin/ui/shared/SectionEditorCard.tsx`
- Test (new): `components/admin/ui/shared/__tests__/SectionEditorCard.test.tsx`
- Modify: `components/admin/manage/ManageModal/ManageModal.tsx` (adopt the card; drop duplicated JSX; **remove the inline title/subtitle `EditableHeading`** — title becomes `section.label`)
- Modify: `components/admin/seeding/steps/ReviewStep.tsx` (adopt the card; drop duplicated JSX)

**Interfaces:**
- Consumes: `SectionCardReview` (`components/admin/ui/primitives/SectionCard.Review`), `SectionBody` (`components/admin/ui/primitives/SectionBody`), `PasteFromLLMPopover` (renamed in Task 4 — extract against the **current** name, Task 4 renames after), `Button`/`Switch`/`Label`, `ManageSection`/`ModalContext` from `components/admin/manage/types`.
- Produces: `SectionEditorCard` — a **pure renderer** (no internal data fetching, no seed props). Prop interface (active scope only):

```tsx
export interface SectionEditorCardProps {
  section: ManageSection;                 // provides label, review, ai?.promptKey, save.attributable
  value: string;                          // accordion id (section.id)
  items: unknown[];                       // current draft rows for this section
  onChange: (next: unknown[]) => void;    // replace this section's draft
  disabled?: boolean;                     // saving / generation-failed
  status?: React.ReactNode;               // status badge (flow-specific, built by caller)
  errors?: string[];                      // per-row zod errors
  failure?: { message: string; clipboardText: string };
  attributable?: boolean;                 // section.save.attributable
  postAsDlogos?: boolean;                 // attribution toggle state
  onPostAsDlogosChange?: (v: boolean) => void;
  promptStored?: { system_prompt?: string | null; user_prompt?: string | null }; // active prompt for paste popover
  promptsLoading?: boolean;
  ctx: ModalContext;
  onApplyPastedRows: (rows: unknown[]) => void; // caller decides append vs replace (singleItem)
  // Body phase is derived by the caller (loading/error differ per flow):
  phase: "loading" | "error" | "ready";
  errorMessage?: string | null;
}
```

### Context

The card JSX is ~90% duplicated between `ManageModal.tsx:407-508` and `ReviewStep.tsx:141-231`: a `SectionCardReview` wrapper (title/status/errors/failure/footerRight), an `addActions` row (`FooterActions` + per-section add buttons + `PasteFromLLMPopover`), and a `SectionBody` wrapping `<section.review.Component/>`. We extract it. Per spec §A/§E the card title is the plain `section.label` (**not** editable) — adopting this card in `ManageModal` therefore removes the inline `EditableHeading` title+subtitle (`ManageModal.tsx:395-401,487-494`); title editing returns on the layout card's pencil in PR2 Task 8. The setters `setSectionTitle`/`setSectionSubtitle` (`useManageDrafts.ts`) stay exported (unused until Task 8) — do not delete them.

- [ ] **Step 1: Write the failing test** — `components/admin/ui/shared/__tests__/SectionEditorCard.test.tsx`

```tsx
import React from "react";
import { render, screen } from "@testing-library/react";
import { SectionEditorCard } from "../SectionEditorCard";
import type { ManageSection, ModalContext } from "@/components/admin/manage/types";

const ctx: ModalContext = { podcast_id: "p1", podcast_name: "Pod" };

function makeSection(over: Partial<ManageSection> = {}): ManageSection {
  return {
    id: "catalysts",
    label: "Key Catalysts",
    surface: "nomination",
    save: { target: "catalysts", attributable: true, buildPayload: () => null },
    review: {
      Component: ({ items }: { items: unknown[] }) => <div data-testid="review-body">{items.length} rows</div>,
      addActions: [{ label: "Add catalyst", apply: (cur) => [...cur, {}] }],
    },
    ...over,
  } as ManageSection;
}

test("renders the section label as a plain (non-editable) title", () => {
  render(
    <SectionEditorCard section={makeSection()} value="catalysts" items={[]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
  );
  expect(screen.getByText("Key Catalysts")).toBeInTheDocument();
  // No editable title input:
  expect(screen.queryByRole("textbox", { name: /title|heading/i })).not.toBeInTheDocument();
});

test("renders the add-action button and the review body when ready", () => {
  render(
    <SectionEditorCard section={makeSection()} value="catalysts" items={[{}, {}]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
  );
  expect(screen.getByRole("button", { name: "Add catalyst" })).toBeInTheDocument();
  expect(screen.getByTestId("review-body")).toHaveTextContent("2 rows");
});

test("shows the 'Post as @dlogosxyz' toggle only when attributable", () => {
  render(
    <SectionEditorCard section={makeSection()} value="catalysts" items={[]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready"
      attributable postAsDlogos onPostAsDlogosChange={jest.fn()} />,
  );
  expect(screen.getByText(/Post as @dlogosxyz/i)).toBeInTheDocument();
});

test("shows the Paste-from popover only when the section has an AI prompt key", () => {
  const withAi = makeSection({ ai: { promptKey: "nomination.catalysts", variables: () => ({}) } });
  render(
    <SectionEditorCard section={withAi} value="catalysts" items={[]} onChange={jest.fn()}
      ctx={ctx} onApplyPastedRows={jest.fn()} phase="ready" />,
  );
  expect(screen.getByRole("button", { name: /paste from/i })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest components/admin/ui/shared/__tests__/SectionEditorCard.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `SectionEditorCard`** — `components/admin/ui/shared/SectionEditorCard.tsx`

Build it from the duplicated JSX (use `ManageModal.tsx:407-508` and `ReviewStep.tsx:141-231` as the reference). Key requirements:
- Wrap in `<SectionCardReview value={value} title={section.label} status={status} errors={errors} failure={failure} disabled={disabled} addActions={...} footerRight={...}>`.
- `addActions` = `[...(FooterActions ? [<section.review.FooterActions items={items} onChange={onChange} disabled={disabled}/>] : []), ...(section.review.addActions?.map(a => <Button key={a.label} variant="outline" size="sm" onClick={() => onChange(a.apply(items, ctx))} disabled={disabled} className="gap-1.5 h-7 text-xs"><Plus className="w-3 h-3"/>{a.label}</Button>) ?? []), ...(section.ai?.promptKey ? [<PasteFromLLMPopover key="__paste" sectionId={section.id} sectionLabel={section.label} promptKey={section.ai.promptKey} ctx={ctx} stored={promptStored} promptsLoading={promptsLoading} onApplyRows={onApplyPastedRows} disabled={disabled}/>] : [])]`.
- `footerRight` = when `attributable`: a `<Label>` + `<Switch checked={!!postAsDlogos} onCheckedChange={onPostAsDlogosChange} disabled={disabled}/>` reading "Post as @dlogosxyz" (copy verbatim from the current `ManageModal.tsx:470-479`).
- Body: `<SectionBody phase={phase} errorMessage={errorMessage}><section.review.Component items={items} onChange={onChange} disabled={disabled} hideInternalAdd={!!section.review.addActions} rowSchema={section.review.rowSchema} {...section.review.props}/></SectionBody>`.
- **Pure renderer:** no `useState`/data hooks; everything comes from props. Leave the §D seed footer slots out entirely (deferred).

- [ ] **Step 4: Run it to verify it passes**

Run: `npx jest components/admin/ui/shared/__tests__/SectionEditorCard.test.tsx`
Expected: PASS (4 cases).

- [ ] **Step 5: Adopt in `ReviewStep.tsx`**

Replace the per-section card block (`:141-231`) with `<SectionEditorCard ... />`, mapping local state to props:
- `section={s}`, `value={s.id}`, `items={(drafts[s.id] ?? [])}`, `onChange={(next) => setDrafts((prev) => ({ ...prev, [s.id]: next }))}`.
- `disabled={isSaving}`, and pass `phase` exactly as today: `state.kind === 'ready' ? 'ready' : genErr ? 'error' : 'loading'`; `errorMessage={genErr ? describeSeedError(genErr.message, genErr.detail) : undefined}`.
- `status={statusNode}` (keep the existing time/tokens/saved badge build above the card), `errors={zodErrors}`, `failure={failure}`.
- `attributable={s.save.attributable}`, `postAsDlogos={postAsDlogos[s.id]}`, `onPostAsDlogosChange={(v) => setPostAsDlogos((p) => ({ ...p, [s.id]: v }))}`.
- `promptStored={storedPrompts[s.ai?.promptKey ?? ""]}`, `promptsLoading={promptsLoading}`, `ctx={context}`.
- `onApplyPastedRows={(rows) => setDrafts((prev) => ({ ...prev, [s.id]: s.review.singleItem ? rows : [...(prev[s.id] ?? []), ...rows] }))}`.
- Keep `handleFooterAdd` working by routing add through `onChange` (the card calls `a.apply(items, ctx)` then `onChange`). Remove the now-dead inline `addActions`/`SectionBody`/`PasteFromLLMPopover` imports if unused.

- [ ] **Step 6: Adopt in `ManageModal.tsx` (and remove inline heading editing)**

Replace the per-section card block (`:407-508`) with `<SectionEditorCard ... />`:
- `section={s}`, `value={s.id}`, `items={(drafts[s.id] ?? [])}`, `onChange={(next) => setSectionDraft(s.id, next)}`.
- `disabled={saves.isSaving}`; `phase={ps.loading ? 'loading' : ps.error ? 'error' : 'ready'}`, `errorMessage={ps.error}`.
- `status={statusNode}`, `errors={sectionErrors}`, `failure={failure}`.
- `attributable={s.save.attributable}`, `postAsDlogos={postAsDlogos[s.id]}`, `onPostAsDlogosChange={(v) => setPostAsDlogos((p) => ({ ...p, [s.id]: v }))}`.
- `promptStored={storedPrompts[s.ai?.promptKey ?? ""]}`, `promptsLoading={promptsLoading}`, `ctx={context}`.
- `onApplyPastedRows={(rows) => setSectionDraft(s.id, s.review.singleItem ? rows : [...(drafts[s.id] ?? []), ...rows])}`.
- **Delete** the inline title `EditableHeading` (`:395-401`) and the body subtitle `EditableHeading` (`:487-494`) and their `manifestEntry`/`pageConfigId`/`sectionOverride`/`cardTitle` plumbing **for the card title** — the card now shows `s.label`. **Keep** `setSectionTitle`/`setSectionSubtitle` in `useManageDrafts` (Task 8 rewires them to the layout pencil). Remove the now-unused `EditableHeading` import **only if** nothing else in the file uses it.

- [ ] **Step 7: Typecheck + suites + lint**

Run: `npx tsc --noEmit && npx jest components/admin hooks/queries services/admin services/seeding && npx next lint components/admin/ui/shared/SectionEditorCard.tsx components/admin/manage/ManageModal/ManageModal.tsx components/admin/seeding/steps/ReviewStep.tsx`
Expected: PASS (ignore the documented `seed.save.test.ts`). If a `ManageModal`/`ReviewStep` component test asserted on the old inline-title DOM, update it to expect `s.label`.

- [ ] **Step 8: Commit + push**

```bash
git add components/admin/ui/shared/SectionEditorCard.tsx components/admin/ui/shared/__tests__/SectionEditorCard.test.tsx components/admin/manage/ManageModal/ManageModal.tsx components/admin/seeding/steps/ReviewStep.tsx
git commit -m "refactor(admin): extract shared SectionEditorCard; adopt in ManageModal + ReviewStep (card title = section.label)"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 4: Rename `PasteFromLLMPopover` → `PasteFromAIPopover` ("Paste from AI")

**Files:**
- Rename + edit: `components/admin/sections/PasteFromLLMPopover.tsx` → `components/admin/sections/PasteFromAIPopover.tsx`
- Modify (imports + usage): `components/admin/ui/shared/SectionEditorCard.tsx` (from Task 3), and any remaining importer (`ManageModal.tsx`/`ReviewStep.tsx` if they still import it directly — they should not after Task 3)
- Modify (comment reference): `components/admin/manage/fields/CategoryChipsField.tsx`

**Interfaces:**
- Produces: `PasteFromAIPopover` (same props as before) and user-facing copy "Paste from AI".

- [ ] **Step 1: Rename the file + symbol**

```bash
git mv components/admin/sections/PasteFromLLMPopover.tsx components/admin/sections/PasteFromAIPopover.tsx
```
In the file, rename the exported component `PasteFromLLMPopover` → `PasteFromAIPopover` and its props interface `PasteFromLLMPopoverProps` → `PasteFromAIPopoverProps`. Update the user-facing trigger/label copy from "Paste from LLM" → **"Paste from AI"** (search the file for "LLM" and "Paste from").

- [ ] **Step 2: Update importers**

```bash
grep -rln "PasteFromLLMPopover" --include="*.ts" --include="*.tsx" . | grep -v node_modules
```
For each hit, change `import { PasteFromLLMPopover } from "@/components/admin/sections/PasteFromLLMPopover"` → `import { PasteFromAIPopover } from "@/components/admin/sections/PasteFromAIPopover"` and the JSX usage `<PasteFromLLMPopover` → `<PasteFromAIPopover`. Update the comment in `CategoryChipsField.tsx` ("Matches the PasteFromLLMPopover pattern." → "…PasteFromAIPopover pattern.").

- [ ] **Step 3: Confirm no stale references**

```bash
grep -rn "PasteFromLLM\|Paste from LLM" --include="*.ts" --include="*.tsx" . | grep -v node_modules
```
Expected: nothing.

- [ ] **Step 4: Typecheck + suites + lint**

Run: `npx tsc --noEmit && npx jest components/admin && npx next lint components/admin/sections/PasteFromAIPopover.tsx components/admin/ui/shared/SectionEditorCard.tsx`
Expected: PASS. If `SectionEditorCard.test.tsx`'s `/paste from/i` query relied on old copy, it still matches "Paste from AI".

- [ ] **Step 5: Commit + push**

```bash
git add -A
git commit -m "refactor(admin): rename PasteFromLLMPopover -> PasteFromAIPopover (Paste from AI)"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 5: PR1 docs — update architecture doc + tech-debt

**Files:**
- Modify: `docs/features/admin-ops/architecture.md`
- Modify: `docs/tech-debt.md`

- [ ] **Step 1: Update `admin-ops-modal.md`**

In the "Core Components" section, document: (a) `SectionEditorCard` is the single section-card renderer for both Manage + Review; (b) `RowListEditor` now splits rows into three display groups by marker (existing solid+paginated / manual blue "New (unsaved)" / AI-drafted gold "AI drafted"), the internal add is markerless, and the gold group is fed by `_tempId` rows (today: the seed wizard's bulk Generate). In "Save-correctness Invariants" note that grouping is cosmetic — `deriveOpsQueue` classifies by `id` and ignores `_tempId`; soft-deleted rows must be stripped before persisting in legacy save paths (now via `stripDeletedRows`). Remove any reference to the legacy `components/admin/RowListEditor.tsx`.

- [ ] **Step 2: Log deferred items in `docs/tech-debt.md`**

Add entries: (a) spec §D per-section "Seed with AI" deferred to its own spec; (b) legacy `SeedNominationModal` + `Nomination*Section` inline editors now render the shared `RowListEditor` (soft-delete UX + grouping) and are slated for retirement; (c) `reconcileQueue` in `ManualEditModal` still depends on `_tempId`-stamped adds (it has its own `makeTempId`, unaffected by Task 1).

- [ ] **Step 3: Commit + push**

```bash
git add docs/features/admin-ops/architecture.md docs/tech-debt.md
git commit -m "docs(admin): document SectionEditorCard + three-group RowListEditor consolidation (PR1)"
git push dLogos feature/podcast-seeding-manage
```

---

# PR2 — Shared layout card + titles

## Task 6: `PageLayoutEditor` — per-row pencil toggle for title/subtitle

**Files:**
- Modify: `components/admin/ui/shared/PageLayoutEditor.tsx`
- Test (new): `components/admin/ui/shared/__tests__/PageLayoutEditor.pencil.test.tsx`

**Interfaces:**
- Consumes: `EditableHeading` (`components/admin/manage/ManageModal/EditableHeading`), `Reorder` (framer-motion), `Pencil` (lucide).
- Produces: with `editableHeadings`, each row shows its label + a **pencil** button (title `Edit heading`); the row is collapsed by default. Clicking the pencil expands the row → the label becomes a title `EditableHeading` input and a subtitle `EditableHeading` appears **below**; clicking again collapses. New optional props for placeholders: `titlePlaceholderOf?: (row) => string` (defaults to `labelFor`), `subtitlePlaceholderOf?: (row) => string` (defaults to "Add a subtitle…").

### Context

`PageLayoutEditor` currently renders **always-on** title/subtitle `EditableHeading` inputs when `editableHeadings` is true (`PageLayoutEditor.tsx:189-206`). The spec §E refines this to a per-row pencil-driven "expanded" state. The flag stays named `editableHeadings`; we add per-row expand state.

- [ ] **Step 1: Write the failing test** — `components/admin/ui/shared/__tests__/PageLayoutEditor.pencil.test.tsx`

```tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PageLayoutEditor } from "../PageLayoutEditor";

type Row = { id: string; visible: boolean; title?: string; subtitle?: string };
const rows: Row[] = [{ id: "a", visible: true, title: "Custom A" }];

function setup(onTitleChange = jest.fn(), onSubtitleChange = jest.fn()) {
  render(
    <PageLayoutEditor<Row>
      rows={rows}
      labelFor={(r) => `Label ${r.id}`}
      onReorder={jest.fn()}
      onToggle={jest.fn()}
      hidden={false}
      onHiddenChange={jest.fn()}
      editableHeadings
      titleOf={(r) => r.title}
      subtitleOf={(r) => r.subtitle}
      onTitleChange={onTitleChange}
      onSubtitleChange={onSubtitleChange}
    />,
  );
  return { onTitleChange, onSubtitleChange };
}

test("collapsed by default: shows the label, no title/subtitle inputs", () => {
  setup();
  expect(screen.getByText("Label a")).toBeInTheDocument();
  expect(screen.queryByDisplayValue("Custom A")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /edit heading/i })).toBeInTheDocument();
});

test("clicking the pencil reveals the title input and a subtitle input", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: /edit heading/i }));
  expect(screen.getByDisplayValue("Custom A")).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/add a subtitle/i)).toBeInTheDocument();
});

test("clicking the pencil again collapses back to the label", () => {
  setup();
  const pencil = screen.getByRole("button", { name: /edit heading/i });
  fireEvent.click(pencil);
  fireEvent.click(pencil);
  expect(screen.queryByDisplayValue("Custom A")).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest components/admin/ui/shared/__tests__/PageLayoutEditor.pencil.test.tsx`
Expected: FAIL — no pencil button; inputs render always-on (so `queryByDisplayValue("Custom A")` is present when it should be absent).

- [ ] **Step 3: Implement the pencil toggle**

In `PageLayoutEditor.tsx`:
- Add `Pencil` to the lucide import.
- Add the two optional props to the interface: `titlePlaceholderOf?: (row: R) => string;` and `subtitlePlaceholderOf?: (row: R) => string;`.
- Add expand state in the component body: `const [expanded, setExpanded] = React.useState<Set<string>>(new Set());` with a toggle `const toggleExpand = (id: string) => setExpanded((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });`.
- In the row render (`:186-220`), when `editableHeadings`:
  - Collapsed (default): render `<span>{labelFor(row)}</span>` + a ghost icon `<Button type="button" variant="ghost" size="sm" className="h-6 w-6 p-0" title="Edit heading" aria-label="Edit heading" onClick={() => toggleExpand(row.id)} disabled={disabled}><Pencil className="h-3.5 w-3.5"/></Button>`.
  - Expanded (`expanded.has(row.id)`): render the title `EditableHeading` (value `titleOf?.(row)`, placeholder `titlePlaceholderOf?.(row) ?? labelFor(row)`, `onChange={(v) => onTitleChange?.(row.id, v)}`) and, below it, the subtitle `EditableHeading` (`multiline`, value `subtitleOf?.(row)`, placeholder `subtitlePlaceholderOf?.(row) ?? "Add a subtitle…"`, `onChange={(v) => onSubtitleChange?.(row.id, v)}`), plus the same pencil button to collapse.
- When `editableHeadings` is false, behavior is unchanged (plain label).

- [ ] **Step 4: Run it to verify it passes**

Run: `npx jest components/admin/ui/shared/__tests__/PageLayoutEditor.pencil.test.tsx`
Expected: PASS (3 cases).

- [ ] **Step 5: Typecheck + lint + suite**

Run: `npx tsc --noEmit && npx jest components/admin && npx next lint components/admin/ui/shared/PageLayoutEditor.tsx`
Expected: PASS. (Podcast's `PodcastLayoutReview` already passes `editableHeadings` — it now gets the pencil UX automatically; its existing tests, if any, should still pass since edits still flow through `onTitleChange`/`onSubtitleChange`.)

- [ ] **Step 6: Commit + push**

```bash
git add components/admin/ui/shared/PageLayoutEditor.tsx components/admin/ui/shared/__tests__/PageLayoutEditor.pencil.test.tsx
git commit -m "feat(admin): PageLayoutEditor per-row pencil toggle for title/subtitle editing"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 7: One shared `PageLayoutCard` (surface-parameterized)

**Files:**
- Create: `components/admin/ui/shared/PageLayoutCard.tsx`
- Test (new): `components/admin/ui/shared/__tests__/PageLayoutCard.test.tsx`

**Interfaces:**
- Consumes: `PageLayoutEditor` (Task 6), `SectionCardReview` or the existing card chrome used by `PodcastLayoutReview`/nomination `PageLayoutCard` (reuse whichever wrapper both currently share; prefer a plain bordered card to avoid coupling to a flow shell).
- Produces: `PageLayoutCard<R extends { id: string; visible: boolean }>` driven by a single props object (the "surface config"):

```tsx
export interface PageLayoutCardProps<R extends { id: string; visible: boolean }> {
  rows: R[];
  hidden: boolean;
  disabled?: boolean;
  errors?: string[];
  labelFor: (row: R) => string;
  titleOf?: (row: R) => string | undefined;
  subtitleOf?: (row: R) => string | undefined;
  titlePlaceholderOf?: (row: R) => string;
  subtitlePlaceholderOf?: (row: R) => string;
  onReorder: (rows: R[]) => void;
  onToggle: (id: string, visible: boolean) => void;
  onTitleChange: (id: string, value: string | null) => void;
  onSubtitleChange: (id: string, value: string | null) => void;
  onHiddenChange: (hidden: boolean) => void;
  onResetOrder?: () => void;
  onResetVisibility?: () => void;
  onResetTitles?: () => void;
  sectionsTitle?: string;
  sectionsHint?: string;
  hidePageHint?: string;
  pinnedSlot?: React.ReactNode;  // nomination pinned rows + custom_title; podcast hero stats
  extraSlot?: React.ReactNode;   // podcast funding (pledge/boost)
}
```

### Context

`PageLayoutCard` is the shared card chrome (pinned slot + the reorderable `PageLayoutEditor` with `editableHeadings` on + the footer reset toolbar + extra slot). It centralizes everything both `PodcastLayoutReview.tsx` and nomination's `ManageModal/PageLayoutCard.tsx` wrap around `PageLayoutEditor` today. Storage stays per-surface (the adapters in Tasks 8/9 wire the `on*` callbacks).

- [ ] **Step 1: Write the failing test** — `components/admin/ui/shared/__tests__/PageLayoutCard.test.tsx`

```tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PageLayoutCard } from "../PageLayoutCard";

type Row = { id: string; visible: boolean; title?: string };
const rows: Row[] = [{ id: "a", visible: true }, { id: "b", visible: true }];

test("renders rows, pinned + extra slots, and the editable-heading pencil", () => {
  render(
    <PageLayoutCard<Row>
      rows={rows} hidden={false}
      labelFor={(r) => `Section ${r.id}`}
      titleOf={(r) => r.title}
      onReorder={jest.fn()} onToggle={jest.fn()}
      onTitleChange={jest.fn()} onSubtitleChange={jest.fn()} onHiddenChange={jest.fn()}
      pinnedSlot={<div>PINNED</div>} extraSlot={<div>EXTRA</div>}
    />,
  );
  expect(screen.getByText("Section a")).toBeInTheDocument();
  expect(screen.getByText("PINNED")).toBeInTheDocument();
  expect(screen.getByText("EXTRA")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /edit heading/i }).length).toBe(2);
});

test("title edits flow through onTitleChange with the row id", () => {
  const onTitleChange = jest.fn();
  render(
    <PageLayoutCard<Row>
      rows={[{ id: "a", visible: true, title: "T" }]} hidden={false}
      labelFor={(r) => `Section ${r.id}`} titleOf={(r) => r.title}
      onReorder={jest.fn()} onToggle={jest.fn()}
      onTitleChange={onTitleChange} onSubtitleChange={jest.fn()} onHiddenChange={jest.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /edit heading/i }));
  const input = screen.getByDisplayValue("T");
  fireEvent.change(input, { target: { value: "T2" } });
  fireEvent.blur(input);
  expect(onTitleChange).toHaveBeenCalledWith("a", "T2");
});

test("reset toolbar fires the reset callbacks when provided", () => {
  const onResetOrder = jest.fn();
  render(
    <PageLayoutCard<Row>
      rows={rows} hidden={false} labelFor={(r) => r.id}
      onReorder={jest.fn()} onToggle={jest.fn()}
      onTitleChange={jest.fn()} onSubtitleChange={jest.fn()} onHiddenChange={jest.fn()}
      onResetOrder={onResetOrder}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /reset order/i }));
  expect(onResetOrder).toHaveBeenCalled();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest components/admin/ui/shared/__tests__/PageLayoutCard.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `PageLayoutCard`**

Render: a bordered card containing (in order) the optional `pinnedSlot`, then `<PageLayoutEditor rows={rows} labelFor={labelFor} onReorder={onReorder} onToggle={onToggle} hidden={hidden} onHiddenChange={onHiddenChange} editableHeadings titleOf={titleOf} subtitleOf={subtitleOf} titlePlaceholderOf={titlePlaceholderOf} subtitlePlaceholderOf={subtitlePlaceholderOf} onTitleChange={onTitleChange} onSubtitleChange={onSubtitleChange} onResetOrder={onResetOrder} onResetVisibility={onResetVisibility} onResetTitles={onResetTitles} sectionsTitle={sectionsTitle} sectionsHint={sectionsHint} hidePageHint={hidePageHint} disabled={disabled}/>`, then the optional `extraSlot`, then any `errors` rendered as today. Keep it a pure renderer (no storage logic).

- [ ] **Step 4: Run it to verify it passes**

Run: `npx jest components/admin/ui/shared/__tests__/PageLayoutCard.test.tsx`
Expected: PASS (3 cases).

- [ ] **Step 5: Typecheck + lint**

Run: `npx tsc --noEmit && npx next lint components/admin/ui/shared/PageLayoutCard.tsx`
Expected: PASS.

- [ ] **Step 6: Commit + push**

```bash
git add components/admin/ui/shared/PageLayoutCard.tsx components/admin/ui/shared/__tests__/PageLayoutCard.test.tsx
git commit -m "feat(admin): shared surface-parameterized PageLayoutCard"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 8: Adopt `PageLayoutCard` in the podcast surface (+ fix reset title/subtitle loss)

**Files:**
- Modify: `components/admin/ui/shared/PodcastLayoutReview.tsx` (render `PageLayoutCard`; pass hero `pinnedSlot` + funding `extraSlot`; map `PodcastLayoutSection` via the surface adapter)
- Modify: `lib/podcast/sections.ts` (fix `resetPodcastSectionOrder` to preserve `title`/`subtitle`)
- Test (new): `lib/podcast/__tests__/sections.resetOrder.test.ts`

**Interfaces:**
- Consumes: `PageLayoutCard` (Task 7); `buildPodcastLayoutRows`, `resetPodcastSectionOrder`, `resetPodcastSectionVisibility`, `podcastSectionLabel` from `lib/podcast/sections.ts`; `PODCAST_SECTION_MANIFEST`.
- Produces: podcast layout editing via the shared card; `resetPodcastSectionOrder` preserves overrides.

### Context

`PodcastLayoutReview.tsx` currently wraps `PageLayoutEditor` directly with `editableHeadings` + hero-stats pinned group + funding extra group (`:75-152`). It moves to render `PageLayoutCard` with those as `pinnedSlot`/`extraSlot`. Bug to fix: `resetPodcastSectionOrder` (`lib/podcast/sections.ts:91-98`) rebuilds rows with only `id/visible/order`, **dropping** `title`/`subtitle`; `resetPodcastSectionVisibility` already preserves them via spread. Reset-titles must remain the only control that clears overrides.

- [ ] **Step 1: Write the failing test** — `lib/podcast/__tests__/sections.resetOrder.test.ts`

```ts
import { resetPodcastSectionOrder, type PodcastLayoutSection } from "@/lib/podcast/sections";

test("resetPodcastSectionOrder preserves title/subtitle overrides", () => {
  const sections: PodcastLayoutSection[] = [
    { id: "spotlight" as any, visible: true, order: 0, title: "My Featured", subtitle: "Sub" },
    { id: "latest_episodes" as any, visible: false, order: 1 },
  ];
  const out = resetPodcastSectionOrder(sections);
  const spotlight = out.find((s) => s.id === ("spotlight" as any))!;
  expect(spotlight.title).toBe("My Featured");
  expect(spotlight.subtitle).toBe("Sub");
  // visibility is preserved too:
  expect(out.find((s) => s.id === ("latest_episodes" as any))!.visible).toBe(false);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest lib/podcast/__tests__/sections.resetOrder.test.ts`
Expected: FAIL — `title`/`subtitle` are `undefined` (dropped by the current reset).

- [ ] **Step 3: Fix `resetPodcastSectionOrder`** in `lib/podcast/sections.ts`

```ts
export function resetPodcastSectionOrder(sections: PodcastLayoutSection[]): PodcastLayoutSection[] {
  const byId = new Map(sections.map((s) => [s.id, s]));
  return PODCAST_SECTION_MANIFEST.map((e, i) => {
    const prev = byId.get(e.id);
    return {
      id: e.id,
      visible: prev ? prev.visible : e.defaultVisible,
      order: i,
      ...(prev?.title ? { title: prev.title } : {}),
      ...(prev?.subtitle ? { subtitle: prev.subtitle } : {}),
    };
  });
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx jest lib/podcast/__tests__/sections.resetOrder.test.ts`
Expected: PASS.

- [ ] **Step 5: Render `PageLayoutCard` from `PodcastLayoutReview`**

In `PodcastLayoutReview.tsx`, replace the direct `PageLayoutEditor` usage (`:90-114`) with `<PageLayoutCard ... />`:
- `rows={sections}`, `hidden={value.hidden}`, `onHiddenChange={(h) => set({ hidden: h })}`.
- `labelFor={(r) => podcastSectionLabel(r.id)}`, `titleOf={(r) => r.title}`, `subtitleOf={(r) => r.subtitle}`, `titlePlaceholderOf={(r) => podcastSectionLabel(r.id)}`.
- `onReorder={setSections}`, `onToggle={toggleSection}`, `onTitleChange={setTitle}`, `onSubtitleChange={setSubtitle}`.
- `onResetOrder={() => setSections(resetPodcastSectionOrder(sections))}`, `onResetVisibility={() => setSections(resetPodcastSectionVisibility(sections))}`, `onResetTitles={resetTitles}`.
- `pinnedSlot={<the existing hero-stats LayoutGroup, :115-144>}`, `extraSlot={<the existing funding LayoutGroup, :145-152>}`.
Keep `setSections`/`setHero`/`set` and the schema unchanged.

- [ ] **Step 6: Typecheck + suites + lint**

Run: `npx tsc --noEmit && npx jest components/admin lib/podcast && npx next lint components/admin/ui/shared/PodcastLayoutReview.tsx lib/podcast/sections.ts`
Expected: PASS.

- [ ] **Step 7: Commit + push**

```bash
git add components/admin/ui/shared/PodcastLayoutReview.tsx lib/podcast/sections.ts lib/podcast/__tests__/sections.resetOrder.test.ts
git commit -m "feat(admin): podcast layout uses shared PageLayoutCard; preserve title/subtitle on reset-order"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 9: Adopt `PageLayoutCard` in the nomination surface (+ wire pencil to existing setters)

**Files:**
- Modify: `components/admin/manage/ManageModal/PageLayoutCard.tsx` (render the shared `PageLayoutCard`; keep nomination pinned-rows + activity-speed as `pinnedSlot`)
- Modify: `components/admin/manage/ManageModal/ManageModal.tsx` (pass title/subtitle edit handlers to the layout card via `useManageDrafts.setSectionTitle/setSectionSubtitle`)
- Reference (no behavior change): `components/admin/manage/ManageModal/useManageDrafts.ts` (`setSectionTitle`, `setSectionSubtitle`, `setLayoutRows` already preserve overrides)

**Interfaces:**
- Consumes: shared `PageLayoutCard` (Task 7); nomination `buildLayoutRows`/`NOMINATION_SECTION_MANIFEST`/`NominationPageSection` from `lib/nomination/sections.ts`; `setSectionTitle(pageConfigId, v)` / `setSectionSubtitle(pageConfigId, v)` from `useManageDrafts`.
- Produces: nomination layout title/subtitle editing via the pencil, keyed by **page_config id** (the layout row `id` IS the page_config id — no manifest bridge needed for the layout card).

### Context

Nomination's `ManageModal/PageLayoutCard.tsx` separates rows into pinned vs reorderable and renders `PageLayoutEditor` (no editable headings today). It moves to the shared `PageLayoutCard`, supplying its pinned rows + activity-speed control as `pinnedSlot` and wiring the pencil's `onTitleChange`/`onSubtitleChange` to `setSectionTitle`/`setSectionSubtitle`. Reorder/visibility/reset still flow through `setLayoutRows` and the existing reset helpers, which already preserve overrides (`useManageDrafts.ts:233-251`). The layout row `id` is the page_config id, matching `setSectionTitle`'s `pageConfigId` param — no `manageSectionId` bridge is involved here.

- [ ] **Step 1: Write the failing test** — extend `components/admin/manage/ManageModal/__tests__/` (create `PageLayoutCard.titles.test.tsx`)

```tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PageLayoutCard } from "../PageLayoutCard";

// Minimal nomination rows (reorderable section with an override).
const rows = [{ id: "voices", visible: true, order: 1, title: "What People Say" }] as any;

test("nomination layout card exposes the pencil and routes title edits by page_config id", () => {
  const onTitleChange = jest.fn();
  render(
    <PageLayoutCard
      rows={rows} hidden={false} activitySpeed={30}
      onToggle={jest.fn()} onReorder={jest.fn()} onHiddenChange={jest.fn()}
      onActivitySpeedChange={jest.fn()}
      onResetOrder={jest.fn()} onResetVisibility={jest.fn()} onResetTitles={jest.fn()}
      onTitleChange={onTitleChange} onSubtitleChange={jest.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /edit heading/i }));
  const input = screen.getByDisplayValue("What People Say");
  fireEvent.change(input, { target: { value: "Voices" } });
  fireEvent.blur(input);
  expect(onTitleChange).toHaveBeenCalledWith("voices", "Voices");
});
```
(Adjust the `PageLayoutCardProps` of the nomination wrapper to add `onTitleChange`/`onSubtitleChange` — see Step 3.)

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest components/admin/manage/ManageModal/__tests__/PageLayoutCard.titles.test.tsx`
Expected: FAIL — no pencil / `onTitleChange` prop not wired.

- [ ] **Step 3: Refactor nomination `PageLayoutCard.tsx` to the shared card**

- Add `onTitleChange: (id, v) => void` and `onSubtitleChange: (id, v) => void` to its `PageLayoutCardProps`.
- Replace its internal `PageLayoutEditor` render with the shared `<PageLayoutCard>` (Task 7), passing: `rows={reorderable}` (the non-pinned rows it already computes), `labelFor` = the nomination label, `titleOf={(r) => r.title}`, `subtitleOf={(r) => r.subtitle}`, `titlePlaceholderOf` = the manifest `defaultTitle` (look up `NOMINATION_SECTION_MANIFEST` by `r.id`, fall back to label), `subtitlePlaceholderOf` = manifest `defaultSubtitle`.
- `onReorder` keeps merging pinned + reorderable (the existing `applyReorder`), `onToggle`, `onHiddenChange`, `onResetOrder/Visibility/Titles` unchanged.
- `pinnedSlot` = the existing "Hero & top of page" `LayoutGroup` (pinned rows + the `CarouselSpeedRow` activity-speed control).

- [ ] **Step 4: Wire the handlers in `ManageModal.tsx`**

Where `<PageLayoutCard .../>` is rendered, pass `onTitleChange={(id, v) => setSectionTitle(id as NominationSectionId, v)}` and `onSubtitleChange={(id, v) => setSectionSubtitle(id as NominationSectionId, v)}` (both already returned by `useManageDrafts`).

- [ ] **Step 5: Run it to verify it passes**

Run: `npx jest components/admin/manage/ManageModal/__tests__/PageLayoutCard.titles.test.tsx`
Expected: PASS.

- [ ] **Step 6: Typecheck + suites + lint**

Run: `npx tsc --noEmit && npx jest components/admin hooks/queries services/admin services/seeding && npx next lint components/admin/manage/ManageModal/PageLayoutCard.tsx components/admin/manage/ManageModal/ManageModal.tsx`
Expected: PASS (ignore the documented `seed.save.test.ts`).

- [ ] **Step 7: Commit + push**

```bash
git add components/admin/manage/ManageModal/PageLayoutCard.tsx components/admin/manage/ManageModal/ManageModal.tsx components/admin/manage/ManageModal/__tests__/PageLayoutCard.titles.test.tsx
git commit -m "feat(admin): nomination layout uses shared PageLayoutCard; pencil title edits via setSectionTitle/Subtitle"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 10: Podcast page consumes title/subtitle overrides (§F)

**Files:**
- Modify (add optional `titleOverride`/`subtitleOverride` props, default to today's hardcoded heading): `components/podcast/v2/CommunityHighlightsV2.tsx`, `components/podcast/v3/V3NominationLeaderboard.tsx`, `components/nomination/ShapeDiscussionSection.tsx` (already supports `title`/`subtitle`), `components/podcast/v3/V3LatestEpisodes.tsx`, `components/podcast/v3/V3CommunityLeaderboard.tsx`, `components/podcast/v3/V3DiveDeeper.tsx`, `components/podcast/v3/V3SpotlightEpisode.tsx`
- Modify (inject overrides per section id): `components/podcast/v2/PodcastPageV2.tsx` (`:594-649` switch)
- Reference: `podcastSectionTitle(sections, id)` / `podcastSectionSubtitle(sections, id)` from `lib/podcast/sections.ts` (already implemented)
- Test (new): `components/podcast/v3/__tests__/V3DiveDeeper.override.test.tsx`

**Interfaces:**
- Consumes: `podcastSectionTitle`/`podcastSectionSubtitle` (read overrides from `page_config.sections`).
- Produces: each of the 7 section components accepts optional `titleOverride?: string` / `subtitleOverride?: string | null`, defaulting to its current hardcoded heading. `PodcastPageV2` threads the overrides via the section-id mapping.

### Context (section id → component → current hardcoded heading)

| `page_config` section id | Component | File | Hardcoded title | Hardcoded subtitle |
|---|---|---|---|---|
| `community_highlights` | CommunityHighlightsV2 | `components/podcast/v2/CommunityHighlightsV2.tsx:255-258` | "Community Highlights" | "Clips and posts from the community" |
| `guest_suggestions` | V3NominationLeaderboard | `components/podcast/v3/V3NominationLeaderboard.tsx:341-354` | "Guest Leaderboard" | `Who fans want to see on ${podcastName}` |
| `topics_questions` | ShapeDiscussionSection | `components/nomination/ShapeDiscussionSection.tsx:611-630` | "Shape What Gets Discussed" | "Suggest topics and questions you want covered" |
| `latest_episodes` | V3LatestEpisodes | `components/podcast/v3/V3LatestEpisodes.tsx:131-138` | "Latest Episodes" | (none) |
| `top_fans` | V3CommunityLeaderboard | `components/podcast/v3/V3CommunityLeaderboard.tsx:23` | "Featured Fans" | "Most active asking questions, suggesting guests, and sharing" |
| `dive_deeper` | V3DiveDeeper | `components/podcast/v3/V3DiveDeeper.tsx:18-31` | "Dive Deeper" | `Resources, community, and more from the ${podcastName} universe` |
| `spotlight` | V3SpotlightEpisode | `components/podcast/v3/V3SpotlightEpisode.tsx:498-501` | "Featured Episode" | "The episode the host wants you to see" |

- [ ] **Step 1: Write the failing test** — `components/podcast/v3/__tests__/V3DiveDeeper.override.test.tsx`

```tsx
import React from "react";
import { render, screen } from "@testing-library/react";
import { V3DiveDeeper } from "../V3DiveDeeper";

test("uses the title/subtitle overrides when provided", () => {
  render(<V3DiveDeeper podcastName="Acme" titleOverride="Go Deeper" subtitleOverride="Custom sub" /> as any);
  expect(screen.getByText("Go Deeper")).toBeInTheDocument();
  expect(screen.getByText("Custom sub")).toBeInTheDocument();
});

test("falls back to the hardcoded heading when no override", () => {
  render(<V3DiveDeeper podcastName="Acme" /> as any);
  expect(screen.getByText("Dive Deeper")).toBeInTheDocument();
  expect(screen.getByText(/Resources, community, and more from the Acme universe/)).toBeInTheDocument();
});
```
(If `V3DiveDeeper` requires more props to render, pass minimal stubs; the test only asserts the header.)

- [ ] **Step 2: Run it to verify it fails**

Run: `npx jest components/podcast/v3/__tests__/V3DiveDeeper.override.test.tsx`
Expected: FAIL — `titleOverride`/`subtitleOverride` not supported.

- [ ] **Step 3: Add the override props to each of the 7 components**

For each component, add optional props and use them with the hardcoded value as the default. Pattern (V3DiveDeeper shown; apply analogously to each, preserving the existing `${podcastName}` defaults):
```tsx
// props:
  titleOverride?: string;
  subtitleOverride?: string | null;
// in the header render:
  title={titleOverride ?? "Dive Deeper"}
  subtitle={subtitleOverride ?? `Resources, community, and more from the ${podcastName} universe`}
```
For `V3LatestEpisodes` (no current subtitle), only add `titleOverride` (and optionally render `subtitleOverride` if present). For `ShapeDiscussionSection`, it already accepts `title`/`subtitle` — ensure `titleOverride`/`subtitleOverride` map onto those (or reuse the existing props directly from `PodcastPageV2`).

- [ ] **Step 4: Run it to verify it passes**

Run: `npx jest components/podcast/v3/__tests__/V3DiveDeeper.override.test.tsx`
Expected: PASS.

- [ ] **Step 5: Inject overrides in `PodcastPageV2.tsx`**

In the `orderedSections.map(...)` switch (`:594-649`), for each `case`, thread the override from the stored `page_config.sections`:
```tsx
// once, above the switch:
const secList = pageConfig?.sections;
// e.g. dive_deeper case:
  titleOverride={podcastSectionTitle(secList, "dive_deeper")}
  subtitleOverride={podcastSectionSubtitle(secList, "dive_deeper")}
```
Add the import `import { podcastSectionTitle, podcastSectionSubtitle } from "@/lib/podcast/sections";`. Note: `podcastSectionTitle` returns the section's **default label** when there is no override — to keep each component's richer hardcoded default (e.g. the `${podcastName}` subtitle, or "Guest Leaderboard" vs the manifest label "Guest Nominations"), pass the override **only when present**:
```tsx
  titleOverride={secList && rawTitleOverride(secList, "dive_deeper")}
```
where `rawTitleOverride` returns the trimmed stored `title` or `undefined` (so the component's own default wins). Implement this inline by reading the stored section directly, OR add tiny `podcastSectionTitleOverride`/`podcastSectionSubtitleOverride` helpers to `lib/podcast/sections.ts` that return `string | undefined`/`string | null | undefined` (no label fallback). Prefer the helper (DRY) and unit-test it alongside.

- [ ] **Step 6: Typecheck + suites + lint**

Run: `npx tsc --noEmit && npx jest components/podcast lib/podcast && npx next lint components/podcast/v2/PodcastPageV2.tsx components/podcast/v3/V3DiveDeeper.tsx components/podcast/v3/V3NominationLeaderboard.tsx components/podcast/v3/V3LatestEpisodes.tsx components/podcast/v3/V3CommunityLeaderboard.tsx components/podcast/v3/V3SpotlightEpisode.tsx components/podcast/v2/CommunityHighlightsV2.tsx`
Expected: PASS.

- [ ] **Step 7: Commit + push**

```bash
git add components/podcast lib/podcast
git commit -m "feat(podcast): render admin section title/subtitle overrides from page_config"
git push dLogos feature/podcast-seeding-manage
```

---

## Task 11: PR2 docs + full green sweep

**Files:**
- Modify: `docs/features/admin-ops/architecture.md`, `docs/tech-debt.md`

- [ ] **Step 1: Update the architecture doc**

Document the single `PageLayoutCard` (surface-parameterized via pinned/extra slots + per-surface `on*` adapters), the per-row pencil title/subtitle editing (both surfaces), the `page_config.sections[].{title,subtitle}` storage, and the rendered podcast page consuming overrides. Note the `resetPodcastSectionOrder` override-preservation fix. Add/refresh the Mermaid diagram if the layout-card flow changed.

- [ ] **Step 2: Update tech-debt**

Note: the two save mechanisms (nomination `submitPageConfig` vs podcast `page_layout` SeedSection bundle) remain per-surface behind the adapter by design (not merged); §D per-section generation still deferred.

- [ ] **Step 3: Full green sweep**

Run:
```bash
npx tsc --noEmit
npx jest components/admin hooks/queries services/admin services/seeding lib/podcast utils/admin components/podcast
cd ops-runner && npm run typecheck && npm test && cd ..
```
Expected: PASS except the documented `pages/api/v2/admin/__tests__/seed.save.test.ts` (5 cases). Confirm that is the only failure.

- [ ] **Step 4: Commit + push**

```bash
git add docs/features/admin-ops/architecture.md docs/tech-debt.md
git commit -m "docs(admin): document shared PageLayoutCard + podcast override rendering (PR2)"
git push dLogos feature/podcast-seeding-manage
```

- [ ] **Step 5: Finalize PR #1914**

Do **not** open a new PR. Once all tasks land and the sweep is green, mark PR #1914 ready and summarize PR1 + PR2 in its description. (Use `superpowers:finishing-a-development-branch` to choose the integration path.)

---

## Self-Review (author checklist — completed)

- **Spec coverage:** §A → Task 3; §B → Tasks 7–9; §C → Task 1 (+ Task 2 legacy removal); §E → Tasks 3 (strip inline heading) + 6/9 (pencil); §F → Task 10; rename → Task 4; docs SOP → Tasks 5/11. §D explicitly deferred (Global Constraints).
- **Type consistency:** `SectionEditorCardProps`, `PageLayoutCardProps<R>`, `stripDeletedRows<T>`, `rowGroup` markers, and `titleOverride`/`subtitleOverride` are named identically wherever referenced across tasks.
- **No placeholders:** every code step shows the code or the exact change site (file:line); test commands include expected pass/fail.
- **Ordering safety:** Task 1 (markerless add + grouping) precedes Task 2 (legacy migration) so migrated consumers inherit the corrected add path; Task 3 extracts the card against the current `PasteFromLLMPopover` name, Task 4 renames after; Task 6 (pencil) precedes Tasks 7–9 (card + adoption).
