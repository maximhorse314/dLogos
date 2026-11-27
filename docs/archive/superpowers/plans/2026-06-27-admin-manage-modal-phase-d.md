# Admin Manage Modal — Phase D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One full-screen Admin "Manage" modal for the nomination page — edit the 5 content sections (optimistic, batched save), rename section titles/subtitles, and control page layout (show/hide/reorder + activity speed + a hide-whole-page toggle) — all saved through one new `/api/v2/admin/manage` endpoint.

**Architecture:** Compose the Phase B primitives (`FullScreenModal`, `SectionCard`) and Phase C save units (`deriveOpsQueue`, `useSectionSaves`, `RowListEditor`). A new `lib/nomination/sections.ts` **manifest** is the single source for section ids/labels/defaults/title-defaults and the page_config↔content-id bridge. All modal saves (content rows + the page_config JSON) go through one shared save service exposed at `POST /api/v2/admin/manage` (+ `GET ?jobIds=` poll); `/admin/seed` becomes generate-only. Phase D is purely **additive** — superseded code is `@deprecated` + tech-debt, never deleted.

**Tech Stack:** Next.js Pages Router + TypeScript, TanStack Query, Radix Accordion/Dialog, Tailwind, Zod v3 (shared contract files), Jest + React Testing Library, ops-runner (Express + tsx + Jest).

**Spec:** `docs/superpowers/specs/2026-06-27-admin-manage-modal-phase-d-design.md`.

## Global Constraints

- **Shared contract files import only `zod` (v3)** — `schemas/admin-ops/*` must not import app/worker code, SDKs, or the `@/` alias. The worker reaches them via `ops-runner/src/shared.ts` (relative re-export) + `ops-runner/tsconfig.json` `include` (both already cover `../schemas/admin-ops/**/*.ts`).
- **API envelope:** every route returns `{ success, data, message, error }` via `successResponse`/`errorResponse` from `utils/apiHelpers`. `error` never leaks internals.
- **Attribution comes from the server, never the client** — `attribution_id` is resolved via `resolveAuthorId(serviceClient, postAsDlogos, supabaseUserId)`.
- **Never `import "server-only"`** in code reachable by the Pages-Router build.
- **Migrations:** none required (page_config is an existing JSON column).
- **Phase D deletes nothing** — only adds `@deprecated` annotations.
- **Verification gates:** `npx tsc --noEmit` and the relevant Jest suites must pass before each commit. For ops-runner changes, run from inside `ops-runner/`: `npm run typecheck` + `npm test`.

---

## File structure

**New files**
- `lib/nomination/sections.ts` — the section manifest + canonical types + derivations.
- `pages/api/v2/admin/manage.ts` — POST save (content queue OR page_config) + GET poll.
- `services/admin/runSaveJob.ts` — shared save service called by both `manage.ts` and `seed.ts`.
- `components/admin/manage/ManageModal/ManageModal.tsx` — the modal shell + content cards.
- `components/admin/manage/ManageModal/useManageDrafts.ts` — load/draft/save state hook.
- `components/admin/manage/ManageModal/EditableHeading.tsx` — inline title/subtitle editor.
- `components/admin/manage/ManageModal/PageLayoutCard.tsx` — the page-layout card.
- `components/admin/manage/ManageModal/pageLayout.ts` — pure reorder/visibility helpers (testable).
- Tests co-located under `__tests__/` next to each unit, plus `ops-runner/src/__tests__/`.

**Modified files**
- `schemas/admin-ops/podcastNominationMetadata.ts` — add `NominationSectionIdSchema`, `PageConfigSchema` (+ `hidden`), extend insert/update schema with `page_config`.
- `ops-runner/src/services/writes/policy.ts` — add `page_config` to `podcast_nomination_metadata.updatableColumns`.
- `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts` — import shared `PageConfigSchema`.
- `lib/nomination/defaults.ts` + `components/nomination/EditNominationLayoutModal.tsx` — re-export from manifest.
- `pages/api/v2/admin/seed.ts` — call the shared save service; keep generate.
- `components/admin/seeding/seedClient.ts` — endpoint param + `submitPageConfig`.
- `hooks/queries/useSectionSaves.ts` — endpoint + page_config input variant.
- `components/admin/seeding/useSeedingFlow.ts` — point save/poll at `/admin/manage`.
- `components/admin/AdminEditButton.tsx` — "Manage page" item + mount `ManageModal`.
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — SSR hide-page 404 + admin banner.
- `ManualEditModal.tsx`, `AdminFullScreenShell.tsx`, `StickyAccordionItem.tsx`, `EditNominationLayoutModal.tsx` — `@deprecated` headers.
- `docs/features/admin-ops/architecture.md` — document the manage modal + manifest.

---

## Task 1: Shared page_config schema + ops-runner write policy

**Files:**
- Modify: `schemas/admin-ops/podcastNominationMetadata.ts`
- Modify: `ops-runner/src/services/writes/policy.ts:38-44`
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts:29-64`
- Test: `schemas/admin-ops/__tests__/podcastNominationMetadata.test.ts` (create)
- Test: `ops-runner/src/__tests__/writes.pageConfig.test.ts` (create)

**Interfaces:**
- Produces: `NominationSectionIdSchema` (zod enum, 16 ids), `PageConfigSchema` (zod, nullable, with `hidden`), `NominationSectionId` (type), `NominationPageSection` (type), `NominationPageConfig` (type), extended `whyThisMattersInsertSchema`/`whyThisMattersUpdateSchema` (now allow `page_config`). All exported from `schemas/admin-ops/index.ts` (already barrels this file).

- [ ] **Step 1: Write the failing schema test**

Create `schemas/admin-ops/__tests__/podcastNominationMetadata.test.ts`:

```ts
import {
  PageConfigSchema,
  whyThisMattersInsertSchema,
  NominationSectionIdSchema,
} from "../podcastNominationMetadata";

describe("PageConfigSchema", () => {
  it("accepts sections with title/subtitle, activity_feed_speed, and hidden", () => {
    const r = PageConfigSchema.safeParse({
      sections: [{ id: "context", visible: true, order: 5, title: "X", subtitle: "Y" }],
      activity_feed_speed: 30,
      hidden: true,
    });
    expect(r.success).toBe(true);
  });

  it("accepts null", () => {
    expect(PageConfigSchema.safeParse(null).success).toBe(true);
  });

  it("rejects an unknown section id", () => {
    const r = NominationSectionIdSchema.safeParse("not_a_section");
    expect(r.success).toBe(false);
  });
});

