# Nomination Seeding UI (Seeding Service Phase 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make all 5 enabled nomination seeding sections (`why_this_matters`, `topics_questions`, `embedded_media`, `updates`, `catalysts`) generate + save end-to-end through the Phase-3 async `/api/v2/admin/seed` worker pipeline, driven from the existing `SeedingModal`.

**Architecture:** Two halves. (a) **Backend coverage** — for each new section add a shared zod output schema (`schemas/seeding/*`), an `ai_prompt_registry` entry, an `ai_prompts` seed-migration row, a shared admin-ops write schema (`schemas/admin-ops/*`), a worker `WRITE_TABLE_POLICY` entry, and a `seedSectionRegistry` `formatRows`. Expand server-side `buildSeedVariables` to 4 vars. (b) **Client rewire** — a thin `seedClient` (submit→poll) plus per-section `resultToRows`/`rowsToData` adapters drive `useSeedingFlow`'s generate + save through `/api/v2/admin/seed`; the legacy `SaveOperation`/`buildPayload`/parser generate-save path and the prompt fetch are removed; prompt editing is inert (deferred to Phase 5); attribution is resolved server-side from the `postAsDlogos` toggle.

**Tech Stack:** Next.js (Pages Router) + TypeScript, Supabase, zod v3, Jest 30 + jsdom + `@testing-library/react`, the `ops-runner` worker (tsx + Jest, CommonJS).

## Global Constraints

- **Shared contract files** (`schemas/seeding/*`, `schemas/admin-ops/*`, `constants/ai_prompt_registry.ts`) import **only `zod`** (v3) — never app/worker code, never SDKs. The worker reaches them via `ops-runner/src/shared.ts` (relative bridge), **never the `@/` alias**. The Next app uses the `@/` alias.
- **No `import "server-only"`** anywhere (banned — hard-fails `next build` in this Pages-Router app).
- **`services/opsRunner` is server-only** by convention (no browser→worker calls, no `NEXT_PUBLIC_`). The browser only ever calls the Next route `/api/v2/admin/seed`.
- **Paste-from-Claude is commented out, not deleted** (human decision 2026-06-17). The rewire comments out the paste wiring in `useSeedingFlow.ts` and the paste UI in `ReviewStep.tsx`, each behind a `// TODO(Phase 7): remove with utils/ai/* legacy stack` marker, so the legacy `utils/ai/*` parser stack is off the active path now and Phase 7 deletes it cleanly. The **prompt editor** is different: per spec it stays *present but inert* (visible, no network) — do NOT comment it out.
- **Attribution is resolved server-side** (`resolveAuthorId` in the seed route) from the `postAsDlogos` flag. The browser never supplies an author/profile id; the worker does no identity lookup.
- **Queued + poll everywhere:** submit returns `{ jobId }`; poll `GET /api/v2/admin/seed?jobId=` until `succeeded`/`failed`.
- **Seeded prompt template `{{tokens}}` must be a subset of the 4 hydrated vars** `{podcast_name, podcast_description, nominee_name, x_handle}`, and a prompt key's `declaredVars` must list exactly the tokens its template uses. The worker's `interpolate` throws on any `{{token}}` not supplied; `assemblePrompt` throws on any missing `declaredVar`; `buildSeedVariables` throws on any empty declared var.
- **`embedded_media` writes are INSERT-only** (decided 2026-06-17): the unique key `(podcast_id, x_handle, asset_url)` was dropped in migration `20251217180633` and not re-added, so upsert is impossible without a risky schema change. Re-seed idempotency for `embedded_media` is deferred to tech debt (same tradeoff already accepted for `updates`). `catalysts` keeps upsert on its existing unique key `(podcast_id, x_handle, name)`.
- **`x_handle` hydrated variable is bare** (no leading `@`); templates render `@{{x_handle}}`. (The `ctx.x_handle` used for DB row columns stays normalized to `@lowercase` — a separate value.)
- **Commit gate (every commit):** `npm run build && npx tsc --noEmit && npx jest`. Tasks touching `ops-runner/` additionally gate on `cd ops-runner && npm run typecheck && npm test`. The migration task additionally gates on `MIGRATION_BASE=dLogos npm run migrations:check-order`. During iteration you may run targeted `npx jest <path>` for speed, but the full gate must pass before each commit.
- **The human pushes branches / opens PRs.** Remote is `dLogos` (not `origin`). One PR for the whole phase. Do not push or open PRs.
- Record tech debt continually in `docs/tech-debt.md`.

---

## File Structure

**Shared contracts (new):**
- `schemas/seeding/embeddedMedia.ts`, `schemas/seeding/updates.ts`, `schemas/seeding/catalysts.ts` — generation output schemas (zod-only).
- `schemas/admin-ops/podcastEmbeddedMedia.ts`, `schemas/admin-ops/nominationUpdates.ts` — write row schemas (zod-only, `.strict()`).

**Shared contracts (modified):**
- `schemas/seeding/index.ts`, `schemas/admin-ops/index.ts` — barrel exports.
- `schemas/admin-ops/nominationCatalysts.ts` — add `comment`.
- `constants/ai_prompt_registry.ts` — 3 new prompt keys + entries.
- `constants/seedSectionRegistry.ts` — 3 new `formatRows` + local `inferAssetTypeFromUrl`.
- `services/seeding/hydrateVariables.ts` — expand to 4 vars.

**Worker (modified):**
- `ops-runner/src/services/writes/policy.ts` — 2 new table policies (catalysts picks up `comment` via the shared schema).

**Migration (new):**
- `supabase/migrations/20260617000000_seed_nomination_prompts.sql` — INSERT 3 `ai_prompts` rows.

**App client (new):**
- `components/admin/manage/SeedingModal/seedClient.ts` — submit/poll client over `/api/v2/admin/seed`.
- `components/admin/manage/SeedingModal/sectionAdapters.ts` — per-section `resultToRows`/`rowsToData`.

**App client (modified):**
- `components/admin/manage/SeedingModal/useSeedingFlow.ts` — rewire generate/save; remove prompt fetch + `adminProfileId`; inert prompt editor; comment out paste-from-Claude wiring.
- `components/admin/manage/SeedingModal/steps/ReviewStep.tsx` — comment out paste-from-Claude UI; drop `adminProfileId` toggle-disable.

**Docs:**
- `CLAUDE.md` — "Adding a new seeding section" recipe.
- `docs/tech-debt.md` — resolve/defer entries.

**Tests (new):**
- `services/seeding/__tests__/hydrateVariables.test.ts`
- `schemas/seeding/__tests__/seedSchemas.test.ts`
- `constants/__tests__/aiPromptRegistry.test.ts`
- `schemas/admin-ops/__tests__/adminOpsSchemas.test.ts`
- `ops-runner/src/__tests__/writesPolicyValidate.test.ts` (extend existing)
- `constants/__tests__/seedSectionRegistry.test.ts` (extend existing)
- `components/admin/manage/SeedingModal/__tests__/seedClient.test.ts`
- `components/admin/manage/SeedingModal/__tests__/sectionAdapters.test.ts`
- `components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx`
- `components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx`

---

## Task 1: Expand `buildSeedVariables` to 4 hydrated variables

**Files:**
- Modify: `services/seeding/hydrateVariables.ts`
- Test: `services/seeding/__tests__/hydrateVariables.test.ts`

**Interfaces:**
- Consumes: existing `SeedContext { podcast_id; x_handle }`, `SeedSection`, `promptRegistry`.
- Produces: `buildSeedVariables(supabase, section, context) => Promise<Record<string,string>>` now returning `{ podcast_name, podcast_description, nominee_name, x_handle }` (x_handle bare, podcast_description never empty).

- [ ] **Step 1: Write the failing test**

Create `services/seeding/__tests__/hydrateVariables.test.ts`:

```ts
import { buildSeedVariables, normalizeHandle } from "@/services/seeding/hydrateVariables";
import type { SeedSection } from "@/constants/seedSectionRegistry";
import type { SupabaseClient } from "@supabase/supabase-js";

// why_this_matters declares only [podcast_name, nominee_name]; used here because
// it exists before the new registry entries land in Task 2.
const section = { promptKey: "nomination.why_this_matters" } as SeedSection;

function makeSupabase(podcast: unknown, profile: unknown): SupabaseClient {
  return {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === "podcasts" ? podcast : profile,
            error: null,
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;
}

const ctx = { podcast_id: "p1", x_handle: "@Nominee" };

describe("buildSeedVariables", () => {
  it("returns all four hydrated variables with x_handle bared", async () => {
    const sb = makeSupabase(
      { name: "My Show", description: "A great show" },
      { first_name: "Jane", last_name: "Doe" },
    );
    const vars = await buildSeedVariables(sb, section, ctx);
    expect(vars).toEqual({
      podcast_name: "My Show",
      podcast_description: "A great show",
      nominee_name: "Jane Doe",
      x_handle: "nominee",
    });
  });

  it("falls back to a non-empty description placeholder", async () => {
    const sb = makeSupabase(
      { name: "My Show", description: "   " },
      { first_name: "Jane", last_name: "Doe" },
    );
    const vars = await buildSeedVariables(sb, section, ctx);
    expect(vars.podcast_description).toBe("(no description available)");
  });

  it("throws when the podcast is missing", async () => {
    const sb = makeSupabase(null, { first_name: "Jane", last_name: "Doe" });
    await expect(buildSeedVariables(sb, section, ctx)).rejects.toThrow(/podcast not found/);
  });

  it("throws when the nominee profile is missing", async () => {
    const sb = makeSupabase({ name: "My Show", description: "x" }, null);
    await expect(buildSeedVariables(sb, section, ctx)).rejects.toThrow(/nominee profile not found/);
  });

  it("throws via the declared-vars guard when nominee name is empty", async () => {
    const sb = makeSupabase(
      { name: "My Show", description: "x" },
      { first_name: null, last_name: null },
    );
    await expect(buildSeedVariables(sb, section, ctx)).rejects.toThrow(/declared vars/);
  });

  it("normalizeHandle adds a leading @ and lowercases", () => {
    expect(normalizeHandle("Foo")).toBe("@foo");
    expect(normalizeHandle("@Bar")).toBe("@bar");
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest services/seeding/__tests__/hydrateVariables.test.ts`
Expected: FAIL — the first test fails because `buildSeedVariables` currently returns only `{ podcast_name, nominee_name }` (no `podcast_description`/`x_handle`).