describe("whyThisMattersInsertSchema", () => {
  it("accepts a page_config-only upsert row", () => {
    const r = whyThisMattersInsertSchema.safeParse({
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@jane",
      page_config: { hidden: false, sections: [] },
    });
    expect(r.success).toBe(true);
  });

  it("still rejects unknown columns (strict)", () => {
    const r = whyThisMattersInsertSchema.safeParse({
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@jane",
      bogus: 1,
    });
    expect(r.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest schemas/admin-ops/__tests__/podcastNominationMetadata.test.ts`
Expected: FAIL (`PageConfigSchema`/`NominationSectionIdSchema` not exported).

- [ ] **Step 3: Implement the shared schema**

Replace the contents of `schemas/admin-ops/podcastNominationMetadata.ts`:

```ts
import { z } from "zod";

// Canonical nomination page-section id enum. This is the single zod-only source
// for the persisted page_config section ids; lib/nomination/sections.ts (the
// manifest) derives its NominationSectionId type from this and enumerates one
// entry per id. Kept zod-only so the worker can import it via shared.ts.
export const NominationSectionIdSchema = z.enum([
  "context",
  "voices",
  "catalysts",
  "updates",
  "shape",
  "supporters",
  "featured_videos",
  "deep_dive",
  "related",
  "saying",
  "share",
  "topics_carousel",
  "stats",
  "activity_chiron",
  "hero_speaker_overlay",
  "sponsor",
]);
export type NominationSectionId = z.infer<typeof NominationSectionIdSchema>;

export const NominationPageSectionSchema = z.object({
  id: NominationSectionIdSchema,
  visible: z.boolean(),
  order: z.number().int().min(0).max(100),
  title: z.string().trim().max(80).optional(),
  subtitle: z.string().trim().max(200).optional(),
});
export type NominationPageSection = z.infer<typeof NominationPageSectionSchema>;

// Canonical page_config shape — shared by the metadata PUT route AND the
// ops-runner write path. `hidden` (default off) makes the page 404 for
// non-admins (Task 9).
export const PageConfigSchema = z
  .object({
    sections: z.array(NominationPageSectionSchema).max(20).optional(),
    activity_feed_speed: z.number().int().min(5).max(200).optional(),
    hidden: z.boolean().optional(),
  })
  .nullable();
export type NominationPageConfig = z.infer<typeof PageConfigSchema>;

// Insert/upsert schema for podcast_nomination_metadata via the admin write path.
// Strict — every writable column must be declared. why_this_matters (the content
// section) and page_config (the manage modal) are the two columns the modal writes.
export const whyThisMattersInsertSchema = z
  .object({
    podcast_id: z.string().uuid(),
    x_handle: z.string().min(1),
    why_this_matters: z.string().nullish(),
    page_config: PageConfigSchema.optional(),
  })
  .strict();

export const whyThisMattersUpdateSchema = whyThisMattersInsertSchema.partial();

export type WhyThisMattersInsert = z.infer<typeof whyThisMattersInsertSchema>;
export type WhyThisMattersUpdate = z.infer<typeof whyThisMattersUpdateSchema>;
```

- [ ] **Step 4: Run the schema test to confirm it passes**

Run: `npx jest schemas/admin-ops/__tests__/podcastNominationMetadata.test.ts`
Expected: PASS.

- [ ] **Step 5: Allow `page_config` as an updatable column in the ops-runner policy**

In `ops-runner/src/services/writes/policy.ts`, change the `podcast_nomination_metadata` entry's `updatableColumns` (currently `["why_this_matters"]`):

```ts
    updatableColumns: ["why_this_matters", "page_config"],
```

(No other policy change — `actions` already includes `"upsert"` and `"update"`; the insert/update schemas it references now permit `page_config`.)

- [ ] **Step 6: Write + run the ops-runner write test**

Create `ops-runner/src/__tests__/writes.pageConfig.test.ts`:

```ts
import { validateOperations } from "../services/writes/validate";

describe("podcast_nomination_metadata page_config writes", () => {
  it("accepts an upsert carrying page_config", () => {
    const r = validateOperations([
      {
        table: "podcast_nomination_metadata",
        action: "upsert",
        rows: [
          {
            podcast_id: "11111111-1111-1111-1111-111111111111",
            x_handle: "@jane",
            page_config: { hidden: true, sections: [] },
          },
        ],
        onConflict: "podcast_id,x_handle",
      },
    ]);
    expect(r.ok).toBe(true);
  });

  it("rejects an update setting a non-updatable column", () => {
    const r = validateOperations([
      {
        table: "podcast_nomination_metadata",
        action: "update",
        values: { custom_title: "nope" },
        match: { podcast_id: "11111111-1111-1111-1111-111111111111", x_handle: "@jane" },
      },
    ]);
    expect(r.ok).toBe(false);
  });
});
```

Run (from `ops-runner/`): `cd ops-runner && npx jest src/__tests__/writes.pageConfig.test.ts`
Expected: PASS.

- [ ] **Step 7: Point the metadata route at the shared schema**

In `pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts`, delete the inline `NominationSectionIdSchema` (lines ~29-46) and `PageConfigSchema` (lines ~48-64), and import the shared one. Add near the other imports:

```ts
import { PageConfigSchema } from "@/schemas/admin-ops";
```

Leave `UpdateMetadataSchema`'s `page_config: PageConfigSchema.optional()` line referencing the now-imported schema. The `SourceSchema` and the rest of the route are unchanged.

- [ ] **Step 8: Typecheck both projects**

Run: `npx tsc --noEmit`
Run: `cd ops-runner && npm run typecheck`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add schemas/admin-ops/podcastNominationMetadata.ts schemas/admin-ops/__tests__/podcastNominationMetadata.test.ts ops-runner/src/services/writes/policy.ts ops-runner/src/__tests__/writes.pageConfig.test.ts "pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts"
git commit -m "feat(phase-d): shared PageConfigSchema + page_config write policy"
```

---

## Task 2: Section manifest + derivations

**Files:**
- Create: `lib/nomination/sections.ts`
- Modify: `lib/nomination/defaults.ts`
- Modify: `components/nomination/EditNominationLayoutModal.tsx:29-101`
- Test: `lib/nomination/__tests__/sections.test.ts` (create)

**Interfaces:**
- Consumes: `NominationSectionId`, `NominationPageSection`, `NominationPageConfig` (Task 1, from `@/schemas/admin-ops`).
- Produces:
  - `NOMINATION_SECTION_MANIFEST: NominationSectionManifestEntry[]`
  - `NominationSectionManifestEntry` (type, see spec §4)
  - `DEFAULT_NOMINATION_SECTIONS: NominationPageSection[]`, `defaultVisibilityFor(id): boolean`, `DEFAULT_ACTIVITY_FEED_SPEED = 30`
  - `SECTION_LABELS: Record<NominationSectionId, string>`
  - `getManifestEntry(id): NominationSectionManifestEntry | undefined`
  - `MANAGE_CONTENT_SECTION_IDS: string[]` (the 5 registry content ids, in manifest order)
  - re-exports of `NominationSectionId`, `NominationPageSection`, `NominationPageConfig`.

- [ ] **Step 1: Write the failing manifest test**

Create `lib/nomination/__tests__/sections.test.ts`:

```ts
import { NominationSectionIdSchema } from "@/schemas/admin-ops";
import {
  NOMINATION_SECTION_MANIFEST,
  DEFAULT_NOMINATION_SECTIONS,
  defaultVisibilityFor,
  SECTION_LABELS,
  MANAGE_CONTENT_SECTION_IDS,
} from "../sections";

const ENUM_IDS = NominationSectionIdSchema.options;

describe("nomination section manifest", () => {
  it("covers exactly the enum ids", () => {
    const manifestIds = NOMINATION_SECTION_MANIFEST.map((e) => e.id).sort();
    expect(manifestIds).toEqual([...ENUM_IDS].sort());
  });

  it("derives DEFAULT_NOMINATION_SECTIONS preserving id/visible/order", () => {
    // Pinned-first ordering preserved from the legacy defaults.
    expect(DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "context"))
      .toEqual({ id: "context", visible: true, order: 5 });
    expect(DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "topics_carousel"))
      .toEqual({ id: "topics_carousel", visible: false, order: 1 });
  });

  it("defaultVisibilityFor matches the manifest", () => {
    expect(defaultVisibilityFor("context")).toBe(true);
    expect(defaultVisibilityFor("share")).toBe(false);
  });

  it("labels match the legacy SECTION_LABELS", () => {
    expect(SECTION_LABELS.context).toBe("Context (Why it matters)");
    expect(SECTION_LABELS.shape).toBe("Topics and Questions");
  });

  it("maps the 5 content sections to registry ids in order", () => {
    expect(MANAGE_CONTENT_SECTION_IDS).toEqual([
      "why_this_matters",
      "topics_questions",
      "embedded_media",
      "updates",
      "catalysts",
    ]);
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest lib/nomination/__tests__/sections.test.ts`
Expected: FAIL (`../sections` not found).

- [ ] **Step 3: Implement the manifest**

Create `lib/nomination/sections.ts`:

```ts
// lib/nomination/sections.ts
//
// CANONICAL source for nomination page sections. One ordered entry per page
// section. The layout defaults, the admin Manage modal, and the page render all
// derive from this. Resolves the "scattered section identity" tech-debt.
//
// Key bridge (deferred rename): `id` is the PERSISTED page_config key (legacy
// alias, e.g. "context"); `manageSectionId` is the forward-canonical content id
// (e.g. "why_this_matters") and the suffix of its prompt key
// (`nomination.<manageSectionId>`). A future migration unifies them; until then
// everything routes through this manifest so that rename is a one-file change.

import {
  NominationSectionIdSchema,
  type NominationSectionId,
  type NominationPageSection,
  type NominationPageConfig,
} from "@/schemas/admin-ops";

export type { NominationSectionId, NominationPageSection, NominationPageConfig };

export type NominationSectionManifestEntry = {
  id: NominationSectionId;
  label: string;
  defaultVisible: boolean;
  order: number;
  /** Non-reorderable, pinned to the top of the layout list. */
  pinned?: boolean;
  /** Present in the data shape but hidden from the layout UI (e.g. 'saying'). */
  hiddenFromLayout?: boolean;
  /** Canonical default heading shown as the editable-title placeholder. */
  defaultTitle?: string;
  /** Canonical default subheading shown as the editable-subtitle placeholder. */
  defaultSubtitle?: string;
  /** Registry content section id (→ NOMINATION_SECTIONS) when content-editable. */
  manageSectionId?: string;
};

export const DEFAULT_ACTIVITY_FEED_SPEED = 30;

// Order column mirrors the legacy DEFAULT_NOMINATION_SECTIONS exactly.
export const NOMINATION_SECTION_MANIFEST: NominationSectionManifestEntry[] = [
  { id: "topics_carousel",      label: "Topics carousel",            defaultVisible: false, order: 1,  pinned: true },
  { id: "stats",                label: "Stats card",                 defaultVisible: false, order: 2,  pinned: true },
  { id: "activity_chiron",      label: "Activity feed",              defaultVisible: true,  order: 3,  pinned: true },
  { id: "hero_speaker_overlay", label: "Speaker badge on podcast",   defaultVisible: false, order: 4,  pinned: true },
  { id: "context",              label: "Context (Why it matters)",   defaultVisible: true,  order: 5,
    defaultTitle: "The Case for This Conversation", manageSectionId: "why_this_matters" },
  { id: "voices",               label: "Embedded Media",             defaultVisible: true,  order: 6,
    defaultTitle: "What People Are Saying",
    defaultSubtitle: "Voices already speaking out in support of this conversation.",
    manageSectionId: "embedded_media" },
  { id: "sponsor",              label: "Campaign Made Possible By",  defaultVisible: false, order: 7,
    defaultTitle: "Campaign Made Possible By",
    defaultSubtitle: "Brands standing behind this conversation." },
  { id: "catalysts",            label: "Catalysts",                  defaultVisible: true,  order: 8,
    defaultTitle: "Key Catalysts", manageSectionId: "catalysts" },
  { id: "updates",              label: "Updates",                    defaultVisible: true,  order: 9,
    defaultTitle: "Updates", manageSectionId: "updates" },
  { id: "shape",                label: "Topics and Questions",       defaultVisible: true,  order: 10,
    defaultTitle: "Shape What Gets Discussed",
    defaultSubtitle: "Suggest topics and questions you want covered",
    manageSectionId: "topics_questions" },
  { id: "saying",               label: "What People Are Saying",     defaultVisible: true,  order: 11, hiddenFromLayout: true },
  { id: "supporters",           label: "Supporters",                 defaultVisible: true,  order: 12 },
  { id: "featured_videos",      label: "Featured Videos",            defaultVisible: true,  order: 13 },
  { id: "deep_dive",            label: "Deep dive",                  defaultVisible: false, order: 14 },
  { id: "related",              label: "Related nominations",        defaultVisible: true,  order: 15 },
  { id: "share",                label: "Share this nomination",      defaultVisible: false, order: 16 },
];

export function getManifestEntry(
  id: NominationSectionId,
): NominationSectionManifestEntry | undefined {
  return NOMINATION_SECTION_MANIFEST.find((e) => e.id === id);
}

export const DEFAULT_NOMINATION_SECTIONS: NominationPageSection[] =
  NOMINATION_SECTION_MANIFEST.map((e) => ({
    id: e.id,
    visible: e.defaultVisible,
    order: e.order,
  }));

export function defaultVisibilityFor(id: NominationSectionId): boolean {
  return getManifestEntry(id)?.defaultVisible ?? false;
}

export const SECTION_LABELS = NOMINATION_SECTION_MANIFEST.reduce(
  (acc, e) => {
    acc[e.id] = e.label;
    return acc;
  },
  {} as Record<NominationSectionId, string>,
);

// The content (Tier-1) sections, in manifest order, by their registry id.
export const MANAGE_CONTENT_SECTION_IDS: string[] = NOMINATION_SECTION_MANIFEST
  .filter((e) => !!e.manageSectionId)
  .map((e) => e.manageSectionId as string);

// Forward-canonical assertion guard (keeps manifest ↔ enum in lockstep at import
// time in dev; the test enforces it in CI).
void NominationSectionIdSchema;
```

- [ ] **Step 4: Run the manifest test to confirm it passes**

Run: `npx jest lib/nomination/__tests__/sections.test.ts`
Expected: PASS.

- [ ] **Step 5: Re-point `lib/nomination/defaults.ts` to the manifest**

Replace the contents of `lib/nomination/defaults.ts`:

```ts
// lib/nomination/defaults.ts
//
// Back-compat surface. The canonical source is lib/nomination/sections.ts (the
// manifest). These re-exports keep existing import sites working.
export {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
  defaultVisibilityFor,
} from "@/lib/nomination/sections";
```

- [ ] **Step 6: Re-point `EditNominationLayoutModal` types/labels to the manifest**

In `components/nomination/EditNominationLayoutModal.tsx`:
- Delete the local `NominationSectionId` type (lines ~29-45), the `NominationPageSection`/`NominationPageConfig` interfaces (lines ~47-61), and the `SECTION_LABELS` const (lines ~63-80).
- Replace the `defaults.ts` import block (lines ~15-21) with:

```ts
import {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
  SECTION_LABELS,
  type NominationSectionId,
  type NominationPageSection,
  type NominationPageConfig,
} from "@/lib/nomination/sections";

// Re-export for back-compat with consumers importing these from the modal.
export {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
  SECTION_LABELS,
};
export type { NominationSectionId, NominationPageSection, NominationPageConfig };
```

- Keep `NON_REORDERABLE_IDS`, `HIDDEN_FROM_MODAL`, `ALL_SECTION_IDS` and the rest of the modal unchanged (it still compiles against the re-exported types). The body is otherwise untouched (it will be deprecated, not rewritten, in Task 10).

- [ ] **Step 7: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors. (If a site imported `NominationSectionId` from the metadata route or `EditNominationLayoutModal`, it still resolves via the re-exports.)

- [ ] **Step 8: Commit**

```bash
git add lib/nomination/sections.ts lib/nomination/defaults.ts lib/nomination/__tests__/sections.test.ts components/nomination/EditNominationLayoutModal.tsx
git commit -m "feat(phase-d): nomination section manifest as single identity source"
```

---

## Task 3: Shared save service + `/api/v2/admin/manage` route

**Files:**
- Create: `services/admin/runSaveJob.ts`
- Create: `pages/api/v2/admin/manage.ts`
- Modify: `pages/api/v2/admin/seed.ts:163-210` (call the shared service)
- Test: `services/admin/__tests__/runSaveJob.test.ts` (create)

**Interfaces:**
- Consumes: `getSeedSection` (`@/constants/seedSectionRegistry`), `resolveAuthorId` (`@/utils/admin/resolveAuthorId`), `submitWrite`, `WriteOp` (`@/services/opsRunner/client`), `PageConfigSchema` (`@/schemas/admin-ops`).
- Produces:
  - `runContentSaveJob(args): Promise<SaveJobResult>` — content section queue → ops.
  - `runPageConfigSaveJob(args): Promise<SaveJobResult>` — page_config upsert.
  - `type SaveJobResult = { jobId: string | null; deduped?: boolean; noop?: boolean }`.

- [ ] **Step 1: Write the failing service test**

Create `services/admin/__tests__/runSaveJob.test.ts`:

```ts
jest.mock("@/services/opsRunner/client", () => ({
  submitWrite: jest.fn(async () => ({ jobId: "job-1", deduped: false })),
}));

import { submitWrite } from "@/services/opsRunner/client";
import { runPageConfigSaveJob } from "../runSaveJob";

describe("runPageConfigSaveJob", () => {
  it("builds one upsert op carrying page_config and submits it", async () => {
    const out = await runPageConfigSaveJob({
      context: { podcast_id: "11111111-1111-1111-1111-111111111111", x_handle: "@jane" },
      pageConfig: { hidden: true, sections: [] },
    });
    expect(out.jobId).toBe("job-1");
    expect(submitWrite).toHaveBeenCalledWith([
      {
        table: "podcast_nomination_metadata",
        action: "upsert",
        rows: [
          {
            podcast_id: "11111111-1111-1111-1111-111111111111",
            x_handle: "@jane",
            page_config: { hidden: true, sections: [] },
          },
        ],
        onConflict: "podcast_id,x_handle",
      },
    ]);
  });

  it("rejects an invalid page_config", async () => {
    await expect(
      runPageConfigSaveJob({
        context: { podcast_id: "bad", x_handle: "@jane" },
        // @ts-expect-error invalid shape on purpose
        pageConfig: { sections: [{ id: "not_real", visible: true, order: 1 }] },
      }),
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest services/admin/__tests__/runSaveJob.test.ts`
Expected: FAIL (`../runSaveJob` not found).

- [ ] **Step 3: Implement the shared save service**

Create `services/admin/runSaveJob.ts`:

```ts
// services/admin/runSaveJob.ts
//
// Shared save handler for the admin write path. Called by BOTH
// /api/v2/admin/manage (the Manage modal) and /api/v2/admin/seed (the seeding
// ReviewStep save). Turns a content-section queue OR a page_config blob into
// ops-runner WriteOp(s) and submits them. Attribution is server-resolved.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getSeedSection } from "@/constants/seedSectionRegistry";
import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
import { submitWrite, type WriteOp } from "@/services/opsRunner/client";
import { PageConfigSchema } from "@/schemas/admin-ops";

export type SaveContext = { podcast_id: string; x_handle: string };
export type SaveJobResult = { jobId: string | null; deduped?: boolean; noop?: boolean };

type ContentQueue = {
  inserts: Record<string, unknown>[];
  updates: Record<string, unknown>[];
  deletes: string[];
};

export async function runContentSaveJob(args: {
  serviceClient: SupabaseClient;
  sectionId: string;
  queue: ContentQueue;
  context: SaveContext;
  postAsDlogos: boolean | undefined;
  supabaseUserId: string;
}): Promise<SaveJobResult> {
  const section = getSeedSection(args.sectionId);
  if (!section) throw new Error(`Unknown section_id: ${args.sectionId}`);
  const attribution_id = await resolveAuthorId(
    args.serviceClient,
    args.postAsDlogos,
    args.supabaseUserId,
  );
  const ops = section.buildWriteOps(args.queue, { ...args.context, attribution_id });
  if (ops.length === 0) return { jobId: null, noop: true };
  const out = await submitWrite(ops);
  return { jobId: out.jobId, deduped: out.deduped };
}

export async function runPageConfigSaveJob(args: {
  context: SaveContext;
  pageConfig: unknown;
}): Promise<SaveJobResult> {
  const parsed = PageConfigSchema.parse(args.pageConfig); // throws on invalid
  const op: WriteOp = {
    table: "podcast_nomination_metadata",
    action: "upsert",
    rows: [
      {
        podcast_id: args.context.podcast_id,
        x_handle: args.context.x_handle,
        page_config: parsed,
      },
    ],
    onConflict: "podcast_id,x_handle",
  };
  const out = await submitWrite([op]);
  return { jobId: out.jobId, deduped: out.deduped };
}
```

- [ ] **Step 4: Run the service test to confirm it passes**

Run: `npx jest services/admin/__tests__/runSaveJob.test.ts`
Expected: PASS.

- [ ] **Step 5: Create the `/admin/manage` route**

Create `pages/api/v2/admin/manage.ts` (mirrors `seed.ts`'s auth + GET poll; uses the shared service for save). Copy the GET-poll and auth helpers exactly from `seed.ts` so behavior matches:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/utils/admin/requireAdmin"; // same helper seed.ts uses
import { getDeepAuthUserIds } from "@/utils/auth";
import { getJob } from "@/services/opsRunner/client";
import { runContentSaveJob, runPageConfigSaveJob, type SaveContext } from "@/services/admin/runSaveJob";

interface ManageBody {
  action?: string;
  section_id?: string;
  context?: unknown;
  queue?: unknown;
  pageConfig?: unknown;
  postAsDlogos?: boolean;
}

function parseContext(raw: unknown): SaveContext | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.podcast_id !== "string" || typeof c.x_handle !== "string") return null;
  return { podcast_id: c.podcast_id, x_handle: c.x_handle };
}

function parseQueue(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const q = raw as Record<string, unknown>;
  return {
    inserts: Array.isArray(q.inserts) ? (q.inserts as Record<string, unknown>[]) : [],
    updates: Array.isArray(q.updates) ? (q.updates as Record<string, unknown>[]) : [],
    deletes: Array.isArray(q.deletes) ? (q.deletes as string[]).filter((d) => typeof d === "string") : [],
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET", "POST"],
    rateLimit: { maxRequests: 600, windowMs: 60_000 },
  });
  if (!gate) return;
  const { serviceClient } = gate;
  res.setHeader("Cache-Control", "no-store, must-revalidate");

  // GET: batch / single job-status poll (identical contract to /admin/seed)
  if (req.method === "GET") {
    const jobIdsParam = (req.query.jobIds as string | undefined)?.trim();
    if (jobIdsParam) {
      const ids = jobIdsParam.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50);
      const entries = await Promise.all(
        ids.map(async (id) => {
          try {
            const s = await getJob(id);
            return [id, { status: s.status, result: s.result, error: s.error }] as const;
          } catch (e) {
            return [id, { status: "failed", result: null, error: e instanceof Error ? e.message : "poll failed" }] as const;
          }
        }),
      );
      res.status(200).json(successResponse(Object.fromEntries(entries)));
      return;
    }
    const jobId = typeof req.query.jobId === "string" ? req.query.jobId.trim() : "";
    if (!jobId) {
      res.status(400).json(errorResponse("jobId is required"));
      return;
    }
    res.status(200).json(successResponse(await getJob(jobId)));
    return;
  }

  // POST: save (content queue OR page_config)
  const body = (req.body ?? {}) as ManageBody;
  if (body.action !== "save") {
    res.status(400).json(errorResponse(`Unsupported action: ${body.action}`));
    return;
  }
  const context = parseContext(body.context);
  if (!context) {
    res.status(400).json(errorResponse("context.podcast_id and context.x_handle are required"));
    return;
  }

  try {
    if (body.section_id === "page_config") {
      const out = await runPageConfigSaveJob({ context, pageConfig: body.pageConfig });
      res.status(200).json(successResponse(out));
      return;
    }
    const { supabaseUserId } = await getDeepAuthUserIds(req);
    if (!supabaseUserId) {
      res.status(401).json(errorResponse("Authentication required"));
      return;
    }
    const queue = parseQueue(body.queue);
    if (!queue) {
      res.status(400).json(errorResponse("queue is required"));
      return;
    }
    const out = await runContentSaveJob({
      serviceClient,
      sectionId: body.section_id ?? "",
      queue,
      context,
      postAsDlogos: body.postAsDlogos,
      supabaseUserId,
    });
    res.status(200).json(successResponse(out));
  } catch (err) {
    res.status(400).json(errorResponse(err instanceof Error ? err.message : "Save failed"));
  }
}
```

> Note for the implementer: open `pages/api/v2/admin/seed.ts` and copy the EXACT import paths for `requireAdmin` and `getDeepAuthUserIds` (the snippet above assumes `@/utils/admin/requireAdmin` and `@/utils/auth` — match whatever `seed.ts` actually imports).

- [ ] **Step 6: Refactor `seed.ts`'s save branch to call the shared service**

In `pages/api/v2/admin/seed.ts`, replace the body of the `if (body.action === "save")` branch (lines ~163-210) with a call into `runContentSaveJob` (keeps logic single-sourced; `seed.ts` keeps its generate branch and GET poll unchanged):

```ts
  if (body.action === "save") {
    const context = parseContext(body.context);
    if (!context) {
      res.status(400).json(errorResponse("context.podcast_id and context.x_handle are required"));
      return;
    }
    const { supabaseUserId } = await getDeepAuthUserIds(req);
    if (!supabaseUserId) {
      res.status(401).json(errorResponse("Authentication required"));
      return;
    }
    const queue = parseQueue(body.queue);
    if (!queue) {
      res.status(400).json(errorResponse("queue is required"));
      return;
    }
    try {
      const out = await runContentSaveJob({
        serviceClient,
        sectionId: body.section_id ?? "",
        queue,
        context,
        postAsDlogos: body.postAsDlogos,
        supabaseUserId,
      });
      res.status(200).json(successResponse(out));
    } catch (err) {
      res.status(400).json(errorResponse(err instanceof Error ? err.message : "Invalid data"));
    }
    return;
  }
```

Add the import at the top of `seed.ts`:

```ts
import { runContentSaveJob } from "@/services/admin/runSaveJob";
```

- [ ] **Step 7: Typecheck + run the affected tests**

Run: `npx tsc --noEmit`
Run: `npx jest services/admin/__tests__/runSaveJob.test.ts`
Expected: pass. (No behavior change to seed save — same ops, same submit.)

- [ ] **Step 8: Commit**

```bash
git add services/admin/runSaveJob.ts services/admin/__tests__/runSaveJob.test.ts pages/api/v2/admin/manage.ts pages/api/v2/admin/seed.ts
git commit -m "feat(phase-d): shared save service + /api/v2/admin/manage route"
```

---

## Task 4: Client save plumbing — endpoint param + page_config input

**Files:**
- Modify: `components/admin/seeding/seedClient.ts`
- Modify: `hooks/queries/useSectionSaves.ts`
- Modify: `components/admin/seeding/useSeedingFlow.ts` (point save + poll at `/admin/manage`)
- Test: `hooks/queries/__tests__/useSectionSaves.pageConfig.test.tsx` (create) — or extend `components/admin/seeding/__tests__/reviewSave.batched.test.tsx`

**Interfaces:**
- Produces:
  - `submitPageConfig(pageConfig, context, accessToken, endpoint?): Promise<string | null>` in `seedClient`.
  - `submitSaveQueue(..., endpoint?)` gains an optional trailing `endpoint` (default `MANAGE_ENDPOINT`).
  - `useSectionSaves` accepts a discriminated `SectionSaveInput`:
    ```ts
    type SectionSaveInput =
      | { sectionId: string; queue: AnyOpsQueue; postAsDlogos: boolean; ctx: SeedClientContext }
      | { sectionId: string; pageConfig: unknown; ctx: SeedClientContext };
    ```
    and polls `MANAGE_ENDPOINT`.
- Consumes: `runContentSaveJob`/`runPageConfigSaveJob` (Task 3, via the route).

- [ ] **Step 1: Add `submitPageConfig` + endpoint param to `seedClient.ts`**

At the top of `components/admin/seeding/seedClient.ts` add:

```ts
export const MANAGE_ENDPOINT = "/api/v2/admin/manage";
```

Add `endpoint` to `submitSaveQueue` (default `MANAGE_ENDPOINT`) — change its fetch URL from the hardcoded `"/api/v2/admin/seed"` to the param. Then add:

```ts
export async function submitPageConfig(
  pageConfig: unknown,
  context: SeedClientContext,
  accessToken: string,
  endpoint: string = MANAGE_ENDPOINT,
): Promise<string | null> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ action: "save", section_id: "page_config", pageConfig, context }),
  });
  const json = await readJson(res);
  if (!res.ok || !json.success) {
    throw new SeedError(
      (json.message as string) || GENERIC_MESSAGE,
      (json.error as string) || `HTTP ${res.status}`,
    );
  }
  const data = json.data as { jobId?: string | null; noop?: boolean } | undefined;
  if (data?.noop || data?.jobId == null) return null;
  return data.jobId;
}
```

- [ ] **Step 2: Extend `useSectionSaves` for the page_config input + manage endpoint**

In `hooks/queries/useSectionSaves.ts`:
- Import `MANAGE_ENDPOINT` and `submitPageConfig`; point `fetchJobStatuses` at `MANAGE_ENDPOINT` (replace the hardcoded `/api/v2/admin/seed`).
- Change `SectionSaveInput` to the discriminated union above.
- In `submit`, branch per input: if `"pageConfig" in input` → `submitPageConfig(input.pageConfig, ctx, accessToken)`; else the existing `submitSaveQueue(...)`. Both feed the same jobId map and poll. The empty-queue noop check (`queueSize(queue) === 0`) only applies to the queue variant; page_config inputs are always submitted (the caller only includes them when dirty).

- [ ] **Step 3: Write the failing test (page_config flows through submit + poll)**

Create `hooks/queries/__tests__/useSectionSaves.pageConfig.test.tsx`:

```tsx
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { useSectionSaves } from "../useSectionSaves";

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() => {
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return { ok: true, json: async () => ({ success: true, data: { jobId: "pc-job" } }) } as Response;
    }
    return { ok: true, json: async () => ({ success: true, data: { "pc-job": { status: "succeeded" } } }) } as Response;
  }) as unknown as typeof fetch;
});

it("submits a page_config input and resolves via the manage poll", async () => {
  const { result } = renderHook(() => useSectionSaves("tok"), { wrapper });
  await act(async () => {
    await result.current.submit([
      { sectionId: "page_config", pageConfig: { hidden: true, sections: [] }, ctx: { podcast_id: "p", x_handle: "@j" } },
    ]);
  });
  await waitFor(() => expect(result.current.statusBySection["page_config"]?.status).toBe("succeeded"));
  const postCall = (global.fetch as jest.Mock).mock.calls.find((c) => c[1]?.method === "POST");
  expect(postCall[0]).toContain("/api/v2/admin/manage");
});
```

Run: `npx jest hooks/queries/__tests__/useSectionSaves.pageConfig.test.tsx`
Expected: FAIL first (before Step 1-2), then PASS after implementing.

- [ ] **Step 4: Migrate the seeding flow's save + poll to `/admin/manage`**

In `components/admin/seeding/useSeedingFlow.ts`, the save already uses `useSectionSaves` (now defaulting to `MANAGE_ENDPOINT`) — verify no remaining hardcoded `/api/v2/admin/seed` in the SAVE path (generate stays on `/admin/seed`). Confirm `submitSaveQueue` calls within `seedClient` used by the flow now resolve to `MANAGE_ENDPOINT` by default. No call-shape change for content sections.

- [ ] **Step 5: Run the existing batched-save suite (regression)**

Run: `npx jest components/admin/seeding/__tests__/reviewSave.batched.test.tsx`
Expected: PASS (now hitting `/admin/manage`; if the test asserts the old URL, update the assertion to `/api/v2/admin/manage`).

- [ ] **Step 6: Typecheck + commit**

```bash
npx tsc --noEmit
git add components/admin/seeding/seedClient.ts hooks/queries/useSectionSaves.ts components/admin/seeding/useSeedingFlow.ts hooks/queries/__tests__/useSectionSaves.pageConfig.test.tsx components/admin/seeding/__tests__/reviewSave.batched.test.tsx
git commit -m "feat(phase-d): route all saves through /admin/manage; add page_config save input"
```

---

## Task 5: ManageModal — shell + content cards

**Files:**
- Create: `components/admin/manage/ManageModal/useManageDrafts.ts`
- Create: `components/admin/manage/ManageModal/ManageModal.tsx`
- Test: `components/admin/manage/ManageModal/__tests__/ManageModal.content.test.tsx` (create)

**Interfaces:**
- Consumes: `FullScreenModal` (`@/components/admin/ui/primitives/FullScreenModal`), `SectionCardReview` (`@/components/admin/ui/primitives/SectionCard.Review`), `NOMINATION_SECTIONS` (`@/components/admin/sections/registry/nomination`), `NOMINATION_SECTION_MANIFEST`/`MANAGE_CONTENT_SECTION_IDS` (Task 2), `useSectionSaves` (Task 4), `deriveOpsQueue` (`@/utils/admin/saveTargets/opsQueue`), `ModalContext` (`@/components/admin/manage/types`), `useAccessToken` (`@/hooks/useAccessToken`).
- Produces: `export interface ManageModalProps { context: ModalContext; onClose: () => void; }` and `export function ManageModal(props)`.

- [ ] **Step 1: Implement `useManageDrafts` (load + draft state + save)**

Create `components/admin/manage/ManageModal/useManageDrafts.ts`:

```ts
// Loads existing rows for each content section via manage.loadRows, holds
// editable drafts + originals, and exposes a save() that diffs each section
// with deriveOpsQueue and submits via useSectionSaves. Mirrors useSeedingFlow's
// drafts/originals model, but seeded from persisted rows (with id) on open.