- [ ] **Step 3: Expand the implementation**

In `services/seeding/hydrateVariables.ts`, change the podcast select to include `description` and build all four vars. Replace the podcast query + the `variables` object:

```ts
  const { data: podcast } = await supabase
    .from("podcasts")
    .select("name, description")
    .eq("id", context.podcast_id)
    .maybeSingle();
  if (!podcast) {
    throw new Error(`[buildSeedVariables] podcast not found for id=${context.podcast_id}`);
  }
  if (!podcast.name) {
    throw new Error(`[buildSeedVariables] podcast has no name for id=${context.podcast_id}`);
  }
```

```ts
  const variables: Record<string, string> = {
    podcast_name: podcast.name,
    podcast_description: (podcast.description ?? "").trim() || "(no description available)",
    nominee_name: nomineeName,
    // Bare handle for prompt templates that render `@{{x_handle}}`. The DB row
    // x_handle column uses the normalized `@lowercase` form from ctx — a
    // separate value finalized in seedSectionRegistry.formatRows.
    x_handle: context.x_handle.replace(/^@/, ""),
  };
```

Leave the declared-vars guard block unchanged.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx jest services/seeding/__tests__/hydrateVariables.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add services/seeding/hydrateVariables.ts services/seeding/__tests__/hydrateVariables.test.ts
git commit -m "feat(seed): hydrate four nomination prompt variables"
```

---

## Task 2: Shared generation output schemas + registry entries

**Files:**
- Create: `schemas/seeding/embeddedMedia.ts`, `schemas/seeding/updates.ts`, `schemas/seeding/catalysts.ts`
- Modify: `schemas/seeding/index.ts`, `constants/ai_prompt_registry.ts`
- Test: `schemas/seeding/__tests__/seedSchemas.test.ts`, `constants/__tests__/aiPromptRegistry.test.ts`

**Interfaces:**
- Produces: `EmbeddedMediaSchema` (`{items:[{url,description}]}`), `UpdatesSchema` (`{updates:[{title,content}]}`), `CatalystsSchema` (`{catalysts:[{name,comment,descriptor,social_url,image_url}]}`); `PromptKey` union extended with `nomination.embedded_media | nomination.updates | nomination.catalysts`; `promptRegistry` entries with `declaredVars: ["podcast_name","podcast_description","nominee_name","x_handle"]`.
- Consumed by: Task 5 (`formatRows`), Task 6 (migration tokens), Task 8 (adapters), and the worker's `aiGenerate` handler (validates output against `outputSchema`).

- [ ] **Step 1: Write the failing schema test**

Create `schemas/seeding/__tests__/seedSchemas.test.ts`:

```ts
import { EmbeddedMediaSchema } from "@/schemas/seeding/embeddedMedia";
import { UpdatesSchema } from "@/schemas/seeding/updates";
import { CatalystsSchema } from "@/schemas/seeding/catalysts";

describe("EmbeddedMediaSchema", () => {
  it("accepts a valid items array", () => {
    const r = EmbeddedMediaSchema.parse({ items: [{ url: "https://x.com/a/1", description: "note" }] });
    expect(r.items).toHaveLength(1);
  });
  it("rejects an empty items array", () => {
    expect(() => EmbeddedMediaSchema.parse({ items: [] })).toThrow();
  });
  it("rejects a non-url", () => {
    expect(() => EmbeddedMediaSchema.parse({ items: [{ url: "nope", description: "x" }] })).toThrow();
  });
});

describe("UpdatesSchema", () => {
  it("defaults an empty title and keeps content", () => {
    const r = UpdatesSchema.parse({ updates: [{ content: "Created" }] });
    expect(r.updates[0]).toEqual({ title: "", content: "Created" });
  });
  it("rejects more than five updates", () => {
    const many = Array.from({ length: 6 }, () => ({ content: "x" }));
    expect(() => UpdatesSchema.parse({ updates: many })).toThrow();
  });
});