import { useCallback, useEffect, useState } from "react";
import type { ManageSection, ModalContext } from "@/components/admin/manage/types";
import { NOMINATION_SECTIONS } from "@/components/admin/sections/registry/nomination";
import { MANAGE_CONTENT_SECTION_IDS } from "@/lib/nomination/sections";
import { useSectionSaves } from "@/hooks/queries/useSectionSaves";
import { useAccessToken } from "@/hooks/useAccessToken";
import { deriveOpsQueue } from "@/utils/admin/saveTargets/opsQueue";

type PerSection = { rows: unknown[]; loading: boolean; error: string | null };

export function useManageDrafts(context: ModalContext) {
  const { accessToken } = useAccessToken();
  const sections: ManageSection[] = MANAGE_CONTENT_SECTION_IDS
    .map((id) => NOMINATION_SECTIONS.find((s) => s.id === id))
    .filter((s): s is ManageSection => !!s && !s.disabled && typeof s.manage?.loadRows === "function");

  const [bySection, setBySection] = useState<Record<string, PerSection>>({});
  const [drafts, setDrafts] = useState<Record<string, unknown[]>>({});
  const [originals, setOriginals] = useState<Record<string, unknown[]>>({});
  const [postAsDlogos, setPostAsDlogos] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState(false);

  const saves = useSectionSaves(accessToken ?? "");

  useEffect(() => {
    if (loaded || !accessToken) return;
    setLoaded(true);
    setBySection(() => {
      const init: Record<string, PerSection> = {};
      for (const s of sections) init[s.id] = { rows: [], loading: true, error: null };
      return init;
    });
    for (const s of sections) {
      (async () => {
        try {
          const rows = await s.manage!.loadRows(context, { accessToken });
          setOriginals((p) => ({ ...p, [s.id]: rows }));
          setDrafts((p) => ({ ...p, [s.id]: rows }));
          setBySection((p) => ({ ...p, [s.id]: { rows, loading: false, error: null } }));
        } catch (err) {
          setBySection((p) => ({
            ...p,
            [s.id]: { rows: [], loading: false, error: err instanceof Error ? err.message : "Failed to load" },
          }));
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, accessToken]);

  const setSectionDraft = useCallback((id: string, next: unknown[]) => {
    setDrafts((p) => ({ ...p, [id]: next }));
  }, []);

  const save = useCallback(
    async (pageConfigInput?: { pageConfig: unknown }) => {
      const inputs = sections
        .map((s) => ({
          sectionId: s.id,
          queue: deriveOpsQueue(
            (originals[s.id] ?? []) as { id?: string; _tempId?: string; _deleted?: boolean }[],
            (drafts[s.id] ?? []) as { id?: string; _tempId?: string; _deleted?: boolean }[],
            s.save.orderField ? { orderField: s.save.orderField } : undefined,
          ),
          postAsDlogos: postAsDlogos[s.id] !== false,
          ctx: { podcast_id: context.podcast_id, x_handle: context.x_handle ?? "" },
        }))
        .filter((i) => i.queue.inserts.length + i.queue.updates.length + i.queue.deletes.length > 0);

      const allInputs: Parameters<typeof saves.submit>[0] = [...inputs];
      if (pageConfigInput) {
        allInputs.push({
          sectionId: "page_config",
          pageConfig: pageConfigInput.pageConfig,
          ctx: { podcast_id: context.podcast_id, x_handle: context.x_handle ?? "" },
        });
      }
      if (allInputs.length === 0) return;
      await saves.submit(allInputs);
    },
    [sections, originals, drafts, postAsDlogos, context, saves],
  );

  return { sections, bySection, drafts, setSectionDraft, postAsDlogos, setPostAsDlogos, save, saves };
}
```

- [ ] **Step 2: Implement `ManageModal` (shell + content cards)**

Create `components/admin/manage/ManageModal/ManageModal.tsx`. (Page-Layout card and EditableHeading are added in Tasks 6-7; this task renders the content cards + Save.)

```tsx
"use client";

import React, { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { FullScreenModal } from "@/components/admin/ui/primitives/FullScreenModal";
import { SectionCardReview } from "@/components/admin/ui/primitives/SectionCard.Review";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import type { ModalContext } from "@/components/admin/manage/types";
import { useManageDrafts } from "./useManageDrafts";

export interface ManageModalProps {
  context: ModalContext;
  onClose: () => void;
}

export function ManageModal({ context, onClose }: ManageModalProps) {
  const { sections, bySection, drafts, setSectionDraft, postAsDlogos, setPostAsDlogos, save, saves } =
    useManageDrafts(context);
  const [openIds, setOpenIds] = useState<string[]>(sections.map((s) => s.id));

  const title = `Manage ${context.nominee_name ?? "nomination"} page`;
  const footer = {
    secondary: { label: "Close", onClick: onClose, variant: "ghost" as const, disabled: saves.isSaving },
    status: saves.isSaving ? (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> Saving…
      </span>
    ) : saves.allDone ? (
      <span className="inline-flex items-center gap-1.5 text-sm text-emerald-600">
        <Check className="w-4 h-4" /> Saved
      </span>
    ) : undefined,
    primary: {
      label: "Save changes",
      onClick: () => void save(),
      disabled: saves.isSaving,
    },
  };

  return (
    <FullScreenModal
      open
      onClose={onClose}
      title={title}
      closeBlocked={saves.isSaving}
      closeBlockedMessage="Saving changes…"
      steps={[{ id: "manage", title, footer }]}
      currentStepIndex={0}
    >
      <div className="flex-1 min-h-0 overflow-auto">
        <div className="max-w-3xl mx-auto px-4 sm:px-8 py-10 space-y-4">
          {/* Page-Layout card is inserted here (top) in Task 7. */}
          <AccordionPrimitive.Root type="multiple" value={openIds} onValueChange={setOpenIds} className="space-y-4">
            {sections.map((s) => {
              const ps = bySection[s.id] ?? { rows: [], loading: true, error: null };
              const jobState = saves.statusBySection?.[s.id];
              const statusNode = jobState?.status === "succeeded" ? (
                <span className="text-[11px] text-emerald-600">saved</span>
              ) : jobState?.status === "failed" ? (
                <span className="text-[11px] text-destructive">save failed</span>
              ) : undefined;
              return (
                <SectionCardReview
                  key={s.id}
                  value={s.id}
                  title={s.label}
                  status={statusNode}
                  addActions={s.review.addActions?.map((a) => (
                    <Button
                      key={a.label}
                      variant="outline"
                      size="sm"
                      onClick={() => setSectionDraft(s.id, a.apply(drafts[s.id] ?? [], context))}
                      disabled={saves.isSaving || ps.loading}
                      className="gap-1.5 h-7 text-xs"
                    >
                      {a.label}
                    </Button>
                  ))}
                  footerRight={
                    s.save.attributable ? (
                      <Label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        Post as @dlogosxyz
                        <Switch
                          checked={postAsDlogos[s.id] !== false}
                          onCheckedChange={(on) => setPostAsDlogos((p) => ({ ...p, [s.id]: !!on }))}
                        />
                      </Label>
                    ) : undefined
                  }
                >
                  <div className="bg-muted/30 p-6 space-y-4">
                    {ps.loading && <SkeletonRows />}
                    {!ps.loading && ps.error && (
                      <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-5 py-4 text-xs text-destructive">
                        {ps.error}
                      </div>
                    )}
                    {!ps.loading && !ps.error && (
                      <s.review.Component
                        items={(drafts[s.id] ?? []) as never}
                        onChange={(next) => setSectionDraft(s.id, next as unknown[])}
                        disabled={saves.isSaving}
                        hideInternalAdd={!!s.review.addActions}
                        {...(s.review.props ?? {})}
                      />
                    )}
                  </div>
                </SectionCardReview>
              );
            })}
          </AccordionPrimitive.Root>
        </div>
      </div>
    </FullScreenModal>
  );
}

function SkeletonRows() {
  return (
    <div className="rounded-xl border bg-card overflow-hidden divide-y">
      {[0, 1, 2].map((i) => (
        <div key={i} className="px-5 py-4">
          <div className="h-4 w-1/3 rounded bg-muted animate-pulse mb-2" />
          <div className="h-3 w-3/4 rounded bg-muted animate-pulse" />
        </div>
      ))}
    </div>
  );
}
```

> Implementer note: confirm `SectionCardReview`'s prop names (`value`, `title`, `status`, `addActions`, `footerRight`) against `components/admin/ui/primitives/SectionCard.Review.tsx` — they match `ReviewStep.tsx`'s usage. Confirm `FullScreenModal`'s single-step footer descriptor shape against `FullScreenModal.tsx` (`FooterDescriptor` with `secondary`/`status`/`primary`).

- [ ] **Step 3: Write a content-card render/edit test**

Create `components/admin/manage/ManageModal/__tests__/ManageModal.content.test.tsx`:

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { ManageModal } from "../ManageModal";

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: "tok" }) }));
// loadRows resolves one existing row per content section.
jest.mock("@/components/admin/sections/registry/nomination", () => ({
  NOMINATION_SECTIONS: [
    {
      id: "updates", label: "Updates", surface: "nomination", disabled: false,
      manage: { loadRows: async () => [{ id: "u1", title: "Hello", content: "World" }] },
      save: { target: "updates", attributable: true },
      review: { Component: ({ items }: any) => <div data-testid="rows">{items.length}</div>, addActions: [] },
    },
  ],
}));
jest.mock("@/lib/nomination/sections", () => ({ MANAGE_CONTENT_SECTION_IDS: ["updates"] }));

const wrapper = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
);

it("loads existing rows into a content card", async () => {
  render(wrapper(<ManageModal context={{ podcast_id: "p", podcast_name: "P", x_handle: "@j" }} onClose={() => {}} />));
  await waitFor(() => expect(screen.getByTestId("rows")).toHaveTextContent("1"));
  expect(screen.getByText("Updates")).toBeInTheDocument();
});
```

Run: `npx jest components/admin/manage/ManageModal/__tests__/ManageModal.content.test.tsx`
Expected: PASS (after Steps 1-2).

- [ ] **Step 4: Typecheck + commit**

```bash
npx tsc --noEmit
git add components/admin/manage/ManageModal/
git commit -m "feat(phase-d): ManageModal shell + content cards over the C save path"
```

---

## Task 6: EditableHeading + activate title/subtitle on content cards

**Files:**
- Create: `components/admin/manage/ManageModal/EditableHeading.tsx`
- Modify: `components/admin/manage/ManageModal/ManageModal.tsx`
- Modify: `components/admin/manage/ManageModal/useManageDrafts.ts` (hold + emit `pageConfigDraft` title/subtitle overrides)
- Test: `components/admin/manage/ManageModal/__tests__/EditableHeading.test.tsx` (create)

**Interfaces:**
- Produces: `EditableHeading` (`{ value?: string; placeholder: string; onChange(next: string | null): void; disabled?: boolean; multiline?: boolean }`).
- `useManageDrafts` now also returns `pageConfigDraft: NominationPageConfig` + setters `setSectionTitle(id, v)` / `setSectionSubtitle(id, v)` that write into `pageConfigDraft.sections[]` (matched by manifest `id`), and `save()` includes the `pageConfigDraft` input when dirty.

- [ ] **Step 1: Implement `EditableHeading`**

Create `components/admin/manage/ManageModal/EditableHeading.tsx`:

```tsx
"use client";
import React, { useState } from "react";

export function EditableHeading({
  value, placeholder, onChange, disabled, multiline,
}: {
  value?: string;
  placeholder: string;
  onChange: (next: string | null) => void;
  disabled?: boolean;
  multiline?: boolean;
}) {
  const [local, setLocal] = useState(value ?? "");
  const commit = () => {
    const trimmed = local.trim();
    onChange(trimmed.length ? trimmed : null);
  };
  const cls = "w-full bg-transparent border-b border-transparent hover:border-border focus:border-primary outline-none text-sm";
  return multiline ? (
    <textarea
      value={local}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      rows={1}
      className={`${cls} resize-none text-muted-foreground`}
    />
  ) : (
    <input
      value={local}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      className={`${cls} font-semibold`}
    />
  );
}
```

- [ ] **Step 2: Test `EditableHeading` (commits trimmed value; empty → null)**

Create `components/admin/manage/ManageModal/__tests__/EditableHeading.test.tsx`:

```tsx
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { EditableHeading } from "../EditableHeading";

it("commits trimmed value on blur; empty becomes null", () => {
  const onChange = jest.fn();
  render(<EditableHeading placeholder="Default" onChange={onChange} />);
  const input = screen.getByPlaceholderText("Default");
  fireEvent.change(input, { target: { value: "  Custom  " } });
  fireEvent.blur(input);
  expect(onChange).toHaveBeenCalledWith("Custom");
  fireEvent.change(input, { target: { value: "   " } });
  fireEvent.blur(input);
  expect(onChange).toHaveBeenLastCalledWith(null);
});
```

Run: `npx jest components/admin/manage/ManageModal/__tests__/EditableHeading.test.tsx`
Expected: PASS.

- [ ] **Step 3: Add title/subtitle override state to `useManageDrafts`**

In `useManageDrafts.ts`:
- Add `const [pageConfigDraft, setPageConfigDraft] = useState<NominationPageConfig>(null)` and a `pageConfigDirty` flag (set true on any layout/title edit). Import `NominationPageConfig`, `getManifestEntry`, and `applySectionTitle`/`applySectionSubtitle` (from `@/components/nomination/sectionTitleHelpers`).
- Initialize `pageConfigDraft` from the loaded `page_config` (Task 7 supplies the load of metadata for the layout card; for now seed it from a `context.page_config` prop if present, else `null`).
- Add `setSectionTitle(manifestId, v)` = `setPageConfigDraft((c) => applySectionTitle(c, manifestId, v)); setPageConfigDirty(true)` and the subtitle analog.
- In `save()`, pass `pageConfigInput = pageConfigDirty ? { pageConfig: pageConfigDraft } : undefined`.

- [ ] **Step 4: Wire `EditableHeading` into each content card header/subtitle in `ManageModal`**

For each content section, look up its manifest id (the page_config `id` whose `manageSectionId === s.id`) via a reverse map built from `NOMINATION_SECTION_MANIFEST`. Render `EditableHeading` as the `SectionCardReview` `title` (value = current override from `pageConfigDraft`, placeholder = manifest `defaultTitle`) and a subtitle `EditableHeading` (multiline) in the card body top. On change call `setSectionTitle` / `setSectionSubtitle`.

```tsx
// in ManageModal, before the sections.map:
import { NOMINATION_SECTION_MANIFEST } from "@/lib/nomination/sections";
import { EditableHeading } from "./EditableHeading";
const manifestByManageId = new Map(
  NOMINATION_SECTION_MANIFEST.filter((e) => e.manageSectionId).map((e) => [e.manageSectionId as string, e]),
);
// helper to read the current override out of pageConfigDraft:
const overrideFor = (pageId: string) =>
  (pageConfigDraft?.sections ?? []).find((sec) => sec.id === pageId);
```

Then the card's `title` prop becomes an `EditableHeading` bound to `manifestByManageId.get(s.id)` and `setSectionTitle`. (Pull `pageConfigDraft`, `setSectionTitle`, `setSectionSubtitle` from `useManageDrafts`.)

- [ ] **Step 5: Test that a title edit produces a page_config save input**

Add to `ManageModal.content.test.tsx` (or a new test): edit the title input, click Save, assert `submit` was called with an input whose `sectionId === "page_config"`. (Mock `useSectionSaves` to capture `submit` args.)

```tsx
// sketch:
const submit = jest.fn(async () => {});
jest.mock("@/hooks/queries/useSectionSaves", () => ({
  useSectionSaves: () => ({ submit, statusBySection: {}, isSaving: false, allDone: false, reset: () => {} }),
}));
// ...render, edit title input, blur, click "Save changes", then:
expect(submit).toHaveBeenCalledWith(
  expect.arrayContaining([expect.objectContaining({ sectionId: "page_config" })]),
);
```

Run: `npx jest components/admin/manage/ManageModal/__tests__/ManageModal.content.test.tsx`
Expected: PASS.

- [ ] **Step 6: Typecheck + commit**

```bash
npx tsc --noEmit
git add components/admin/manage/ManageModal/
git commit -m "feat(phase-d): editable section title/subtitle on content cards -> page_config"
```

---

## Task 7: Page-Layout card

**Files:**
- Create: `components/admin/manage/ManageModal/pageLayout.ts` (pure helpers)
- Create: `components/admin/manage/ManageModal/PageLayoutCard.tsx`
- Modify: `components/admin/manage/ManageModal/useManageDrafts.ts` (load metadata page_config for the card; merge layout edits into `pageConfigDraft`)
- Modify: `components/admin/manage/ManageModal/ManageModal.tsx` (render the card at top, collapsed)
- Test: `components/admin/manage/ManageModal/__tests__/pageLayout.test.ts` (create)

**Interfaces:**
- Produces (`pageLayout.ts`):
  - `buildLayoutRows(pageConfig): NominationPageSection[]` — merges saved config with the manifest (pinned-first, defaults for missing), like `EditNominationLayoutModal`'s `initialSections`.
  - `moveSection(rows, index, dir): NominationPageSection[]` — reorder skipping `hiddenFromLayout`, never moving pinned.
  - `toggleVisibility(rows, id, visible): NominationPageSection[]`.
- `useManageDrafts` loads the metadata `page_config` on open (GET the metadata endpoint) so the card has fresh data (fixes the stale-on-open bug), seeds `pageConfigDraft`, and exposes `setLayoutRows` / `setHidden` / `setActivitySpeed`.

- [ ] **Step 1: Write the failing helpers test**

Create `components/admin/manage/ManageModal/__tests__/pageLayout.test.ts`:

```ts
import { buildLayoutRows, moveSection, toggleVisibility } from "../pageLayout";

describe("pageLayout helpers", () => {
  it("buildLayoutRows puts pinned sections first and fills defaults", () => {
    const rows = buildLayoutRows({ sections: [{ id: "context", visible: false, order: 99 }] });
    expect(rows[0].id).toBe("topics_carousel"); // pinned
    expect(rows.find((r) => r.id === "context")?.visible).toBe(false); // saved value preserved
    expect(rows.some((r) => r.id === "share")).toBe(true); // default filled in
  });

  it("toggleVisibility flips one section", () => {
    const rows = buildLayoutRows(null);
    const next = toggleVisibility(rows, "updates", false);
    expect(next.find((r) => r.id === "updates")?.visible).toBe(false);
  });

  it("moveSection never reorders a pinned section", () => {
    const rows = buildLayoutRows(null);
    const idx = rows.findIndex((r) => r.id === "stats"); // pinned
    expect(moveSection(rows, idx, "down")).toEqual(rows);
  });
});
```

Run: `npx jest components/admin/manage/ManageModal/__tests__/pageLayout.test.ts`
Expected: FAIL.

- [ ] **Step 2: Implement `pageLayout.ts`**

Port the logic from `EditNominationLayoutModal` (`initialSections`, `moveSection`, `visibleSiblingIndex`, `toggleSection`), but source `pinned`/`hiddenFromLayout`/defaults from the manifest:

```ts
import {
  NOMINATION_SECTION_MANIFEST,
  type NominationPageSection,
  type NominationSectionId,
  type NominationPageConfig,
} from "@/lib/nomination/sections";

const PINNED = NOMINATION_SECTION_MANIFEST.filter((e) => e.pinned).map((e) => e.id);
const HIDDEN_FROM_LAYOUT = NOMINATION_SECTION_MANIFEST.filter((e) => e.hiddenFromLayout).map((e) => e.id);
const ALL_IDS = NOMINATION_SECTION_MANIFEST.map((e) => e.id);
const isPinned = (id: NominationSectionId) => PINNED.includes(id);

export function buildLayoutRows(config: NominationPageConfig): NominationPageSection[] {
  const saved = config?.sections ?? [];
  const savedById = new Map<NominationSectionId, NominationPageSection>();
  for (const s of saved) if (ALL_IDS.includes(s.id)) savedById.set(s.id, s);

  const defVis = (id: NominationSectionId) =>
    NOMINATION_SECTION_MANIFEST.find((e) => e.id === id)?.defaultVisible ?? false;

  const pinned = PINNED.map((id, i) => ({
    id, visible: savedById.get(id)?.visible ?? defVis(id), order: i + 1,
  }));
  const reorderableIds = ALL_IDS.filter((id) => !isPinned(id));
  const reorderable = reorderableIds
    .map((id) => ({
      id,
      visible: savedById.get(id)?.visible ?? defVis(id),
      order: savedById.get(id)?.order ?? NOMINATION_SECTION_MANIFEST.find((e) => e.id === id)!.order,
      title: savedById.get(id)?.title,
      subtitle: savedById.get(id)?.subtitle,
    }))
    .sort((a, b) => a.order - b.order)
    .map((s, i) => ({ ...s, order: pinned.length + i + 1 }));

  return [...pinned, ...reorderable];
}

export function toggleVisibility(
  rows: NominationPageSection[], id: NominationSectionId, visible: boolean,
): NominationPageSection[] {
  return rows.map((s) => (s.id === id ? { ...s, visible } : s));
}

function visibleSiblingIndex(rows: NominationPageSection[], from: number, dir: "up" | "down"): number {
  let i = dir === "up" ? from - 1 : from + 1;
  while (i >= 0 && i < rows.length) {
    if (!HIDDEN_FROM_LAYOUT.includes(rows[i].id)) return i;
    i = dir === "up" ? i - 1 : i + 1;
  }
  return -1;
}

export function moveSection(
  rows: NominationPageSection[], index: number, dir: "up" | "down",
): NominationPageSection[] {
  const target = visibleSiblingIndex(rows, index, dir);
  if (target === -1) return rows;
  if (isPinned(rows[index].id) || isPinned(rows[target].id)) return rows;
  const next = [...rows];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next.map((s, i) => ({ ...s, order: i + 1 }));
}
```

Run the test: `npx jest components/admin/manage/ManageModal/__tests__/pageLayout.test.ts` → PASS.

- [ ] **Step 3: Implement `PageLayoutCard`**

Create `components/admin/manage/ManageModal/PageLayoutCard.tsx` — a `SectionCardReview` (value `"page_layout"`, title "Page layout"), rendering: the hide-page Switch at top, the section rows (visibility Switch + up/down chevrons, hidden-from-layout rows filtered out, using `SECTION_LABELS`), and the activity-speed number input under `activity_chiron`. Bind handlers to `setLayoutRows`/`setHidden`/`setActivitySpeed` from `useManageDrafts`. (Use `EditNominationLayoutModal`'s JSX for the row list as the visual reference; swap its handlers for the pure helpers.)

```tsx
"use client";
import React from "react";
import { ChevronUp, ChevronDown } from "lucide-react";
import { SectionCardReview } from "@/components/admin/ui/primitives/SectionCard.Review";
import { Switch } from "@/components/ui/switch";
import { SECTION_LABELS, NOMINATION_SECTION_MANIFEST, type NominationPageSection } from "@/lib/nomination/sections";

const HIDDEN_FROM_LAYOUT = NOMINATION_SECTION_MANIFEST.filter((e) => e.hiddenFromLayout).map((e) => e.id);
const PINNED = NOMINATION_SECTION_MANIFEST.filter((e) => e.pinned).map((e) => e.id);

export function PageLayoutCard({
  rows, hidden, activitySpeed, disabled, onToggle, onMove, onHiddenChange, onActivitySpeedChange,
}: {
  rows: NominationPageSection[];
  hidden: boolean;
  activitySpeed: number;
  disabled?: boolean;
  onToggle: (id: NominationPageSection["id"], visible: boolean) => void;
  onMove: (index: number, dir: "up" | "down") => void;
  onHiddenChange: (hidden: boolean) => void;
  onActivitySpeedChange: (n: number) => void;
}) {
  return (
    <SectionCardReview value="page_layout" title="Page layout">
      <div className="bg-muted/30 p-6 space-y-4">
        <div className="flex items-center justify-between rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2">
          <div>
            <p className="text-sm font-medium">Hide this page</p>
            <p className="text-xs text-muted-foreground">Visitors see a 404. Admins still see the page.</p>
          </div>
          <Switch checked={hidden} onCheckedChange={onHiddenChange} disabled={disabled} />
        </div>
        <div className="space-y-1">
          {rows.filter((s) => !HIDDEN_FROM_LAYOUT.includes(s.id)).map((section) => {
            const realIndex = rows.findIndex((s) => s.id === section.id);
            const pinned = PINNED.includes(section.id);
            return (
              <div key={section.id} className="space-y-1">
                <div className="flex items-center gap-2 rounded-md border px-3 py-2">
                  <div className="flex flex-col">
                    <button onClick={() => onMove(realIndex, "up")} disabled={pinned || disabled} aria-label="Move up"
                      className="text-muted-foreground hover:text-foreground disabled:opacity-20">
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => onMove(realIndex, "down")} disabled={pinned || disabled} aria-label="Move down"
                      className="text-muted-foreground hover:text-foreground disabled:opacity-20">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <span className="flex-1 text-sm">{SECTION_LABELS[section.id] ?? section.id}</span>
                  <Switch checked={section.visible} onCheckedChange={(v) => onToggle(section.id, v)} disabled={disabled} />
                </div>
                {section.id === "activity_chiron" && section.visible && (
                  <div className="flex items-center justify-between gap-3 pl-6 pr-3 py-1">
                    <span className="text-xs text-muted-foreground">Carousel speed (px/s)</span>
                    <input type="number" min={5} max={200} step={5} value={activitySpeed} disabled={disabled}
                      onChange={(e) => onActivitySpeedChange(Math.max(5, Math.min(200, Number(e.target.value))))}
                      className="w-20 rounded-md border border-input bg-background px-2 py-1 text-sm text-right" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </SectionCardReview>
  );
}
```

- [ ] **Step 4: Load fresh `page_config` + layout state in `useManageDrafts`**

In `useManageDrafts.ts`, on open (when `accessToken` ready) GET the metadata endpoint to fetch the current `page_config` (fresh, not a stale snapshot), then `setPageConfigDraft(fetched)`. Derive the card's working state with `buildLayoutRows`, `pageConfigDraft.hidden`, and `pageConfigDraft.activity_feed_speed ?? DEFAULT_ACTIVITY_FEED_SPEED`. Add setters:
- `setLayoutRows(next)` → writes `sections` into `pageConfigDraft` + marks dirty.
- `setHidden(b)` → `pageConfigDraft.hidden = b` + dirty.
- `setActivitySpeed(n)` → `pageConfigDraft.activity_feed_speed = n` + dirty.

The metadata GET URL pattern (from `EditNominationLayoutModal`): `/api/v2/podcasts/${podcast_id}/nominations/${x_handle without @, lowercased}/metadata`. Read `data.page_config`.

- [ ] **Step 5: Render the card at the top of `ManageModal`, collapsed by default**

In `ManageModal.tsx`: render `<PageLayoutCard … />` as the first child inside the accordion. Initialize `openIds` to the content section ids only (so `"page_layout"` starts collapsed). Pass the layout state + setters from `useManageDrafts`. The `save()` call already includes `pageConfigDraft` when dirty (Task 6).

- [ ] **Step 6: Test the card renders + reorder/hide wire through**

Add a test (`PageLayoutCard.test.tsx`) rendering `PageLayoutCard` with `buildLayoutRows(null)`, asserting: hide toggle present; clicking a section's Move-down calls `onMove`; toggling visibility calls `onToggle`.

Run: `npx jest components/admin/manage/ManageModal/__tests__/`
Expected: PASS.

- [ ] **Step 7: Typecheck + commit**

```bash
npx tsc --noEmit
git add components/admin/manage/ManageModal/
git commit -m "feat(phase-d): Page-Layout card (visibility/reorder/speed + hide-page), fresh-on-open"
```

---

## Task 8: Entry point — "Manage page" in the admin dropdown

**Files:**
- Modify: `components/admin/AdminEditButton.tsx`
- Test: `components/admin/__tests__/AdminEditButton.manage.test.tsx` (create)

**Interfaces:**
- Consumes: `ManageModal` (Task 5-7).
- Produces: a new dropdown item "Manage page" (nomination context only, gated by the same `onSeedNominationSuccess` seedability signal the "Seed with AI" item uses) that mounts `ManageModal` lazily.

- [ ] **Step 1: Lazy-import `ManageModal` + add open state**

In `components/admin/AdminEditButton.tsx`, add near the other dynamic imports:

```tsx
const ManageModal = dynamic(
  () => import("@/components/admin/manage/ManageModal/ManageModal").then((m) => m.ManageModal),
  { ssr: false, loading: () => null },
);
```

Add `const [manageOpen, setManageOpen] = useState(false);` alongside the existing modal open states.

- [ ] **Step 2: Add the dropdown item + mount the modal**

In the nomination branch of the dropdown menu (where "Seed with AI" is gated by `onSeedNominationSuccess && podcast && speaker?.x_handle`), add a sibling "Manage page" item that calls `setManageOpen(true)`. Then mount, near the `SeedingModal` render block:

```tsx
{context === "nomination" && onSeedNominationSuccess && podcast && speaker?.x_handle && manageOpen && (
  <ManageModal
    context={{
      podcast_id: podcast.id,
      podcast_name: podcast.name,
      x_handle: speaker.x_handle,
      nominee_name: [speaker.first_name, speaker.last_name].filter(Boolean).join(" ") || undefined,
    }}
    onClose={() => setManageOpen(false)}
  />
)}
```

> The "Seed with AI", "Edit manually", and "Edit layout" items stay exactly as they are (additive). The standalone `EditNominationLayoutModal` trigger on the page is unchanged.

- [ ] **Step 3: Test the item appears for admins in nomination context**

Create `components/admin/__tests__/AdminEditButton.manage.test.tsx` mirroring any existing AdminEditButton test setup (mock `useAuthState` to an admin email). Render with `context="nomination"`, `onSeedNominationSuccess`, `podcast`, `speaker`, open the dropdown, assert a "Manage page" item is present and that clicking it mounts the modal (mock `ManageModal` to a sentinel).

Run: `npx jest components/admin/__tests__/AdminEditButton.manage.test.tsx`
Expected: PASS.

- [ ] **Step 4: Typecheck + commit**

```bash
npx tsc --noEmit
git add components/admin/AdminEditButton.tsx components/admin/__tests__/AdminEditButton.manage.test.tsx
git commit -m "feat(phase-d): wire 'Manage page' entry into the admin dropdown"
```

---

## Task 9: Hide-page SSR 404 + admin banner

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (getServerSideProps gate + banner)
- Test: `lib/nomination/__tests__/hiddenGate.test.ts` (create — pure gate helper)
- Create: `lib/nomination/hiddenGate.ts` (pure helper, unit-testable)

**Interfaces:**
- Produces: `shouldHidePage(pageConfig, isAdmin): boolean` in `lib/nomination/hiddenGate.ts`.

- [ ] **Step 1: Write the failing gate test**

Create `lib/nomination/__tests__/hiddenGate.test.ts`:

```ts
import { shouldHidePage } from "../hiddenGate";

it("hides for non-admins when hidden", () => {
  expect(shouldHidePage({ hidden: true }, false)).toBe(true);
});
it("does not hide for admins", () => {
  expect(shouldHidePage({ hidden: true }, true)).toBe(false);
});
it("does not hide when not hidden", () => {
  expect(shouldHidePage({ hidden: false }, false)).toBe(false);
  expect(shouldHidePage(null, false)).toBe(false);
});
```

Run: `npx jest lib/nomination/__tests__/hiddenGate.test.ts` → FAIL.

- [ ] **Step 2: Implement the gate**

Create `lib/nomination/hiddenGate.ts`:

```ts
import type { NominationPageConfig } from "@/lib/nomination/sections";

export function shouldHidePage(pageConfig: NominationPageConfig, isAdmin: boolean): boolean {
  return !!pageConfig?.hidden && !isAdmin;
}
```

Run the test → PASS.

- [ ] **Step 3: Apply the gate in `getServerSideProps`**

In `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, after `pageConfig` is resolved (line ~1131) and where `identity` is available (resolved at line 777 via `readServerIdentity(req)`), add:

```ts
import { shouldHidePage } from "@/lib/nomination/hiddenGate";
import { isDLogosEmail } from "@/utils/utils"; // already imported (line ~206)

// ...inside getServerSideProps, after pageConfig is computed:
const ssrIsAdmin = !!(identity?.email && isDLogosEmail(identity.email));
if (shouldHidePage(pageConfig, ssrIsAdmin)) {
  return { notFound: true };
}
```

- [ ] **Step 4: Render the admin banner when hidden**

In the page component body, where `isAdmin` (line ~2687) and `nominationPageConfig` (the client page_config) are available, render a banner at the top of the page when `isAdmin && nominationPageConfig?.hidden`:

```tsx
{isAdmin && nominationPageConfig?.hidden && (
  <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2 text-center text-sm text-amber-800 dark:text-amber-300">
    This page is hidden from the public — visitors see a 404. Toggle “Hide this page” off in Manage → Page layout to restore it.
  </div>
)}
```

(Place it inside the top-level page wrapper, before the hero.)

- [ ] **Step 5: Run the gate test + typecheck**

Run: `npx jest lib/nomination/__tests__/hiddenGate.test.ts`
Run: `npx tsc --noEmit`
Expected: PASS / no errors.

- [ ] **Step 6: Manual verification note (record in the PR)**

SSR 404 + auth can't be unit-tested here. After deploy-to-testnet, verify: (a) as a non-admin, a hidden nomination returns the 404 page; (b) as an admin, it renders with the banner; (c) toggling hide off restores public access.

- [ ] **Step 7: Commit**

```bash
git add lib/nomination/hiddenGate.ts lib/nomination/__tests__/hiddenGate.test.ts "pages/podcasts/[slug]/guests/[xHandle]/index.tsx"
git commit -m "feat(phase-d): hide-page 404 for non-admins + admin banner"
```

---

## Task 10: Deprecation annotations + architecture doc

**Files:**
- Modify (header comments only): `components/admin/manage/ManualEditModal/ManualEditModal.tsx`, `components/admin/manage/shell/AdminFullScreenShell.tsx`, `components/admin/manage/shell/StickyAccordionItem.tsx`, `components/nomination/EditNominationLayoutModal.tsx`
- Modify: `docs/features/admin-ops/architecture.md`
- Delete: `docs/superpowers/phase-d-handoff.md`

- [ ] **Step 1: Add `@deprecated` headers**

At the top of each superseded file, add a JSDoc note (do not change behavior). Example for `ManualEditModal.tsx`:

```tsx
/**
 * @deprecated Phase D — superseded by components/admin/manage/ManageModal/ManageModal.tsx.
 * Its save targets /api/v2/admin/save (a dead 404 stub) — do not resurrect.
 * Slated for removal once the Manage modal is proven in production
 * (see docs/tech-debt.md → "Remove superseded code once Manage modal is proven").
 */
```

Repeat with appropriate one-liners for `AdminFullScreenShell.tsx`, `StickyAccordionItem.tsx`, and `EditNominationLayoutModal.tsx`.

- [ ] **Step 2: Update the architecture doc**

In `docs/features/admin-ops/architecture.md`, add a section documenting: the Manage modal (composition over FullScreenModal/SectionCard + the C save units), the `lib/nomination/sections.ts` manifest (and the page_config↔content-id bridge / deferred rename), the unified `/api/v2/admin/manage` save endpoint (generate stays on `/admin/seed`), and the hide-page flag. Add/refresh a Mermaid diagram (reuse the spec §3 diagram). Keep it brief per the doc SOP. Cross-reference `docs/tech-debt.md` Phase-D entries.

- [ ] **Step 3: Delete the superseded handoff scaffolding**

```bash
git rm docs/superpowers/phase-d-handoff.md
```

- [ ] **Step 4: Full typecheck + targeted test sweep**

Run: `npx tsc --noEmit`
Run: `npx jest schemas/admin-ops lib/nomination services/admin components/admin/manage/ManageModal hooks/queries`
Run: `cd ops-runner && npm run typecheck && npx jest src/__tests__/writes.pageConfig.test.ts`
Run: `npx next lint` (catches disable-directive/ESLint issues `tsc` misses — see memory `next-build-eslint-gotcha`)
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add components/admin/manage/ManualEditModal/ManualEditModal.tsx components/admin/manage/shell/AdminFullScreenShell.tsx components/admin/manage/shell/StickyAccordionItem.tsx components/nomination/EditNominationLayoutModal.tsx docs/features/admin-ops/architecture.md
git commit -m "docs(phase-d): deprecate superseded modals/shells; document manage modal + manifest"
```

---

## Final verification (before PR)

- [ ] `npx tsc --noEmit` — clean.
- [ ] `cd ops-runner && npm run typecheck && npm test` — clean.
- [ ] `npx jest schemas/admin-ops lib/nomination services/admin components/admin/manage hooks/queries components/admin/seeding` — green.
- [ ] `npx next lint` — clean (no new disable-directives for unregistered rules).
- [ ] Manual (testnet): open Manage from the nomination pencil → edit a content section (add/edit/delete) + rename a title + toggle a section's visibility + toggle hide-page → Save → confirm N content jobs + 1 page_config job all succeed (pills), page reloads, changes persist; verify hide-page 404 for non-admins + admin banner.
- [ ] PR to `develop`. If Phase C (#1907) changed in review, rebase onto updated C first.

---

## Self-review notes (author)

- **Spec coverage:** §2 scope → Tasks 5/7 (content cards + Page-Layout). §4 manifest → Task 2. §5 modal → Tasks 5-6. §6 page-layout + hide-page → Tasks 7/9. §7 save API → Tasks 3-4. §8 entry point + deprecation → Tasks 8/10. §9 testing → folded into each task + final sweep. §10 tech-debt → already recorded; Task 10 cross-references.
- **Type consistency:** `NominationSectionId`/`NominationPageConfig` flow from `schemas/admin-ops` (Task 1) → manifest (Task 2) → all consumers. `SaveJobResult`/`runContentSaveJob`/`runPageConfigSaveJob` defined in Task 3, consumed in Tasks 3-4. `SectionSaveInput` union defined in Task 4, used in Task 5's `save()`.
- **Deferred (per spec, in tech-debt):** Tier-2/Tier-3 fold-in; removal of deprecated code; inline-editor decoupling; page_config↔content key rename.