describe("CatalystsSchema", () => {
  it("accepts a catalyst with required name + comment and defaults the rest", () => {
    const r = CatalystsSchema.parse({ catalysts: [{ name: "Jo", comment: "aligned" }] });
    expect(r.catalysts[0]).toEqual({
      name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "",
    });
  });
  it("rejects a catalyst missing comment", () => {
    expect(() => CatalystsSchema.parse({ catalysts: [{ name: "Jo" }] })).toThrow();
  });
  it("rejects an empty catalysts array", () => {
    expect(() => CatalystsSchema.parse({ catalysts: [] })).toThrow();
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest schemas/seeding/__tests__/seedSchemas.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Create the three schemas**

`schemas/seeding/embeddedMedia.ts`:

```ts
import { z } from "zod";

// Output of the nomination "What People Are Saying" (embedded media) section.
export const EmbeddedMediaItemSchema = z.object({
  url: z.string().trim().url().max(500),
  description: z.string().trim().min(1).max(1000),
});

export const EmbeddedMediaSchema = z.object({
  items: z.array(EmbeddedMediaItemSchema).min(1),
});

export type EmbeddedMediaItem = z.infer<typeof EmbeddedMediaItemSchema>;
export type EmbeddedMedia = z.infer<typeof EmbeddedMediaSchema>;
```

`schemas/seeding/updates.ts`:

```ts
import { z } from "zod";

// Output of the nomination "Updates" section.
export const UpdateItemSchema = z.object({
  title: z.string().trim().max(200).default(""),
  content: z.string().trim().min(1).max(10_000),
});

export const UpdatesSchema = z.object({
  updates: z.array(UpdateItemSchema).min(1).max(5),
});

export type UpdateItem = z.infer<typeof UpdateItemSchema>;
export type Updates = z.infer<typeof UpdatesSchema>;
```

`schemas/seeding/catalysts.ts`:

```ts
import { z } from "zod";

// Output of the nomination "Key Catalysts" section. `social_url`/`image_url`
// allow empty strings (the model returns "" when it can't verify a URL), so
// they are length-bounded strings rather than .url().
export const CatalystItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  comment: z.string().trim().min(1).max(1000),
  descriptor: z.string().trim().max(100).default(""),
  social_url: z.string().trim().max(500).default(""),
  image_url: z.string().trim().max(500).default(""),
});

export const CatalystsSchema = z.object({
  catalysts: z.array(CatalystItemSchema).min(1).max(8),
});

export type CatalystItem = z.infer<typeof CatalystItemSchema>;
export type Catalysts = z.infer<typeof CatalystsSchema>;
```

- [ ] **Step 4: Export them from the barrel**

Replace `schemas/seeding/index.ts` with:

```ts
export * from "./whyThisMatters";
export * from "./topicsQuestions";
export * from "./embeddedMedia";
export * from "./updates";
export * from "./catalysts";
```

- [ ] **Step 5: Run the schema test, confirm pass**

Run: `npx jest schemas/seeding/__tests__/seedSchemas.test.ts`
Expected: PASS.

- [ ] **Step 6: Write the failing registry test**

Create `constants/__tests__/aiPromptRegistry.test.ts`:

```ts
import { promptRegistry, isPromptKey } from "@/constants/ai_prompt_registry";

const NEW_KEYS = ["nomination.embedded_media", "nomination.updates", "nomination.catalysts"] as const;

describe("ai_prompt_registry", () => {
  it("recognizes the three new prompt keys", () => {
    for (const k of NEW_KEYS) expect(isPromptKey(k)).toBe(true);
  });
  it("declares the four hydrated variables for each new key", () => {
    for (const k of NEW_KEYS) {
      expect(promptRegistry[k].declaredVars).toEqual([
        "podcast_name", "podcast_description", "nominee_name", "x_handle",
      ]);
    }
  });
  it("attaches an output schema to each new key", () => {
    for (const k of NEW_KEYS) expect(promptRegistry[k].outputSchema).toBeDefined();
  });
});
```

- [ ] **Step 7: Run it to confirm it fails**

Run: `npx jest constants/__tests__/aiPromptRegistry.test.ts`
Expected: FAIL — keys not present / TS index error.

- [ ] **Step 8: Add the registry entries**

In `constants/ai_prompt_registry.ts`, extend the import, the `PromptKey` union, and the `promptRegistry`:

```ts
import {
  WhyThisMattersSchema,
  TopicsQuestionsSchema,
  EmbeddedMediaSchema,
  UpdatesSchema,
  CatalystsSchema,
} from "../schemas/seeding";

export type PromptKey =
  | "nomination.why_this_matters"
  | "nomination.topics_questions"
  | "nomination.embedded_media"
  | "nomination.updates"
  | "nomination.catalysts";
```

Add to the `promptRegistry` object (after the existing two entries):

```ts
  "nomination.embedded_media": {
    outputSchema: EmbeddedMediaSchema,
    declaredVars: ["podcast_name", "podcast_description", "nominee_name", "x_handle"],
  },
  "nomination.updates": {
    outputSchema: UpdatesSchema,
    declaredVars: ["podcast_name", "podcast_description", "nominee_name", "x_handle"],
  },
  "nomination.catalysts": {
    outputSchema: CatalystsSchema,
    declaredVars: ["podcast_name", "podcast_description", "nominee_name", "x_handle"],
  },
```

- [ ] **Step 9: Run both tests, confirm pass**

Run: `npx jest schemas/seeding/__tests__/seedSchemas.test.ts constants/__tests__/aiPromptRegistry.test.ts`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add schemas/seeding/ constants/ai_prompt_registry.ts constants/__tests__/aiPromptRegistry.test.ts
git commit -m "feat(seed): output schemas + registry entries for media/updates/catalysts"
```

---

## Task 3: Shared admin-ops write schemas (embedded_media, updates; extend catalysts)

**Files:**
- Create: `schemas/admin-ops/podcastEmbeddedMedia.ts`, `schemas/admin-ops/nominationUpdates.ts`
- Modify: `schemas/admin-ops/nominationCatalysts.ts` (add `comment`), `schemas/admin-ops/index.ts`
- Test: `schemas/admin-ops/__tests__/adminOpsSchemas.test.ts`

**Interfaces:**
- Produces: `podcastEmbeddedMediaInsertSchema`/`...UpdateSchema`, `nominationUpdatesInsertSchema`/`...UpdateSchema`, and `catalystsInsertSchema` now accepting `comment`. All `.strict()`. The insert schema field set for each table must exactly match the keys produced by that section's `formatRows` (Task 5).
- Consumed by: Task 4 (worker policy via `ops-runner/src/shared.ts`).

- [ ] **Step 1: Write the failing test**

Create `schemas/admin-ops/__tests__/adminOpsSchemas.test.ts`:

```ts
import { podcastEmbeddedMediaInsertSchema } from "@/schemas/admin-ops/podcastEmbeddedMedia";
import { nominationUpdatesInsertSchema } from "@/schemas/admin-ops/nominationUpdates";
import { catalystsInsertSchema } from "@/schemas/admin-ops/nominationCatalysts";

const uuid = "11111111-1111-1111-1111-111111111111";

describe("podcastEmbeddedMediaInsertSchema", () => {
  const good = {
    podcast_id: uuid, x_handle: "@n", asset_url: "https://x.com/a/1",
    description: "note", order: 0, status: "approved", asset_type: "media",
    show_on_podcast: false, show_on_speaker: false, show_on_nomination: true,
    creator_id: uuid, approver_id: uuid, approved_at: "2026-06-17T00:00:00.000Z",
  };
  it("accepts the full formatRows row shape", () => {
    expect(podcastEmbeddedMediaInsertSchema.safeParse(good).success).toBe(true);
  });
  it("rejects an unknown extra column (strict)", () => {
    expect(podcastEmbeddedMediaInsertSchema.safeParse({ ...good, bogus: 1 }).success).toBe(false);
  });
  it("rejects a bad status enum", () => {
    expect(podcastEmbeddedMediaInsertSchema.safeParse({ ...good, status: "live" }).success).toBe(false);
  });
});

describe("nominationUpdatesInsertSchema", () => {
  it("accepts a null title", () => {
    const r = nominationUpdatesInsertSchema.safeParse({
      podcast_id: uuid, x_handle: "@n", title: null, content: "hi", author_id: uuid,
    });
    expect(r.success).toBe(true);
  });
  it("rejects empty content", () => {
    expect(nominationUpdatesInsertSchema.safeParse({
      podcast_id: uuid, x_handle: "@n", title: null, content: "", author_id: uuid,
    }).success).toBe(false);
  });
});

describe("catalystsInsertSchema (comment added)", () => {
  it("accepts a comment field", () => {
    const r = catalystsInsertSchema.safeParse({
      podcast_id: uuid, x_handle: "@n", name: "Jo", comment: "aligned",
      descriptor: null, social_url: null, image_url: null, display_order: 0, created_by: uuid,
    });
    expect(r.success).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest schemas/admin-ops/__tests__/adminOpsSchemas.test.ts`
Expected: FAIL — new modules missing; catalysts rejects `comment` (strict).

- [ ] **Step 3: Create `podcastEmbeddedMedia.ts`**

```ts
import { z } from "zod";

// Insert schema for podcast_embedded_media nomination seed rows. The field set
// matches seedSectionRegistry.formatRows for embedded_media exactly (.strict()).
export const podcastEmbeddedMediaInsertSchema = z
  .object({
    podcast_id: z.string().uuid(),
    x_handle: z.string().min(1),
    asset_url: z.string().url().max(500),
    description: z.string().nullish(),
    order: z.number().int(),
    status: z.enum(["pending", "approved", "rejected"]),
    asset_type: z.enum(["media", "link"]),
    show_on_podcast: z.boolean(),
    show_on_speaker: z.boolean(),
    show_on_nomination: z.boolean(),
    creator_id: z.string().uuid().nullish(),
    approver_id: z.string().uuid().nullish(),
    approved_at: z.string().nullish(),
  })
  .strict();

export const podcastEmbeddedMediaUpdateSchema = podcastEmbeddedMediaInsertSchema.partial();

export type PodcastEmbeddedMediaInsert = z.infer<typeof podcastEmbeddedMediaInsertSchema>;
export type PodcastEmbeddedMediaUpdate = z.infer<typeof podcastEmbeddedMediaUpdateSchema>;
```

- [ ] **Step 4: Create `nominationUpdates.ts`**

```ts
import { z } from "zod";

// Insert schema for nomination_updates seed rows; matches formatRows exactly.
export const nominationUpdatesInsertSchema = z
  .object({
    podcast_id: z.string().uuid(),
    x_handle: z.string().min(1),
    title: z.string().max(200).nullish(),
    content: z.string().min(1),
    author_id: z.string().uuid().nullish(),
  })
  .strict();

export const nominationUpdatesUpdateSchema = nominationUpdatesInsertSchema.partial();

export type NominationUpdatesInsert = z.infer<typeof nominationUpdatesInsertSchema>;
export type NominationUpdatesUpdate = z.infer<typeof nominationUpdatesUpdateSchema>;
```

- [ ] **Step 5: Add `comment` to `nominationCatalysts.ts`**

In `schemas/admin-ops/nominationCatalysts.ts`, add the `comment` field to `catalystsInsertSchema` (place it after `name`):

```ts
    name: z.string().min(1).max(200),
    comment: z.string().nullish(),
    descriptor: z.string().nullish(),
```

(`catalystsUpdateSchema` is `.partial()` of the insert schema, so it picks up `comment` automatically.)

- [ ] **Step 6: Export the new schemas**

Replace `schemas/admin-ops/index.ts` with:

```ts
export * from "./topics";
export * from "./nominationCatalysts";
export * from "./podcastNominationMetadata";
export * from "./podcastEmbeddedMedia";
export * from "./nominationUpdates";
```

- [ ] **Step 7: Run the test, confirm pass**

Run: `npx jest schemas/admin-ops/__tests__/adminOpsSchemas.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add schemas/admin-ops/
git commit -m "feat(seed): admin-ops write schemas for embedded_media/updates; catalysts comment"
```

---

## Task 4: Worker write policies for the two new tables

**Files:**
- Modify: `ops-runner/src/services/writes/policy.ts`
- Test: `ops-runner/src/__tests__/writesPolicyValidate.test.ts` (extend)

**Interfaces:**
- Consumes: the shared admin-ops schemas via `ops-runner/src/shared.ts` (which already does `export * from "../../schemas/admin-ops"`).
- Produces: `WRITE_TABLE_POLICY.podcast_embedded_media` (insert-only) and `WRITE_TABLE_POLICY.nomination_updates` (insert-only). `nomination_catalysts` keeps `upsert` and now validates `comment`.

- [ ] **Step 1: Write the failing worker test**

Append to `ops-runner/src/__tests__/writesPolicyValidate.test.ts`:

```ts
const uuid = "11111111-1111-1111-1111-111111111111";

describe("new nomination seed tables", () => {
  it("accepts a valid podcast_embedded_media insert", () => {
    const res = validateOperations([{
      table: "podcast_embedded_media", action: "insert",
      rows: [{
        podcast_id: uuid, x_handle: "@n", asset_url: "https://x.com/a/1",
        description: "note", order: 0, status: "approved", asset_type: "media",
        show_on_podcast: false, show_on_speaker: false, show_on_nomination: true,
        creator_id: uuid, approver_id: uuid, approved_at: "2026-06-17T00:00:00.000Z",
      }],
    }]);
    expect(res.ok).toBe(true);
  });

  it("rejects upsert on podcast_embedded_media (insert-only)", () => {
    const res = validateOperations([{
      table: "podcast_embedded_media", action: "upsert", rows: [{}],
    }]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].error).toMatch(/action/i);
  });

  it("accepts a valid nomination_updates insert", () => {
    const res = validateOperations([{
      table: "nomination_updates", action: "insert",
      rows: [{ podcast_id: uuid, x_handle: "@n", title: null, content: "hi", author_id: uuid }],
    }]);
    expect(res.ok).toBe(true);
  });

  it("accepts a nomination_catalysts upsert carrying comment", () => {
    const res = validateOperations([{
      table: "nomination_catalysts", action: "upsert",
      rows: [{
        podcast_id: uuid, x_handle: "@n", name: "Jo", comment: "aligned",
        descriptor: null, social_url: null, image_url: null, display_order: 0, created_by: uuid,
      }],
    }]);
    expect(res.ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `cd ops-runner && npx jest writesPolicyValidate`
Expected: FAIL — unknown table `podcast_embedded_media`/`nomination_updates`; catalysts row rejected on `comment` (until Task 3's schema change is in the shared bridge — it is, since Task 3 is merged before this).

- [ ] **Step 3: Add the policy entries**

In `ops-runner/src/services/writes/policy.ts`, extend the import from `../../shared`:

```ts
import {
  topicsInsertSchema,
  topicsUpdateSchema,
  catalystsInsertSchema,
  catalystsUpdateSchema,
  whyThisMattersInsertSchema,
  whyThisMattersUpdateSchema,
  podcastEmbeddedMediaInsertSchema,
  podcastEmbeddedMediaUpdateSchema,
  nominationUpdatesInsertSchema,
  nominationUpdatesUpdateSchema,
} from "../../shared";
```

Add two entries to `WRITE_TABLE_POLICY`:

```ts
  podcast_embedded_media: {
    actions: ["insert"],
    insertSchema: podcastEmbeddedMediaInsertSchema,
    updateSchema: podcastEmbeddedMediaUpdateSchema,
    matchableColumns: ["id", "podcast_id", "x_handle", "asset_url", "creator_id", "show_on_nomination"],
  },
  nomination_updates: {
    actions: ["insert"],
    insertSchema: nominationUpdatesInsertSchema,
    updateSchema: nominationUpdatesUpdateSchema,
    matchableColumns: ["id", "podcast_id", "x_handle", "author_id"],
  },
```

- [ ] **Step 4: Run the worker test, confirm pass**

Run: `cd ops-runner && npx jest writesPolicyValidate`
Expected: PASS.

- [ ] **Step 5: Worker typecheck + full worker test**

Run: `cd ops-runner && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add ops-runner/src/services/writes/policy.ts ops-runner/src/__tests__/writesPolicyValidate.test.ts
git commit -m "feat(seed): worker write policies for podcast_embedded_media + nomination_updates"
```

---

## Task 5: `seedSectionRegistry` formatters for the three sections

**Files:**
- Modify: `constants/seedSectionRegistry.ts`
- Test: `constants/__tests__/seedSectionRegistry.test.ts` (extend)

**Interfaces:**
- Consumes: `EmbeddedMediaSchema`, `UpdatesSchema`, `CatalystsSchema`, `SeedWriteCtx`.
- Produces: `SEED_SECTIONS.embedded_media` (`action:'insert'`), `SEED_SECTIONS.updates` (`action:'insert'`), `SEED_SECTIONS.catalysts` (`action:'upsert'`, `onConflict:'podcast_id,x_handle,name'`). Each `formatRows(data, ctx)` validates `data` with the seed schema, unwraps the wrapper, maps to table rows, and stamps attribution + constant columns. Empty optional strings map to `null`.

- [ ] **Step 1: Write the failing test**

Append to `constants/__tests__/seedSectionRegistry.test.ts`:

```ts
describe("embedded_media formatRows", () => {
  it("maps items to insert rows with constants + attribution", () => {
    const rows = SEED_SECTIONS.embedded_media.formatRows(
      { items: [
        { url: "https://x.com/a/1", description: "tweet" },
        { url: "https://example.com/post", description: "blog" },
      ] },
      ctx,
    );
    expect(SEED_SECTIONS.embedded_media.action).toBe("insert");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      podcast_id: "p1", x_handle: "@nominee", asset_url: "https://x.com/a/1",
      description: "tweet", order: 0, status: "approved", asset_type: "media",
      show_on_podcast: false, show_on_speaker: false, show_on_nomination: true,
      creator_id: "admin-1", approver_id: "admin-1",
    });
    expect(typeof rows[0].approved_at).toBe("string");
    expect(rows[1]).toMatchObject({ asset_type: "link", order: 1 });
  });
  it("throws on invalid data", () => {
    expect(() => SEED_SECTIONS.embedded_media.formatRows({ items: [] }, ctx)).toThrow();
  });
});

describe("updates formatRows", () => {
  it("maps updates to insert rows with author + null title", () => {
    const rows = SEED_SECTIONS.updates.formatRows(
      { updates: [{ title: "", content: "Created" }, { title: "Why now", content: "Context" }] },
      ctx,
    );
    expect(SEED_SECTIONS.updates.action).toBe("insert");
    expect(rows).toEqual([
      { podcast_id: "p1", x_handle: "@nominee", title: null, content: "Created", author_id: "admin-1" },
      { podcast_id: "p1", x_handle: "@nominee", title: "Why now", content: "Context", author_id: "admin-1" },
    ]);
  });
});

describe("catalysts formatRows", () => {
  it("maps catalysts to upsert rows, empty strings to null, with display_order", () => {
    const rows = SEED_SECTIONS.catalysts.formatRows(
      { catalysts: [
        { name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" },
        { name: "Sam", comment: "vocal", descriptor: "Journalist", social_url: "https://x.com/sam", image_url: "" },
      ] },
      ctx,
    );
    expect(SEED_SECTIONS.catalysts.action).toBe("upsert");
    expect(SEED_SECTIONS.catalysts.onConflict).toBe("podcast_id,x_handle,name");
    expect(rows).toEqual([
      { podcast_id: "p1", x_handle: "@nominee", name: "Jo", comment: "aligned", descriptor: null, social_url: null, image_url: null, display_order: 0, created_by: "admin-1" },
      { podcast_id: "p1", x_handle: "@nominee", name: "Sam", comment: "vocal", descriptor: "Journalist", social_url: "https://x.com/sam", image_url: null, display_order: 1, created_by: "admin-1" },
    ]);
  });
  it("throws on invalid data", () => {
    expect(() => SEED_SECTIONS.catalysts.formatRows({ catalysts: [{ name: "x" }] }, ctx)).toThrow();
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest constants/__tests__/seedSectionRegistry.test.ts`
Expected: FAIL — `SEED_SECTIONS.embedded_media` etc. undefined.

- [ ] **Step 3: Add the formatters**

In `constants/seedSectionRegistry.ts`, extend the import line:

```ts
import {
  WhyThisMattersSchema,
  TopicsQuestionsSchema,
  EmbeddedMediaSchema,
  UpdatesSchema,
  CatalystsSchema,
} from "@/schemas/seeding";
```

Add the `inferAssetTypeFromUrl` helper above `SEED_SECTIONS` (ported from `pages/api/v2/admin/seed-nomination/embedded-media.ts`):

```ts
// X posts and YouTube clips render as media embeds; everything else is a link
// card. Conservative default on parse failure. (Ported from the legacy seeder.)
function inferAssetTypeFromUrl(url: string): "media" | "link" {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("x.com") || host.includes("twitter.com")) return "media";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "media";
    return "link";
  } catch {
    return "link";
  }
}
```

Add three entries to the `SEED_SECTIONS` object (after `topics_questions`):

```ts
  embedded_media: {
    promptKey: "nomination.embedded_media",
    table: "podcast_embedded_media",
    // INSERT-only: the (podcast_id,x_handle,asset_url) unique key was dropped in
    // migration 20251217180633, so upsert is impossible. Re-seed idempotency is
    // deferred (see docs/tech-debt.md).
    action: "insert",
    formatRows: (data, ctx) => {
      const d = EmbeddedMediaSchema.parse(data);
      const approved_at = new Date().toISOString();
      return d.items.map((m, idx) => ({
        podcast_id: ctx.podcast_id,
        x_handle: ctx.x_handle,
        asset_url: m.url,
        description: m.description,
        order: idx,
        status: "approved",
        asset_type: inferAssetTypeFromUrl(m.url),
        show_on_podcast: false,
        show_on_speaker: false,
        show_on_nomination: true,
        creator_id: ctx.attribution_id,
        approver_id: ctx.attribution_id,
        approved_at,
      }));
    },
  },
  updates: {
    promptKey: "nomination.updates",
    table: "nomination_updates",
    action: "insert",
    formatRows: (data, ctx) => {
      const d = UpdatesSchema.parse(data);
      return d.updates.map((u) => ({
        podcast_id: ctx.podcast_id,
        x_handle: ctx.x_handle,
        title: u.title ? u.title : null,
        content: u.content,
        author_id: ctx.attribution_id,
      }));
    },
  },
  catalysts: {
    promptKey: "nomination.catalysts",
    table: "nomination_catalysts",
    action: "upsert",
    onConflict: "podcast_id,x_handle,name",
    formatRows: (data, ctx) => {
      const d = CatalystsSchema.parse(data);
      return d.catalysts.map((c, idx) => ({
        podcast_id: ctx.podcast_id,
        x_handle: ctx.x_handle,
        name: c.name,
        comment: c.comment,
        descriptor: c.descriptor ? c.descriptor : null,
        social_url: c.social_url ? c.social_url : null,
        image_url: c.image_url ? c.image_url : null,
        display_order: idx,
        created_by: ctx.attribution_id,
      }));
    },
  },
```

- [ ] **Step 4: Run the test, confirm pass**

Run: `npx jest constants/__tests__/seedSectionRegistry.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add constants/seedSectionRegistry.ts constants/__tests__/seedSectionRegistry.test.ts
git commit -m "feat(seed): row formatters for embedded_media/updates/catalysts"
```

---

## Task 6: Seed the three `ai_prompts` rows (migration)

**Files:**
- Create: `supabase/migrations/20260617000000_seed_nomination_prompts.sql`

**Interfaces:**
- Produces: active `ai_prompts` rows for `nomination.embedded_media`, `nomination.updates`, `nomination.catalysts`. Templates reference only `{{podcast_name}}`, `{{podcast_description}}`, `{{nominee_name}}`, `{{x_handle}}` (matching `declaredVars` from Task 2). `ai_prompts` is already service-role only (granted at table creation), so no new grants are needed.

- [ ] **Step 1: Create the migration**

Create `supabase/migrations/20260617000000_seed_nomination_prompts.sql`:

```sql
-- Seed the active ai_prompts rows for the three remaining nomination seeding
-- sections (embedded_media, updates, catalysts). Prompt text ported from the
-- legacy utils/seedNomination/prompts/* and converted to {{token}} templates
-- whose tokens match each prompt key's declaredVars in ai_prompt_registry:
-- {{podcast_name}}, {{podcast_description}}, {{nominee_name}}, {{x_handle}}.
-- ai_prompts is service-role only (granted at table creation).
--
-- NOTE: tools is left as '[]' for now. Live web/X search (Grok search params,
-- Claude web_search tool) is NOT yet plumbed through the worker providers;
-- enabling it is tracked in docs/tech-debt.md. Generation works without it.
INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, variables, model_params, description)
VALUES
  (
    'nomination.embedded_media', 1, true,
    'You find real, currently-existing X (Twitter) posts and YouTube clips that show public interest in a podcast guest. Reference only content you believe exists; prefer recent, high-engagement material. Respond ONLY with the requested JSON.',
    E'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Find X (Twitter) posts and YouTube clips that the public is sharing about {{nominee_name}} or topics they are associated with — content that would convince a fan of "{{podcast_name}}" that this guest belongs on the show.\n\nFind a mix of:\n- Recent X posts (threads, viral takes, debates) involving or about @{{x_handle}}\n- YouTube clips of {{nominee_name}} speaking on relevant topics, or reactions to their work\n- Notable moments people are quoting or reacting to\n\nRequirements:\n- Prioritise recent (last 12 months) and high-engagement content.\n- Each item must be specific to {{nominee_name}} — generic podcast highlights do not qualify.\n- Mix platforms: aim for ~50/50 X posts vs YouTube clips.\n- Each item needs a real URL and a 1-2 sentence note on why it is notable.\n\nReturn 5 items.',
    'grok', 'grok-4', '[]'::jsonb,
    '["podcast_name","podcast_description","nominee_name","x_handle"]'::jsonb,
    '{"temperature": 0.5, "max_tokens": 2048}'::jsonb,
    'Nomination: embedded media (What People Are Saying)'
  ),
  (
    'nomination.updates', 1, true,
    'You are writing seed updates for the "Updates" timeline on a dLogos nomination page. Updates show momentum. Use emoji sparingly as category markers. Each update is 1-2 sentences max. Tone: factual and forward-leaning — reporting momentum, not begging for it. "Things are heating up!" is not an update. "15 supporters in 48 hours since [event]" is. Reference real, dateable things only. Respond ONLY with the requested JSON.',
    E'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Generate 2 initial seed updates for a newly-created nomination.\n- Update 1: a creation announcement ("🚀 Nomination created: …")\n- Update 2: a zeitgeist context hook ("📡 Why now: …") citing something real and recent.\n\nEach update:\n- "title" — optional, <=200 chars; can be an empty string\n- "content" — 1-2 sentences, plain text, no markdown',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '["podcast_name","podcast_description","nominee_name","x_handle"]'::jsonb,
    '{"temperature": 0.5, "max_tokens": 1024}'::jsonb,
    'Nomination: updates timeline seeds'
  ),
  (
    'nomination.catalysts', 1, true,
    'You are identifying potential Key Catalysts — individuals or organizations with public platforms who could credibly amplify a dLogos nomination. Only include catalysts with real, discoverable reasons for alignment with THIS specific pairing. Never include someone just because they are famous. Respond ONLY with the requested JSON.',
    E'NOMINATION: {{nominee_name}} (@{{x_handle}}) on {{podcast_name}}\nPODCAST DESCRIPTION: {{podcast_description}}\n\nTASK: Identify 3-5 Key Catalysts. For each:\n- "name" — full name (<=200 chars)\n- "comment" — 1 sentence on why they align with this pairing\n- "descriptor" — short role label, e.g. "Tech Journalist", "Policy Expert" (<=100 chars)\n- "social_url" — one verified public URL (X/Twitter profile preferred); empty string if you cannot verify one\n- "image_url" — leave as an empty string',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '["podcast_name","podcast_description","nominee_name","x_handle"]'::jsonb,
    '{"temperature": 0.5, "max_tokens": 2048}'::jsonb,
    'Nomination: key catalysts'
  )
ON CONFLICT (key, version) DO NOTHING;
```

- [ ] **Step 2: Run the migration-order check**

Run: `MIGRATION_BASE=dLogos npm run migrations:check-order`
Expected: PASS. If it fails (a later migration head exists on `dLogos/main` or `dLogos/develop`), rename the file to a 14-digit timestamp strictly later than that head and re-run until it passes.

- [ ] **Step 3: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add supabase/migrations/20260617000000_seed_nomination_prompts.sql
git commit -m "feat(seed): ai_prompts rows for embedded_media/updates/catalysts"
```

---

## Task 7: `seedClient` — submit + poll over `/api/v2/admin/seed`

**Files:**
- Create: `components/admin/manage/SeedingModal/seedClient.ts`
- Test: `components/admin/manage/SeedingModal/__tests__/seedClient.test.ts`

**Interfaces:**
- Produces:
  - `submitGenerate(sectionId: string, context: SeedClientContext, accessToken: string, providerOverride?: string) => Promise<string>` (returns `jobId`).
  - `submitSave(sectionId: string, data: unknown, context: SeedClientContext, accessToken: string, postAsDlogos?: boolean) => Promise<string>` (returns `jobId`).
  - `pollJob(jobId: string, accessToken: string, opts?: { intervalMs?: number; timeoutMs?: number }) => Promise<unknown>` (resolves with `result` on `succeeded`; throws on `failed`/timeout).
  - `type SeedClientContext = { podcast_id: string; x_handle: string }`.
- Consumed by: Task 9 (`useSeedingFlow`).

- [ ] **Step 1: Write the failing test**

Create `components/admin/manage/SeedingModal/__tests__/seedClient.test.ts`:

```ts
import { submitGenerate, submitSave, pollJob } from "../seedClient";

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

const ok = (data: unknown) => ({ ok: true, json: async () => ({ success: true, error: null, data }) });
const ctx = { podcast_id: "p1", x_handle: "@n" };

beforeEach(() => mockFetch.mockReset());

describe("submitGenerate", () => {
  it("POSTs a generate action and returns the jobId", async () => {
    mockFetch.mockResolvedValueOnce(ok({ jobId: "job-1", deduped: false }));
    const id = await submitGenerate("catalysts", ctx, "tok");
    expect(id).toBe("job-1");
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/v2/admin/seed");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ action: "generate", section_id: "catalysts", context: ctx });
  });
});

describe("submitSave", () => {
  it("POSTs a save action with data + postAsDlogos", async () => {
    mockFetch.mockResolvedValueOnce(ok({ jobId: "job-2", deduped: false }));
    const id = await submitSave("updates", { updates: [] }, ctx, "tok", false);
    expect(id).toBe("job-2");
    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(body).toMatchObject({
      action: "save", section_id: "updates", data: { updates: [] }, context: ctx, postAsDlogos: false,
    });
  });
});

describe("pollJob", () => {
  it("resolves with the result once the job succeeds", async () => {
    mockFetch
      .mockResolvedValueOnce(ok({ status: "running" }))
      .mockResolvedValueOnce(ok({ status: "succeeded", result: { items: [1] } }));
    const result = await pollJob("job-1", "tok", { intervalMs: 1, timeoutMs: 1000 });
    expect(result).toEqual({ items: [1] });
    expect(mockFetch.mock.calls[0][0]).toBe("/api/v2/admin/seed?jobId=job-1");
  });

  it("throws with the worker error when the job fails", async () => {
    mockFetch.mockResolvedValueOnce(ok({ status: "failed", error: "boom" }));
    await expect(pollJob("job-1", "tok", { intervalMs: 1, timeoutMs: 1000 })).rejects.toThrow("boom");
  });

  it("throws on timeout", async () => {
    mockFetch.mockResolvedValue(ok({ status: "running" }));
    await expect(pollJob("job-1", "tok", { intervalMs: 1, timeoutMs: 5 })).rejects.toThrow(/timed out/i);
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/seedClient.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `seedClient.ts`**

```ts
// components/admin/manage/SeedingModal/seedClient.ts
// Browser-side client for the async seeding pipeline. Submits generate/save
// jobs to the Next route /api/v2/admin/seed and polls until the job resolves.
// Never talks to the worker directly — the route owns hydration, attribution,
// and the worker call.

export type SeedClientContext = { podcast_id: string; x_handle: string };

const DEFAULT_INTERVAL_MS = 1500;
const DEFAULT_TIMEOUT_MS = 120_000;

type JobLifecycle = "queued" | "running" | "succeeded" | "failed";
interface JobStatus {
  status: JobLifecycle;
  result?: unknown;
  error?: string | null;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function postSeed(body: Record<string, unknown>, accessToken: string): Promise<string> {
  const res = await fetch("/api/v2/admin/seed", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error || `HTTP ${res.status}`);
  const jobId = json.data?.jobId as string | undefined;
  if (!jobId) throw new Error("seed submit returned no jobId");
  return jobId;
}

export function submitGenerate(
  sectionId: string,
  context: SeedClientContext,
  accessToken: string,
  providerOverride?: string,
): Promise<string> {
  return postSeed(
    {
      action: "generate",
      section_id: sectionId,
      context,
      ...(providerOverride ? { providerOverride } : {}),
    },
    accessToken,
  );
}

export function submitSave(
  sectionId: string,
  data: unknown,
  context: SeedClientContext,
  accessToken: string,
  postAsDlogos?: boolean,
): Promise<string> {
  return postSeed(
    {
      action: "save",
      section_id: sectionId,
      data,
      context,
      ...(typeof postAsDlogos === "boolean" ? { postAsDlogos } : {}),
    },
    accessToken,
  );
}

export async function pollJob(
  jobId: string,
  accessToken: string,
  opts: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<unknown> {
  const intervalMs = opts.intervalMs ?? DEFAULT_INTERVAL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  // Check first, then sleep — a job that is already done resolves immediately.
  for (;;) {
    const res = await fetch(`/api/v2/admin/seed?jobId=${encodeURIComponent(jobId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const json = await res.json();
    if (!res.ok || !json.success) throw new Error(json?.error || `HTTP ${res.status}`);
    const status = json.data as JobStatus;
    if (status.status === "succeeded") return status.result;
    if (status.status === "failed") throw new Error(status.error || "Seeding job failed");
    if (Date.now() > deadline) throw new Error("Seeding job timed out");
    await sleep(intervalMs);
  }
}
```

- [ ] **Step 4: Run the test, confirm pass**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/seedClient.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add components/admin/manage/SeedingModal/seedClient.ts components/admin/manage/SeedingModal/__tests__/seedClient.test.ts
git commit -m "feat(seed): browser seedClient (submit + poll) over /api/v2/admin/seed"
```

---

## Task 8: Per-section `resultToRows` / `rowsToData` adapters

**Files:**
- Create: `components/admin/manage/SeedingModal/sectionAdapters.ts`
- Test: `components/admin/manage/SeedingModal/__tests__/sectionAdapters.test.ts`

**Interfaces:**
- Produces: `getAdapter(sectionId: string) => SectionAdapter` where `SectionAdapter = { resultToRows(result: unknown): unknown[]; rowsToData(rows: unknown[]): unknown }`, with entries for all 5 enabled sections. `resultToRows` turns the worker generation output (wrapper object or single object) into the flat review rows the existing review components consume; `rowsToData` turns the edited review rows back into the seed-schema-shaped `data` the save route validates. `getAdapter` throws on unknown ids.
- Consumed by: Task 9 (`useSeedingFlow`).

- [ ] **Step 1: Write the failing test**

Create `components/admin/manage/SeedingModal/__tests__/sectionAdapters.test.ts`:

```ts
import { getAdapter } from "../sectionAdapters";

describe("sectionAdapters", () => {
  it("why_this_matters wraps a single object both ways", () => {
    const a = getAdapter("why_this_matters");
    const result = { why_this_matters: "because", sources: [{ title: "t", url: "https://e.com" }] };
    const rows = a.resultToRows(result);
    expect(rows).toEqual([result]);
    expect(a.rowsToData(rows)).toEqual(result);
  });

  it("topics_questions unwraps items and drops empty-titled rows on save", () => {
    const a = getAdapter("topics_questions");
    const rows = a.resultToRows({ items: [{ type: "question", title: "Why?", description: "d" }] });
    expect(rows).toEqual([{ type: "question", title: "Why?", description: "d" }]);
    const data = a.rowsToData([
      { id: "x", type: "question", title: "Why?", description: "d" },
      { type: "statement", title: "  ", description: "" },
    ]);
    expect(data).toEqual({ items: [{ type: "question", title: "Why?", description: "d" }] });
  });

  it("embedded_media unwraps items and strips ids on save", () => {
    const a = getAdapter("embedded_media");
    const rows = a.resultToRows({ items: [{ url: "https://x.com/1", description: "n" }] });
    expect(rows).toEqual([{ url: "https://x.com/1", description: "n" }]);
    const data = a.rowsToData([{ id: "row-1", url: "https://x.com/1", description: "n" }]);
    expect(data).toEqual({ items: [{ url: "https://x.com/1", description: "n" }] });
  });

  it("updates round-trips with a defaulted title", () => {
    const a = getAdapter("updates");
    const rows = a.resultToRows({ updates: [{ title: "", content: "c" }] });
    expect(rows).toEqual([{ title: "", content: "c" }]);
    expect(a.rowsToData([{ content: "c" }])).toEqual({ updates: [{ title: "", content: "c" }] });
  });

  it("catalysts unwraps and drops rows missing name or comment on save", () => {
    const a = getAdapter("catalysts");
    const rows = a.resultToRows({ catalysts: [{ name: "Jo", comment: "x", descriptor: "", social_url: "", image_url: "" }] });
    expect(rows).toHaveLength(1);
    const data = a.rowsToData([
      { name: "Jo", comment: "x", descriptor: "D", social_url: "", image_url: "" },
      { name: "", comment: "y" },
    ]) as { catalysts: unknown[] };
    expect(data.catalysts).toEqual([
      { name: "Jo", comment: "x", descriptor: "D", social_url: "", image_url: "" },
    ]);
  });

  it("throws on an unknown section id", () => {
    expect(() => getAdapter("nope")).toThrow();
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/sectionAdapters.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `sectionAdapters.ts`**

```ts
// components/admin/manage/SeedingModal/sectionAdapters.ts
// Bridges the worker's generation output (wrapper objects / single object) and
// the flat review-row arrays the existing review components edit. `resultToRows`
// feeds the review component after generate; `rowsToData` reshapes edited rows
// back into the seed schema the save route validates. Keyed by section_id so
// the review components stay unchanged.

export interface SectionAdapter {
  resultToRows: (result: unknown) => unknown[];
  rowsToData: (rows: unknown[]) => unknown;
}

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const arrOf = (v: unknown, key: string): unknown[] => {
  const a = asRecord(v)[key];
  return Array.isArray(a) ? a : [];
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export const SECTION_ADAPTERS: Record<string, SectionAdapter> = {
  why_this_matters: {
    resultToRows: (result) => [result],
    rowsToData: (rows) => rows[0] ?? {},
  },
  topics_questions: {
    resultToRows: (result) => arrOf(result, "items"),
    rowsToData: (rows) => ({
      items: rows
        .map(asRecord)
        .filter((r) => str(r.title).trim().length > 0)
        .map((r) => ({ type: r.type, title: r.title, description: str(r.description) })),
    }),
  },
  embedded_media: {
    resultToRows: (result) => arrOf(result, "items"),
    rowsToData: (rows) => ({
      items: rows.map(asRecord).map((r) => ({ url: r.url, description: r.description })),
    }),
  },
  updates: {
    resultToRows: (result) => arrOf(result, "updates"),
    rowsToData: (rows) => ({
      updates: rows.map(asRecord).map((r) => ({ title: str(r.title), content: r.content })),
    }),
  },
  catalysts: {
    resultToRows: (result) => arrOf(result, "catalysts"),
    rowsToData: (rows) => ({
      catalysts: rows
        .map(asRecord)
        .filter((r) => str(r.name).trim().length > 0 && str(r.comment).trim().length > 0)
        .map((r) => ({
          name: r.name,
          comment: r.comment,
          descriptor: str(r.descriptor),
          social_url: str(r.social_url),
          image_url: str(r.image_url),
        })),
    }),
  },
};

export function getAdapter(sectionId: string): SectionAdapter {
  const adapter = SECTION_ADAPTERS[sectionId];
  if (!adapter) throw new Error(`[sectionAdapters] no adapter for section_id: ${sectionId}`);
  return adapter;
}
```

- [ ] **Step 4: Run the test, confirm pass**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/sectionAdapters.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add components/admin/manage/SeedingModal/sectionAdapters.ts components/admin/manage/SeedingModal/__tests__/sectionAdapters.test.ts
git commit -m "feat(seed): per-section result/rows adapters for the seeding modal"
```

---

## Task 9: Rewire `useSeedingFlow` to the async seed API

**Files:**
- Modify: `components/admin/manage/SeedingModal/useSeedingFlow.ts`
- Modify: `components/admin/manage/SeedingModal/steps/ReviewStep.tsx` (comment out paste UI; drop `adminProfileId`)
- Test: `components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx`

**Interfaces:**
- Consumes: `submitGenerate`, `submitSave`, `pollJob` (Task 7); `getAdapter` (Task 8).
- Behavior changes (all other exported fields/handlers keep their names and signatures so `SeedingModal.tsx` / `steps/*` keep compiling unchanged):
  - **Generate** (`runGenerate`): `submitGenerate(s.id, { podcast_id, x_handle }, accessToken)` → `pollJob` → `getAdapter(s.id).resultToRows(result)` → set drafts + `generate: ready`. No prompt/provider override, no `variables`, no parser.
  - **Save** (`runAllApply`): per ready selected section, `getAdapter(s.id).rowsToData(drafts[s.id])` → `submitSave(s.id, data, ctx, accessToken, postAsDlogos[s.id])` → `pollJob` → `apply: done`/`error`; reload on any success (unchanged).
  - **Prompt fetch removed:** no `GET /api/v2/admin/ai/prompts`; `storedPrompts` still seeded from in-code defaults so the (now inert) editor renders. `adminProfileId` state + its fetch removed.
  - **Prompt editor inert:** `handleSavePromptEdits` makes no network call. The editor controls in `ConfigureStep.tsx` stay present + visible (do not touch `ConfigureStep.tsx`).
  - **Paste-from-Claude commented out:** the paste handlers/state/`utils/ai` imports in `useSeedingFlow.ts` and the paste UI in `ReviewStep.tsx` are commented out behind a `// TODO(Phase 7): remove with utils/ai/* legacy stack` marker (Step 8). The prompt editor is NOT paste — leave it inert-but-present.
- Untouched: `next/dynamic` lazy-load, `isDLogosEmail` gate (in `AdminManageTrigger`), `window.location.reload()` on save, the per-section review components (`WhyThisMattersReview`, `TopicsReview`, `MediaLinksReview`, `UpdatesReview`, `PeopleReview`), `ConfigureStep.tsx`/`GenerateStep.tsx`, and `ManualEditModal.tsx` (a separate component with its own paste/`adminProfileId` state).

- [ ] **Step 1: Write the failing test**

Create `components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx`:

```tsx
import { renderHook, act, waitFor } from "@testing-library/react";
import { useSeedingFlow } from "../useSeedingFlow";

jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: "tok", isLoading: false, error: null }),
}));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

const ok = (data: unknown) => ({ ok: true, json: async () => ({ success: true, error: null, data }) });

const props = {
  surface: "nomination" as const,
  context: { podcast_id: "p1", podcast_name: "Show", x_handle: "@n", nominee_name: "Jane" },
  initialSelected: ["catalysts"],
  onOpenChange: jest.fn(),
};

beforeEach(() => mockFetch.mockReset());

it("does not fetch legacy prompts on mount", async () => {
  renderHook(() => useSeedingFlow(props));
  // Allow effects to flush.
  await act(async () => {});
  const urls = mockFetch.mock.calls.map((c) => String(c[0]));
  expect(urls.some((u) => u.includes("/api/v2/admin/ai/prompts"))).toBe(false);
});

it("generates a section through the seed API and stores drafts", async () => {
  mockFetch
    .mockResolvedValueOnce(ok({ jobId: "g1", deduped: false }))                  // submitGenerate
    .mockResolvedValueOnce(ok({ status: "succeeded", result: {                    // pollJob
      catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }],
    } }));
  const { result } = renderHook(() => useSeedingFlow(props));
  await act(async () => { await result.current.runAllGenerate(); });
  await waitFor(() => expect(result.current.sectionState.catalysts.generate.kind).toBe("ready"));
  expect(result.current.drafts.catalysts).toHaveLength(1);
  const genBody = JSON.parse(mockFetch.mock.calls[0][1].body as string);
  expect(genBody).toMatchObject({ action: "generate", section_id: "catalysts" });
});

it("saves through the seed API and reloads on success", async () => {
  const reload = jest.fn();
  Object.defineProperty(window, "location", { value: { reload }, writable: true });
  mockFetch
    .mockResolvedValueOnce(ok({ jobId: "g1", deduped: false }))
    .mockResolvedValueOnce(ok({ status: "succeeded", result: {
      catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }],
    } }))
    .mockResolvedValueOnce(ok({ jobId: "s1", deduped: false }))                  // submitSave
    .mockResolvedValueOnce(ok({ status: "succeeded", result: { results: [{ items_affected: 1 }] } }));
  const { result } = renderHook(() => useSeedingFlow(props));
  await act(async () => { await result.current.runAllGenerate(); });
  await waitFor(() => expect(result.current.sectionState.catalysts.generate.kind).toBe("ready"));
  await act(async () => { await result.current.runAllApply(); });
  await waitFor(() => expect(result.current.sectionState.catalysts.apply.kind).toBe("done"));
  const saveBody = JSON.parse(mockFetch.mock.calls[2][1].body as string);
  expect(saveBody).toMatchObject({ action: "save", section_id: "catalysts", postAsDlogos: true });
  expect(saveBody.data.catalysts).toHaveLength(1);
  await act(async () => { result.current.handleClose(); });
  expect(reload).toHaveBeenCalled();
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx`
Expected: FAIL — the mount test fails (the legacy `GET /api/v2/admin/ai/prompts` still fires) and the generate/save tests fail (still hitting `/api/v2/admin/ai/generate` and `/api/v2/admin/save`).

- [ ] **Step 3: Add the new imports**

In `components/admin/manage/SeedingModal/useSeedingFlow.ts`, add near the other imports:

```ts
import { submitGenerate, submitSave, pollJob } from '@/components/admin/manage/SeedingModal/seedClient';
import { getAdapter } from '@/components/admin/manage/SeedingModal/sectionAdapters';
```

- [ ] **Step 4: Remove the legacy prompt fetch + `adminProfileId`**

Replace the mount `useEffect` (the one that calls `seedFromDefaults()` then fetches `/api/v2/admin/ai/prompts`) with a version that only seeds defaults (keep the inert editor populated):

```ts
  // Seed the prompt editor with in-code defaults. Editing is inert until Phase 5
  // (the dedicated ai_prompts admin API); the modal generates against the seeded
  // active ai_prompts rows server-side, so no prompt fetch happens here.
  useEffect(() => {
    const prefix = props.surface === 'podcast' ? 'podcast.' : 'nomination.';
    const map: Record<string, StoredPrompt> = {};
    for (const def of Object.values(AI_PROMPT_DEFAULTS_BY_KEY)) {
      if (!def.key.startsWith(prefix)) continue;
      map[def.key] = {
        key: def.key,
        user_prompt: def.user_prompt,
        system_prompt: def.system_prompt,
        output_structure: def.output_structure,
        default_provider: def.default_provider,
      };
    }
    setStoredPrompts(map);
  }, [props.surface]);
```

Remove the `adminProfileId` state declaration (`const [adminProfileId, setAdminProfileId] = useState<string | null>(null);`) and the `adminProfileId` entry in the returned object. (Leave `postAsDlogos` — it is still sent to the save route.)

- [ ] **Step 5: Make the prompt editor inert**

Replace the body of `handleSavePromptEdits` with a no-network stub:

```ts
  // Prompt editing is deferred to Phase 5 (the dedicated ai_prompts admin API).
  // The controls remain visible but make no network calls.
  const handleSavePromptEdits = useCallback(async (sectionId: string) => {
    const section = sections.find((s) => s.id === sectionId);
    toast(`${section?.label ?? 'Prompt'}: editing arrives in Phase 5`);
    setOpenAccordionId('');
  }, [sections]);
```

- [ ] **Step 6: Rewire `runGenerate`**

Replace the entire `runGenerate` callback with:

```ts
  const runGenerate = useCallback(async (s: ManageSection) => {
    if (!accessToken) {
      updateGenerate(s.id, { kind: 'error', message: 'Not authenticated' });
      return;
    }
    updateGenerate(s.id, { kind: 'running' });
    const ctx = { podcast_id: props.context.podcast_id, x_handle: String(props.context.x_handle ?? '') };
    try {
      const jobId = await submitGenerate(s.id, ctx, accessToken);
      const result = await pollJob(jobId, accessToken);
      const rows = getAdapter(s.id).resultToRows(result);
      setDrafts((prev) => ({ ...prev, [s.id]: rows }));
      updateGenerate(s.id, { kind: 'ready', rows });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      updateGenerate(s.id, { kind: 'error', message: msg });
      toast.error(`${s.label}: ${msg}`, {
        action: { label: 'Copy', onClick: () => navigator.clipboard?.writeText(msg) },
      });
    }
  }, [accessToken, props.context.podcast_id, props.context.x_handle, updateGenerate]);
```

- [ ] **Step 7: Rewire `runAllApply`**

Replace the entire `runAllApply` callback with:

```ts
  const runAllApply = useCallback(async () => {
    if (!accessToken) return;
    setIsSaving(true);
    setSaveCompleted(false);
    setReviewOpenIds([]);
    const ctx = { podcast_id: props.context.podcast_id, x_handle: String(props.context.x_handle ?? '') };
    const targets = sections.filter(
      (s) => selected.has(s.id) && sectionState[s.id]?.generate.kind === 'ready',
    );
    if (targets.length === 0) {
      setIsSaving(false);
      toast('Nothing to save');
      return;
    }
    targets.forEach((s) => updateApply(s.id, { kind: 'running' }));
    // Each task catches its own error and returns whether it succeeded, so the
    // summary is computed from the returned outcomes — no race on async state.
    const outcomes = await Promise.all(
      targets.map(async (s): Promise<boolean> => {
        try {
          const data = getAdapter(s.id).rowsToData(drafts[s.id] ?? []);
          const postAs = s.save.attributable ? postAsDlogos[s.id] !== false : undefined;
          const jobId = await submitSave(s.id, data, ctx, accessToken, postAs);
          const result = await pollJob(jobId, accessToken);
          const count = ((result as { results?: Array<{ items_affected?: number }> })?.results?.[0]?.items_affected) ?? 0;
          updateApply(s.id, { kind: 'done', itemsCreated: count });
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          updateApply(s.id, { kind: 'error', message: msg });
          toast.error(`${s.label}: ${msg}`, {
            action: { label: 'Copy', onClick: () => navigator.clipboard?.writeText(msg) },
          });
          return false;
        }
      }),
    );
    if (outcomes.every(Boolean)) toast.success('Seeding complete');
    setIsSaving(false);
    setSaveCompleted(true);
  }, [accessToken, drafts, postAsDlogos, props.context.podcast_id, props.context.x_handle, sections, selected, sectionState, updateApply]);
```

- [ ] **Step 8: Comment out Paste-from-Claude (hook + ReviewStep)**

Paste-from-Claude is the only remaining consumer of the legacy `utils/ai/*` parser stack. Comment it out (do NOT delete) behind a `// TODO(Phase 7): remove with utils/ai/* legacy stack` marker, in two files. The **prompt editor** (`storedPrompts`/`edits`/`ensureEditState`/`overrides` read by `ConfigureStep.tsx`) is separate — leave it.

In `components/admin/manage/SeedingModal/useSeedingFlow.ts`, comment out, each behind the TODO marker:
- The `utils/ai` imports used only by paste: `assembleFullPrompt`/`RenderedPrompt`, `PARSER_SPECS`/`inferParserSection`, `fillTemplate`, and the `ApplyMode` type import.
- The paste/rendered state: `renderedPrompts`/`setRenderedPrompts` and `pasteDrawers`/`setPasteDrawers`.
- The paste callbacks: `clientSideRender`, `handlePasteClick`, `setPasteDrawerOpen`, `handleApplyPastedRows`, `parserSpecFor`, `assembledPromptFor`.
- Their entries in the returned object: `handlePasteClick`, `pasteDrawers`, `setPasteDrawerOpen`, `parserSpecFor`, `assembledPromptFor`, `handleApplyPastedRows`.

In `components/admin/manage/SeedingModal/steps/ReviewStep.tsx`:
- Comment out the `import { PasteFromClaudeDrawer } ...` line (TODO marker).
- In the destructure, remove `adminProfileId` and the paste fields (`handlePasteClick`, `parserSpecFor`, `pasteDrawers`, `setPasteDrawerOpen`, `assembledPromptFor`, `handleApplyPastedRows`). Keep `handleFooterAdd`, `drafts`, `postAsDlogos`, `setPostAsDlogos`, etc.
- Comment out the "Paste from Claude" `<Button>` block in `sectionFooter` (the `<Button ... onClick={() => handlePasteClick(s)}>Paste from Claude</Button>`).
- Comment out the entire `PasteFromClaudeDrawer` IIFE block at the bottom of the section body.
- The Post-as-dlogos `<Switch>` previously had `disabled={!adminProfileId}` — remove that prop (attribution is resolved server-side now, so the toggle is always enabled).

- [ ] **Step 9: Resolve remaining unused-symbol type/lint errors**

Run `npx tsc --noEmit`. Fix exactly what it reports — no more, no less. Likely items: drop the `SaveOperation` and `GenerateStats` type imports if now unused; if `overrides` is read by `ConfigureStep` but no longer written, declare it without a setter (`const [overrides] = useState<Record<string, PromptOverride | null>>({});`). Do not remove the prompt-editor state that `ConfigureStep.tsx` still consumes.

- [ ] **Step 10: Run the hook test, confirm pass**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 11: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add components/admin/manage/SeedingModal/useSeedingFlow.ts components/admin/manage/SeedingModal/steps/ReviewStep.tsx components/admin/manage/SeedingModal/__tests__/useSeedingFlow.test.tsx
git commit -m "feat(seed): rewire useSeedingFlow generate/save to async /admin/seed; comment out paste"
```

---

## Task 10: End-to-end pass over generate→review→save for the 5 sections

**Files:**
- Test: `components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx`

**Interfaces:**
- Consumes: `useSeedingFlow` (rewired), `seedClient`, `sectionAdapters`. No production code changes — this task is a verification deliverable that exercises all 5 sections through the modal flow with the network mocked at the Next route boundary.

- [ ] **Step 1: Write the E2E test**

Create `components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx`:

```tsx
import { renderHook, act, waitFor } from "@testing-library/react";
import { useSeedingFlow } from "../useSeedingFlow";

jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: "tok", isLoading: false, error: null }),
}));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;
const ok = (data: unknown) => ({ ok: true, json: async () => ({ success: true, error: null, data }) });

// Generation output per section (the wrapper shape the worker returns).
const GEN_RESULT: Record<string, unknown> = {
  why_this_matters: { why_this_matters: "Because this matters.", sources: [] },
  topics_questions: { items: [{ type: "question", title: "Why now?", description: "" }] },
  embedded_media: { items: [{ url: "https://x.com/a/1", description: "viral take" }] },
  updates: { updates: [{ title: "", content: "🚀 Nomination created" }] },
  catalysts: { catalysts: [{ name: "Jo", comment: "aligned", descriptor: "", social_url: "", image_url: "" }] },
};

// Route the mocked fetch by URL + body.action/section_id.
function install(section: string) {
  mockFetch.mockReset();
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === "/api/v2/admin/seed") {
      const body = JSON.parse((init?.body as string) ?? "{}");
      if (body.action === "generate") return ok({ jobId: `gen-${body.section_id}`, deduped: false });
      if (body.action === "save") return ok({ jobId: `save-${body.section_id}`, deduped: false });
    }
    if (typeof url === "string" && url.startsWith("/api/v2/admin/seed?jobId=")) {
      if (url.includes("jobId=gen-")) return ok({ status: "succeeded", result: GEN_RESULT[section] });
      if (url.includes("jobId=save-")) return ok({ status: "succeeded", result: { results: [{ items_affected: 1 }] } });
    }
    return ok({ status: "succeeded", result: {} });
  });
}

const baseProps = {
  surface: "nomination" as const,
  context: { podcast_id: "p1", podcast_name: "Show", podcast_description: "d", x_handle: "@n", nominee_name: "Jane" },
  onOpenChange: jest.fn(),
};

describe.each(["why_this_matters", "topics_questions", "embedded_media", "updates", "catalysts"])(
  "seeding flow E2E: %s",
  (section) => {
    it("generates then saves through the seed API", async () => {
      install(section);
      Object.defineProperty(window, "location", { value: { reload: jest.fn() }, writable: true });
      const { result } = renderHook(() => useSeedingFlow({ ...baseProps, initialSelected: [section] }));

      await act(async () => { await result.current.runAllGenerate(); });
      await waitFor(() => expect(result.current.sectionState[section].generate.kind).toBe("ready"));
      expect((result.current.drafts[section] ?? []).length).toBeGreaterThan(0);

      await act(async () => { await result.current.runAllApply(); });
      await waitFor(() => expect(result.current.sectionState[section].apply.kind).toBe("done"));

      const saveCall = mockFetch.mock.calls.find(
        (c) => c[0] === "/api/v2/admin/seed" && JSON.parse((c[1].body as string)).action === "save",
      );
      expect(saveCall).toBeDefined();
      const saveBody = JSON.parse(saveCall![1].body as string);
      expect(saveBody.section_id).toBe(section);
      expect(saveBody.data).toBeDefined();
    });
  },
);
```

- [ ] **Step 2: Run it to confirm it passes**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx`
Expected: PASS (5 parameterized cases). If a section fails, the adapter or flow for that section is wrong — fix the production code (Task 8/9), not the test.

- [ ] **Step 3: Run the full app suite**

Run: `npx jest`
Expected: PASS (no regressions across the app).

- [ ] **Step 4: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add components/admin/manage/SeedingModal/__tests__/seedingFlow.e2e.test.tsx
git commit -m "test(seed): E2E generate→save pass over the 5 nomination sections"
```

---

## Task 11: Documentation — "Adding a new seeding section" recipe + tech debt

**Files:**
- Modify: `CLAUDE.md`
- Modify: `docs/tech-debt.md`

**Interfaces:** Docs only. No tests.

- [ ] **Step 1: Confirm the admin seeding tracker needs no change**

These three sections already exist on the nomination page (they are pre-existing seedable sections), so they should already be present in `components/admin/seedingTracker/sections.ts` and the `get_admin_seeding_overview` RPC. Verify:

Run: `grep -nE "embedded_media|updates|catalysts|What People Are Saying|Key Catalysts" components/admin/seedingTracker/sections.ts`
Expected: matches present. If any of the three is genuinely missing, follow the "Admin Seeding Tracker" checklist in `CLAUDE.md` to add it (sections.ts entry + RPC flag migration). If all present (expected), no tracker change — note it in the PR description.

- [ ] **Step 2: Add the recipe to `CLAUDE.md`**

Under the "Admin Seeding Tracker" section (or adjacent to the ops-runner seeding docs), add:

```markdown
### Adding a new seeding section

Wiring a section into the new (ops-runner) seeding pipeline — the path behind the `SeedingModal` and `/api/v2/admin/seed`:

1. **Output schema** — `schemas/seeding/<section>.ts`: a zod schema for what generation returns (and what the review component edits). Import only `zod`. Export it from `schemas/seeding/index.ts`.
2. **Prompt registry** — `constants/ai_prompt_registry.ts`: add the `PromptKey` and an entry `{ outputSchema, declaredVars }`. `declaredVars` must be a subset of the hydrated variables and match the tokens used by the seeded prompt template.
3. **Prompt row** — a migration inserting the active `ai_prompts` row(s), with `{{token}}` templates whose tokens equal the prompt key's `declaredVars`, plus `provider`/`model`/`model_params`/`tools`. Run `MIGRATION_BASE=dLogos npm run migrations:check-order`.
4. **Hydration** — `services/seeding/hydrateVariables.ts`: ensure `buildSeedVariables` produces a non-empty value for every declared var.
5. **Write schema** — `schemas/admin-ops/<table>.ts`: a `.strict()` zod insert/update schema whose field set exactly matches the columns produced by `formatRows`. Export from `schemas/admin-ops/index.ts`. Zod-only; reachable from the worker via `ops-runner/src/shared.ts`.
6. **Worker policy** — `ops-runner/src/services/writes/policy.ts`: add a `WRITE_TABLE_POLICY` entry (allowed `actions`, the insert/update schemas, `matchableColumns`). Add a worker test.
7. **Row formatter** — `constants/seedSectionRegistry.ts`: a `SeedSection` `{ promptKey, table, action, onConflict?, formatRows }`. `formatRows` validates `data` with the seed schema, unwraps it, maps to table rows, and stamps attribution (`ctx.attribution_id`) + constant columns. Never trust the client for attribution/constants.
8. **Client adapter** — `components/admin/manage/SeedingModal/sectionAdapters.ts`: `resultToRows`/`rowsToData` converting between the generation wrapper and the review-row array.
9. **Registry membership** — make sure the section appears in `NOMINATION_SECTIONS` / `PODCAST_SECTIONS` with its review component.
10. **Admin tracker** — follow the "Admin Seeding Tracker" checklist above if the section is newly seedable.

Design + rationale: `docs/superpowers/specs/2026-06-17-nomination-seeding-ui-phase4-design.md` and the ops-runner seeding specs in `docs/superpowers/specs/`.
```

- [ ] **Step 3: Update `docs/tech-debt.md`**

Add entries:

```markdown
- **[RESOLVED] nomination_catalysts `comment` in admin-ops schema** (Phase 4) — `catalystsInsertSchema` now accepts `comment`; catalysts seeding writes the rationale.
- **seeding variable key reconciliation** (Phase 4, mostly resolved) — canonical seeding prompt variables for the new pipeline are snake_case: `podcast_name`, `podcast_description`, `nominee_name`, `x_handle` (bare), produced solely by `buildSeedVariables` server-side. The client-side camelCase `nominationVars` (`registry/nomination/_shared.ts`) still exists for the legacy paste / `ManualEditModal` path and retires with `utils/ai/*` in Phase 7.
- **embedded_media re-seed idempotency** (Phase 4, deferred) — `podcast_embedded_media` lost its `(podcast_id, x_handle, asset_url)` unique key in migration `20251217180633`, so the seed write is INSERT-only; re-seeding appends duplicates. Re-add a unique key (data-collision risk on existing rows) or add a scoped purge-before-insert to restore idempotency.
- **Live web/X search for seeding generation** (Phase 4, deferred) — `ai_prompts.tools` for the new prompts is `[]`; the worker providers don't yet plumb Grok search params / Claude `web_search`. embedded_media/updates/catalysts generate from model knowledge only until this lands. Wire provider tool/search support, then set `tools` on the rows.
- **seed_comments dependent write** (Phase 4, deferred) — still disabled; needs a dependent two-step write (resolve/create the topic, then insert `topic_comments`) the generic `/admin/write` can't express.
- **Legacy seeding stack retirement** (Phase 7) — `utils/ai/*`, `pages/api/v2/admin/seed-nomination/*`, `SaveOperation`/`buildPayload`. Paste-from-Claude is **commented out** (not deleted) in `useSeedingFlow.ts` + `ReviewStep.tsx` as of Phase 4 (behind `TODO(Phase 7)` markers); delete those blocks + `components/admin/manage/paste/*` here. (`ManualEditModal.tsx` has its own paste wiring — handle separately.)
```

- [ ] **Step 4: Commit**

```bash
npm run build && npx tsc --noEmit && npx jest
git add CLAUDE.md docs/tech-debt.md
git commit -m "docs(seed): add 'adding a seeding section' recipe + Phase 4 tech debt"
```

---

## Final verification (before requesting the whole-branch review)

- [ ] **Full app gate:** `npm run build && npx tsc --noEmit && npx jest` — all green.
- [ ] **Worker gate:** `cd ops-runner && npm run typecheck && npm test` — all green.
- [ ] **Migration order:** `MIGRATION_BASE=dLogos npm run migrations:check-order` — passes.
- [ ] **Manual smoke (optional, if a worker + DB are reachable):** open a nomination page as a dLogos admin, launch the seeding modal, generate all 5 sections, edit a row, save, confirm the page reloads with seeded content and rows are attributed correctly (toggle `postAsDlogos` off → admin attribution).
- [ ] Confirm no `import "server-only"` was introduced: `grep -rn "server-only" components/ services/ pages/api/v2/admin/seed.ts` → no matches.

## Self-Review (completed during planning)

- **Spec coverage:** Unit 1 (per-section artifacts) → Tasks 2–5; Unit 2 (migration) → Task 6; Unit 3 (hydrate) → Task 1; Unit 4 (prompt editing deferred/inert + no admin_profile_id) → Task 9 Steps 4–5; Unit 5 (seedClient + rewire + adapters) → Tasks 7–9; Unit 6 (CLAUDE.md recipe) → Task 11. Testing strategy → Tasks 1–10. Build gate → every commit step.
- **Deviation from spec (approved 2026-06-17):** `embedded_media` is INSERT-only, not upsert (the specced unique key does not exist in the DB). Captured in Global Constraints + tech debt.
- **Type consistency:** `getAdapter`/`SECTION_ADAPTERS`, `submitGenerate`/`submitSave`/`pollJob`, `formatRows`, `buildSeedVariables` signatures are used identically across the tasks that produce and consume them.
```
