# Post-as-@dlogosxyz Toggle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a per-modal "Post as @dlogosxyz" toggle (default ON) to admin seeding modals so admin-authored rows on Nomination, Podcast, and Speaker pages get attributed to `@dlogosxyz` by default and to the logged-in admin when toggled OFF.

**Architecture:** A shared server helper (`resolveAuthorId`) centralizes the ON/OFF decision and is wired into the seven endpoints that write rows with an author column. A reusable React component (`PostAsDlogosToggle`) renders the toggle in each modal and shows the live target (avatar + handle). The toggle's value rides on every relevant request body as `post_as_dlogos: boolean`. Server defaults missing field to `true` for back-compat with today's hardcoded `@dlogosxyz` for AI seeders.

**Tech Stack:** Next.js Pages Router (TypeScript), Supabase (`profiles` lookup), Zod (request validation), Jest + Testing Library (tests), Storybook (`@storybook/nextjs`).

**Spec:** [docs/superpowers/specs/2026-04-28-post-as-dlogos-toggle-design.md](../specs/2026-04-28-post-as-dlogos-toggle-design.md)

---

## File Structure

**New files:**
- `utils/admin/resolveAuthorId.ts` — server helper that maps `(supabase, postAsDlogos, adminAuthUid)` → profile id.
- `utils/admin/__tests__/resolveAuthorId.test.ts` — unit tests for the helper.
- `components/admin/PostAsDlogosToggle.tsx` — the visual toggle component.
- `components/admin/__tests__/PostAsDlogosToggle.test.tsx` — unit tests.
- `components/admin/PostAsDlogosToggle.stories.tsx` — Storybook stories.
- `hooks/admin/useCurrentAdminProfile.ts` — SWR hook returning `{ id, firstName, lastName, xHandle, imageUrl }` for the current admin (powers the OFF-state preview in the toggle).
- `pages/api/v2/admin/me.ts` — minimal endpoint returning the calling admin's profile fields needed by the toggle. (Note: the codebase doesn't expose this today; the toggle needs it.)

**Modified files (server):**
- `pages/api/v2/admin/seed-nomination/topics-questions.ts`
- `pages/api/v2/admin/seed-nomination/embedded-media.ts`
- `pages/api/v2/admin/seed-nomination/updates.ts`
- `pages/api/v2/admin/seed-nomination/catalysts.ts`
- `pages/api/v2/admin/seed-nomination/seed-comments.ts`
- `pages/api/v2/admin/topics/bulk.ts`
- `pages/api/v2/embedded-media/index.ts`

**Modified files (client):**
- `components/admin/AddTopicsDialog.tsx`
- `components/admin/SeedNominationModal/SeedNominationModal.tsx`
- `components/admin/SeedPageModal/SeedPageModal.tsx`
- `components/admin/SectionSeedDialog.tsx`
- `components/nomination/NominationCatalystsSection.tsx`
- `components/nomination/NominationUpdatesSection.tsx`
- `components/nomination/NominationEmbeddedMediaSection.tsx`
- `components/nomination/NominationWhatPeopleAreSayingSection.tsx`
- `components/nomination/ShapeDiscussionSection.tsx`
- `components/podcast/v3/V3PodcastPage.tsx` (each `<SectionSeedDialog>` mount + the `onSave` POSTs that hit `/api/v2/embedded-media`)

**Schemas / parsers (small additions):**
- The optional `post_as_dlogos` boolean is added to each endpoint's Zod `BodySchema`.

---

## Conventions (apply throughout)

- **Field name on the wire:** `post_as_dlogos: boolean` (snake_case to match other request fields like `force_regenerate`, `podcast_id`).
- **Default on server:** missing/undefined → `true` (preserves today's `@dlogosxyz`-as-seeder behavior for any caller that omits it).
- **Default on client:** every modal initializes its toggle state to `true`.
- **No silent fallback:** if either the seeder profile or the admin profile lookup fails, the endpoint returns 500 with a distinct error message. Do NOT fall back across roles.
- **Per-row `asked_by` precedence (in `topics/bulk` only):** when a topic row has `asked_by`, that resolved profile id wins regardless of the toggle.

---

## Task 1: Create `resolveAuthorId` server helper (TDD)

**Files:**
- Create: `utils/admin/resolveAuthorId.ts`
- Test: `utils/admin/__tests__/resolveAuthorId.test.ts`

- [ ] **Step 1: Write the failing test**

Create `utils/admin/__tests__/resolveAuthorId.test.ts`:

```ts
import { resolveAuthorId } from "../resolveAuthorId";

jest.mock("@/utils/seedNomination/seeder", () => ({
  getSeederProfileId: jest.fn(),
}));

import { getSeederProfileId } from "@/utils/seedNomination/seeder";

describe("resolveAuthorId", () => {
  const adminUid = "auth-uid-abc";

  function makeSupabase(adminProfileId: string | null) {
    const single = jest.fn().mockResolvedValue(
      adminProfileId
        ? { data: { id: adminProfileId }, error: null }
        : { data: null, error: { message: "not found" } }
    );
    const limit = jest.fn(() => ({ single }));
    const eq = jest.fn(() => ({ limit }));
    const select = jest.fn(() => ({ eq }));
    const from = jest.fn(() => ({ select }));
    return { from };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns seeder id when postAsDlogos is true", async () => {
    (getSeederProfileId as jest.Mock).mockResolvedValue("seeder-id");
    const supabase: any = makeSupabase("admin-profile-id");

    const id = await resolveAuthorId(supabase, true, adminUid);

    expect(id).toBe("seeder-id");
    expect(getSeederProfileId).toHaveBeenCalledWith(supabase);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("returns seeder id when postAsDlogos is undefined", async () => {
    (getSeederProfileId as jest.Mock).mockResolvedValue("seeder-id");
    const supabase: any = makeSupabase("admin-profile-id");

    const id = await resolveAuthorId(supabase, undefined, adminUid);

    expect(id).toBe("seeder-id");
  });

  it("returns the admin's profile id when postAsDlogos is false", async () => {
    const supabase: any = makeSupabase("admin-profile-id");

    const id = await resolveAuthorId(supabase, false, adminUid);

    expect(id).toBe("admin-profile-id");
    expect(supabase.from).toHaveBeenCalledWith("profiles");
    expect(getSeederProfileId).not.toHaveBeenCalled();
  });

  it("throws when admin profile not found", async () => {
    const supabase: any = makeSupabase(null);

    await expect(resolveAuthorId(supabase, false, adminUid)).rejects.toThrow(
      /admin profile/i
    );
  });

  it("propagates seeder lookup errors", async () => {
    (getSeederProfileId as jest.Mock).mockRejectedValue(
      new Error("Cannot find @dlogosxyz profile")
    );
    const supabase: any = makeSupabase("admin-profile-id");

    await expect(resolveAuthorId(supabase, true, adminUid)).rejects.toThrow(
      /@dlogosxyz/
    );
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest utils/admin/__tests__/resolveAuthorId.test.ts`
Expected: FAIL — module `../resolveAuthorId` not found.

- [ ] **Step 3: Write the helper**

Create `utils/admin/resolveAuthorId.ts`:

```ts
// utils/admin/resolveAuthorId.ts
//
// Resolves which profile id should be written as the row's author for an
// admin-initiated write. Toggle ON (or omitted) → @dlogosxyz seeder. Toggle
// OFF → the calling admin's own profile. Never falls back across roles —
// missing profiles throw, so the failure is loud and the row isn't written
// under the wrong identity.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getSeederProfileId } from "@/utils/seedNomination/seeder";

export async function resolveAuthorId(
  supabase: SupabaseClient,
  postAsDlogos: boolean | undefined,
  adminAuthUid: string
): Promise<string> {
  if (postAsDlogos === false) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("supabase_user_id", adminAuthUid)
      .limit(1)
      .single();
    if (error || !data?.id) {
      throw new Error(
        `[resolveAuthorId] Cannot find admin profile for supabase_user_id=${adminAuthUid}. Error: ${error?.message ?? "no row"}`
      );
    }
    return data.id;
  }
  return getSeederProfileId(supabase);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest utils/admin/__tests__/resolveAuthorId.test.ts`
Expected: PASS — all 5 cases green.

- [ ] **Step 5: Commit**

```bash
git add utils/admin/resolveAuthorId.ts utils/admin/__tests__/resolveAuthorId.test.ts
git commit -m "feat(admin): add resolveAuthorId helper for post-as-dlogos toggle"
```

---

## Task 2: Wire toggle into `seed-nomination/catalysts` endpoint

**Files:**
- Modify: `pages/api/v2/admin/seed-nomination/catalysts.ts`
- Test: `pages/api/v2/admin/seed-nomination/__tests__/catalysts.toggle.test.ts`

- [ ] **Step 1: Write the failing integration test**

Create `pages/api/v2/admin/seed-nomination/__tests__/catalysts.toggle.test.ts`:

```ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../catalysts";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/auth", () => ({
  getDeepAuthUserIds: jest.fn(() =>
    Promise.resolve({ supabaseUserId: "auth-uid-1", email: "admin@dlogos.xyz" })
  ),
}));

jest.mock("@/utils/utils", () => ({
  isDLogosEmail: jest.fn(() => true),
  formatTwitterHandle: jest.fn((h: string) => `@${h.replace(/^@/, "")}`),
}));

const purgeMock = jest.fn();
jest.mock("@/utils/seedNomination/idempotency", () => ({
  countAiSeededRows: jest.fn(() => Promise.resolve(0)),
  purgeAiSeededRows: (...args: any[]) => purgeMock(...args),
}));

jest.mock("@/utils/seedNomination/seeder", () => ({
  getSeederProfileId: jest.fn(() => Promise.resolve("seeder-id")),
}));

const upsertMock = jest.fn();
const fromServiceMock = jest.fn(() => ({
  upsert: (...args: any[]) => {
    upsertMock(...args);
    return { select: () => ({ data: [{ id: "row-1" }], error: null }) };
  },
}));

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => ({ from: jest.fn() })),
  createBackendServiceRoleClient: jest.fn(() => ({ from: fromServiceMock })),
}));

jest.mock("@/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(),
}));

import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";

describe("POST /api/v2/admin/seed-nomination/catalysts toggle", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    upsertMock.mockClear();
    purgeMock.mockClear();
  });

  function callApply(postAsDlogos: boolean | undefined) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        podcast_id: "11111111-1111-1111-1111-111111111111",
        x_handle: "@guest",
        mode: "apply",
        rows: [{ name: "Org A", descriptor: "Lab", social_url: "https://x.com/a" }],
        ...(postAsDlogos !== undefined ? { post_as_dlogos: postAsDlogos } : {}),
      },
    });
    return handler(req, res).then(() => res);
  }

  it("uses seeder id when toggle is true", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
    await callApply(true);

    expect(resolveAuthorId).toHaveBeenCalledWith(expect.anything(), true, "auth-uid-1");
    const insertedRows = upsertMock.mock.calls[0][0];
    expect(insertedRows[0].created_by).toBe("seeder-id");
  });

  it("uses admin profile id when toggle is false", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("admin-profile-id");
    await callApply(false);

    expect(resolveAuthorId).toHaveBeenCalledWith(expect.anything(), false, "auth-uid-1");
    const insertedRows = upsertMock.mock.calls[0][0];
    expect(insertedRows[0].created_by).toBe("admin-profile-id");
  });

  it("defaults to seeder id when toggle is omitted", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
    await callApply(undefined);

    expect(resolveAuthorId).toHaveBeenCalledWith(expect.anything(), undefined, "auth-uid-1");
    const insertedRows = upsertMock.mock.calls[0][0];
    expect(insertedRows[0].created_by).toBe("seeder-id");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/catalysts.toggle.test.ts`
Expected: FAIL — current handler ignores `post_as_dlogos` and always uses `getSeederProfileId`.

- [ ] **Step 3: Update `catalysts.ts` to use `resolveAuthorId`**

Edit `pages/api/v2/admin/seed-nomination/catalysts.ts`:

3a. Add import near other utility imports:

```ts
import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
```

3b. Add `post_as_dlogos` to the Zod schema (line 30-37):

```ts
const BodySchema = z.object({
  podcast_id: z.string().uuid(),
  x_handle: z.string().min(1),
  mode: z.enum(["legacy", "generate", "apply"]).optional().default("legacy"),
  force_regenerate: z.boolean().optional().default(false),
  prompt_override: z.string().optional(),
  rows: ApplyCatalystsSchema.optional(),
  post_as_dlogos: z.boolean().optional(),
});
```

3c. Pull the field out alongside the other parsed values (line 65):

```ts
const { podcast_id, x_handle, mode, force_regenerate, rows, post_as_dlogos } = parsed.data;
```

3d. Replace the existing `getSeederProfileId(supabase)` call (line 70) with `resolveAuthorId`. Capture both the chosen author id (used in the row) and the seeder id (still needed for idempotency lookup, since the idempotency window is "AI-seeded by `@dlogosxyz`"):

```ts
const seederId = await getSeederProfileId(supabase);
const authorId = await resolveAuthorId(supabase, post_as_dlogos, supabaseUserId);
const idempotencyMatch = { podcast_id, x_handle: normalizedHandle, created_by: seederId };
```

3e. Replace `created_by: seederId` with `created_by: authorId` in BOTH insert blocks (the `mode=apply` block at line 91 and the `mode=legacy` block at line 171):

```ts
created_by: authorId,
```

3f. Pull `supabaseUserId` from the existing auth block. The handler already calls `getDeepAuthUserIds(req)` (line 51) but only keeps `email`. Capture `supabaseUserId` too:

```ts
let adminEmail: string | undefined;
let supabaseUserId: string | undefined;
try {
  const ids = await getDeepAuthUserIds(req);
  adminEmail = ids.email;
  supabaseUserId = ids.supabaseUserId;
  if (!adminEmail && supabaseUserId) {
    const { data: profile } = await supabase
      .from("profiles").select("email").eq("supabase_user_id", supabaseUserId).single();
    adminEmail = profile?.email;
  }
} catch {
  return res.status(401).json(errorResponse("Authentication required"));
}
if (!adminEmail || !isDLogosEmail(adminEmail)) return res.status(403).json(errorResponse("Admin access required"));
if (!supabaseUserId) return res.status(401).json(errorResponse("Authentication required"));
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/catalysts.toggle.test.ts`
Expected: PASS — all 3 cases green.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/seed-nomination/catalysts.ts pages/api/v2/admin/seed-nomination/__tests__/catalysts.toggle.test.ts
git commit -m "feat(admin): wire post-as-dlogos toggle into catalysts seed endpoint"
```

---

## Task 3: Wire toggle into `seed-nomination/topics-questions` endpoint

**Files:**
- Modify: `pages/api/v2/admin/seed-nomination/topics-questions.ts`
- Test: `pages/api/v2/admin/seed-nomination/__tests__/topics-questions.toggle.test.ts`

- [ ] **Step 1: Write the failing test**

Create `pages/api/v2/admin/seed-nomination/__tests__/topics-questions.toggle.test.ts`. Follow the same pattern as Task 2's test, but assert that `creator_id` (the column on `topics`) is set correctly. Set up the test by mocking `resolveAuthorId` and the service-role insert:

```ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../topics-questions";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/auth", () => ({
  getDeepAuthUserIds: jest.fn(() =>
    Promise.resolve({ supabaseUserId: "auth-uid-1", email: "admin@dlogos.xyz" })
  ),
}));

jest.mock("@/utils/utils", () => ({
  isDLogosEmail: jest.fn(() => true),
  formatTwitterHandle: jest.fn((h: string) => `@${h.replace(/^@/, "")}`),
}));

jest.mock("@/utils/seedNomination/idempotency", () => ({
  countAiSeededRows: jest.fn(() => Promise.resolve(0)),
  purgeAiSeededRows: jest.fn(),
}));

jest.mock("@/utils/seedNomination/seeder", () => ({
  getSeederProfileId: jest.fn(() => Promise.resolve("seeder-id")),
}));

const insertMock = jest.fn();
const fromServiceMock = jest.fn(() => ({
  insert: (...args: any[]) => {
    insertMock(...args);
    return { select: () => ({ data: [{ id: "row-1" }], error: null }) };
  },
}));

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => ({ from: jest.fn() })),
  createBackendServiceRoleClient: jest.fn(() => ({ from: fromServiceMock })),
}));

jest.mock("@/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(),
}));

import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";

describe("POST /api/v2/admin/seed-nomination/topics-questions toggle", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    insertMock.mockClear();
  });

  function callApply(postAsDlogos: boolean | undefined) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        podcast_id: "11111111-1111-1111-1111-111111111111",
        x_handle: "@guest",
        mode: "apply",
        rows: [{ type: "question", title: "Why X?", description: null }],
        ...(postAsDlogos !== undefined ? { post_as_dlogos: postAsDlogos } : {}),
      },
    });
    return handler(req, res).then(() => res);
  }

  it("uses seeder id when toggle is true", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
    await callApply(true);
    const inserted = insertMock.mock.calls[0][0];
    expect(inserted[0].creator_id).toBe("seeder-id");
  });

  it("uses admin profile id when toggle is false", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("admin-profile-id");
    await callApply(false);
    const inserted = insertMock.mock.calls[0][0];
    expect(inserted[0].creator_id).toBe("admin-profile-id");
  });

  it("defaults to seeder id when toggle is omitted", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
    await callApply(undefined);
    const inserted = insertMock.mock.calls[0][0];
    expect(inserted[0].creator_id).toBe("seeder-id");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/topics-questions.toggle.test.ts`
Expected: FAIL — handler ignores `post_as_dlogos`.

- [ ] **Step 3: Update `topics-questions.ts`**

Apply the same five-step edit pattern from Task 2 (3a–3f) to `pages/api/v2/admin/seed-nomination/topics-questions.ts`:

- Import `resolveAuthorId`.
- Add `post_as_dlogos: z.boolean().optional()` to `BodySchema`.
- Capture `supabaseUserId` from the auth block.
- Compute `const authorId = await resolveAuthorId(supabase, post_as_dlogos, supabaseUserId);`.
- Keep `seederId` for the idempotency match.
- Replace `creator_id: seederId` with `creator_id: authorId` in every row insert (apply, legacy).

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/topics-questions.toggle.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/seed-nomination/topics-questions.ts pages/api/v2/admin/seed-nomination/__tests__/topics-questions.toggle.test.ts
git commit -m "feat(admin): wire post-as-dlogos toggle into topics-questions seed endpoint"
```

---

## Task 4: Wire toggle into `seed-nomination/embedded-media` endpoint

**Files:**
- Modify: `pages/api/v2/admin/seed-nomination/embedded-media.ts`
- Test: `pages/api/v2/admin/seed-nomination/__tests__/embedded-media.toggle.test.ts`

- [ ] **Step 1: Write the failing test**

Create the test file mirroring Task 2 / Task 3's structure. Assert `creator_id` and `approver_id` on the inserted `podcast_embedded_media` rows reflect the resolved author. Body shape:

```ts
body: {
  podcast_id: "11111111-1111-1111-1111-111111111111",
  x_handle: "@guest",
  mode: "apply",
  rows: [{ asset_url: "https://x.com/a/status/1", asset_type: "media", description: null }],
  ...(postAsDlogos !== undefined ? { post_as_dlogos: postAsDlogos } : {}),
}
```

Three test cases: `true` → seeder id on both columns; `false` → admin id on both columns; omitted → seeder id on both columns.

- [ ] **Step 2: Run the test — verify it fails**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/embedded-media.toggle.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update `embedded-media.ts`**

Apply the Task-2 pattern. Both `creator_id` and `approver_id` get `authorId`. Keep `seederId` for the idempotency lookup.

- [ ] **Step 4: Run the test — verify it passes**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/embedded-media.toggle.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/seed-nomination/embedded-media.ts pages/api/v2/admin/seed-nomination/__tests__/embedded-media.toggle.test.ts
git commit -m "feat(admin): wire post-as-dlogos toggle into embedded-media seed endpoint"
```

---

## Task 5: Wire toggle into `seed-nomination/updates` endpoint

**Files:**
- Modify: `pages/api/v2/admin/seed-nomination/updates.ts`
- Test: `pages/api/v2/admin/seed-nomination/__tests__/updates.toggle.test.ts`

- [ ] **Step 1: Write the failing test**

Mirror Task 3's pattern. Note: the column on `nomination_updates` is `author_id`. Body shape:

```ts
body: {
  podcast_id: "11111111-1111-1111-1111-111111111111",
  x_handle: "@guest",
  mode: "apply",
  rows: [{ title: "Update 1", body: "Lorem", source_url: null }],
  ...(postAsDlogos !== undefined ? { post_as_dlogos: postAsDlogos } : {}),
}
```

Three cases: assert `inserted[0].author_id` matches the expected resolved id.

- [ ] **Step 2: Run the test — verify it fails**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/updates.toggle.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update `updates.ts`**

Apply the Task-2 pattern. Replace `author_id: seederId` with `author_id: authorId` in every insert block.

- [ ] **Step 4: Run the test — verify it passes**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/updates.toggle.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/seed-nomination/updates.ts pages/api/v2/admin/seed-nomination/__tests__/updates.toggle.test.ts
git commit -m "feat(admin): wire post-as-dlogos toggle into updates seed endpoint"
```

---

## Task 6: Wire toggle into `seed-nomination/seed-comments` endpoint

**Files:**
- Modify: `pages/api/v2/admin/seed-nomination/seed-comments.ts`
- Test: `pages/api/v2/admin/seed-nomination/__tests__/seed-comments.toggle.test.ts`

This endpoint creates a pinned topic if missing AND inserts comments. Both writes carry an author column. Per the spec:

- The pinned topic itself (`topics.creator_id`) should always remain attributed to `@dlogosxyz` regardless of the toggle (the pinned topic is platform infrastructure, not user-authored content).
- Only the **comment rows** (`topic_comments.author_id`) follow the toggle.

- [ ] **Step 1: Write the failing test**

Mirror Task 3. Mock `getOrCreatePinnedTopic` (or stub the `topics` lookup to return an existing topic id) so the test focuses on the comment inserts. Assert:

```ts
// Toggle TRUE: comments authored by seeder
expect(commentInsertMock.mock.calls[0][0][0].author_id).toBe("seeder-id");
// Toggle FALSE: comments authored by admin
expect(commentInsertMock.mock.calls[0][0][0].author_id).toBe("admin-profile-id");
```

Body shape:

```ts
body: {
  podcast_id: "11111111-1111-1111-1111-111111111111",
  x_handle: "@guest",
  mode: "apply",
  rows: [{ content: "Looking forward to this." }],
  ...(postAsDlogos !== undefined ? { post_as_dlogos: postAsDlogos } : {}),
}
```

- [ ] **Step 2: Run the test — verify it fails**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/seed-comments.toggle.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update `seed-comments.ts`**

Apply the Task-2 pattern. Two important nuances:

3a. The `getOrCreatePinnedTopic` function (lines 40-74) writes `creator_id: seederId` for the pinned topic. **Leave this unchanged** — that row stays attributed to `@dlogosxyz`. Document inline with a comment:

```ts
// Pinned topic stays authored by @dlogosxyz regardless of the toggle —
// the topic itself is platform infrastructure, not admin-authored content.
```

3b. The comment inserts (look for `author_id: seederId`) get `author_id: authorId`.

- [ ] **Step 4: Run the test — verify it passes**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/seed-comments.toggle.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/seed-nomination/seed-comments.ts pages/api/v2/admin/seed-nomination/__tests__/seed-comments.toggle.test.ts
git commit -m "feat(admin): wire post-as-dlogos toggle into seed-comments endpoint"
```

---

## Task 7: Wire toggle into `seed-nomination/why-this-matters` endpoint

This endpoint writes to `podcast_nomination_metadata` which has no author column. Per the spec, the toggle is rendered as a no-op for this section — but the bundled modal (`SeedNominationModal`) still sends `post_as_dlogos` on every section's request body for wire-format consistency.

**Files:**
- Modify: `pages/api/v2/admin/seed-nomination/why-this-matters.ts`

- [ ] **Step 1: Add the field to the schema (no functional behavior change)**

Edit the file. Add `post_as_dlogos: z.boolean().optional()` to its Zod `BodySchema`. Do NOT use the value anywhere — there's no row column to apply it to. Add an inline comment:

```ts
// Accepted for wire-format consistency with other seed-nomination endpoints,
// but ignored here — `podcast_nomination_metadata` has no author column.
post_as_dlogos: z.boolean().optional(),
```

- [ ] **Step 2: Run all seed-nomination tests to confirm no regression**

Run: `npx jest pages/api/v2/admin/seed-nomination/__tests__/`
Expected: PASS for all existing + new tests.

- [ ] **Step 3: Commit**

```bash
git add pages/api/v2/admin/seed-nomination/why-this-matters.ts
git commit -m "chore(admin): accept post_as_dlogos field in why-this-matters for wire consistency"
```

---

## Task 8: Wire toggle into `admin/topics/bulk` endpoint

**Files:**
- Modify: `pages/api/v2/admin/topics/bulk.ts`
- Test: `pages/api/v2/admin/topics/__tests__/bulk.toggle.test.ts`

This endpoint already resolves a per-row `asked_by` profile when present. The toggle controls only the **fallback** — what gets used when `asked_by` is empty.

- [ ] **Step 1: Write the failing test**

Create `pages/api/v2/admin/topics/__tests__/bulk.toggle.test.ts`:

```ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../bulk";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/utils", () => ({
  isDLogosEmail: jest.fn(() => true),
}));

jest.mock("@/utils/auth", () => ({
  getAllAuthUserProfileId: jest.fn(() => Promise.resolve("admin-profile-id")),
}));

jest.mock("@/services/apify", () => ({
  ApifyService: jest.fn().mockImplementation(() => ({})),
}));

const getOrCreateProfileMock = jest.fn();
jest.mock("@/utils/profileResolver", () => ({
  getOrCreateProfile: (...args: any[]) => getOrCreateProfileMock(...args),
}));

jest.mock("@/utils/topicClassifier", () => ({
  classifyTopicType: jest.fn(() => Promise.resolve("question")),
}));

const userClient = {
  from: jest.fn(() => ({
    select: () => ({
      eq: () => ({
        single: () =>
          Promise.resolve({ data: { email: "admin@dlogos.xyz" }, error: null }),
      }),
    }),
  })),
};

const insertedRows: any[] = [];
const serviceClient = {
  from: jest.fn((table: string) => {
    if (table === "topics") {
      return {
        insert: (row: any) => {
          insertedRows.push(row);
          return {
            select: () => ({
              single: () => Promise.resolve({ data: { id: "topic-1", ...row }, error: null }),
            }),
          };
        },
      };
    }
    if (table === "podcast_nomination_votes") {
      return {
        select: () => ({
          eq: () => ({
            ilike: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: () => Promise.resolve({ data: { id: "nom-1" } }),
                }),
              }),
            }),
          }),
        }),
      };
    }
    if (table === "topic_votes") {
      return { insert: jest.fn(() => Promise.resolve({})) };
    }
    return { select: jest.fn() };
  }),
};

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => userClient),
  createBackendServiceRoleClient: jest.fn(() => serviceClient),
}));

jest.mock("@/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(),
}));

import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";

beforeEach(() => {
  jest.clearAllMocks();
  insertedRows.length = 0;
});

function call(body: any) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    body,
  });
  return handler(req, res).then(() => res);
}

it("uses seeder id as fallback when toggle is true", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
  await call({
    post_as_dlogos: true,
    topics: [{ podcast_id: "p1", speaker_x_handle: "@g", title: "T?" }],
  });
  expect(insertedRows[0].creator_id).toBe("seeder-id");
});

it("uses admin profile id as fallback when toggle is false", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("admin-profile-id");
  await call({
    post_as_dlogos: false,
    topics: [{ podcast_id: "p1", speaker_x_handle: "@g", title: "T?" }],
  });
  expect(insertedRows[0].creator_id).toBe("admin-profile-id");
});

it("defaults to seeder id when toggle is omitted", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
  await call({
    topics: [{ podcast_id: "p1", speaker_x_handle: "@g", title: "T?" }],
  });
  expect(insertedRows[0].creator_id).toBe("seeder-id");
});

it("asked_by row uses asked_by user regardless of toggle", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
  getOrCreateProfileMock.mockResolvedValue({ handle: "@elonmusk", id: "elon-id" });
  await call({
    post_as_dlogos: true,
    topics: [
      {
        podcast_id: "p1",
        speaker_x_handle: "@g",
        title: "T?",
        asked_by: "@elonmusk",
      },
    ],
  });
  expect(insertedRows[0].creator_id).toBe("elon-id");
});
```

- [ ] **Step 2: Run the test — verify it fails**

Run: `npx jest pages/api/v2/admin/topics/__tests__/bulk.toggle.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update `bulk.ts`**

Edit `pages/api/v2/admin/topics/bulk.ts`:

3a. Add import:

```ts
import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
import { getDeepAuthUserIds } from "@/utils/auth";
```

3b. Extend `BulkCreateTopicSchema` in `schemas/topic.ts:50`. Add `post_as_dlogos: z.boolean().optional()` as a sibling of `topics` inside the outer `z.object({...})`:

```ts
export const BulkCreateTopicSchema = z.object({
  topics: z.array(...).min(1).max(100),
  post_as_dlogos: z.boolean().optional(),
});
```

3c. After the existing admin-email check (around line 56), capture the supabase user id from the request:

```ts
const { supabaseUserId } = await getDeepAuthUserIds(req);
if (!supabaseUserId) {
  return res.status(401).json(errorResponse("Authentication required"));
}
```

3d. Compute the fallback author once before the loop (replace the implicit "use admin" fallback at line 103):

```ts
const { topics, post_as_dlogos } = validation.data;
const serviceClient = createBackendServiceRoleClient();
const fallbackAuthorId = await resolveAuthorId(supabase, post_as_dlogos, supabaseUserId);
```

3e. Inside the loop, replace `let creatorId = requesterProfileId;` with:

```ts
let creatorId = fallbackAuthorId;
```

The existing `asked_by` resolution overrides `creatorId` per-row; keep that logic untouched.

3f. The auto-upvote at line 167 (`voter_id: creatorId`) — leave as-is. The vote should reflect whoever the topic is attributed to (asked_by user, dlogosxyz, or admin).

- [ ] **Step 4: Run the test — verify it passes**

Run: `npx jest pages/api/v2/admin/topics/__tests__/bulk.toggle.test.ts`
Expected: PASS — all 4 cases.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/topics/bulk.ts schemas/topic.ts pages/api/v2/admin/topics/__tests__/bulk.toggle.test.ts
git commit -m "feat(admin): wire post-as-dlogos toggle into topics/bulk fallback author"
```

---

## Task 9: Wire toggle into `embedded-media` POST endpoint

**Files:**
- Modify: `pages/api/v2/embedded-media/index.ts`
- Modify: `schemas/podcast.ts` (where `CreatePodcastEmbeddedMediaSchema` is defined at line 112)
- Test: `pages/api/v2/embedded-media/__tests__/post.toggle.test.ts`

The current POST handler hardcodes `creator_id: null` and `approver_id: null`. New behavior: when `post_as_dlogos` is provided, resolve and write the author id.

**Edge case:** Some callers (existing user-facing flows that aren't admin) currently rely on the null behavior. The handler already gates writes on `isAdmin` (line 218), so we only flip behavior on the admin path. The schema accepts the field as optional, so non-admin requests don't change.

**Default semantics for THIS endpoint specifically:** the spec says the *server* default for `post_as_dlogos` is `true` for back-compat with seed flows. But the existing admin POST currently writes `null`, not seeder id. Changing the default to `true` here would silently start writing `@dlogosxyz` to all admin-created embedded media — intended for the V3 podcast clips/deep-dives flow but also affects any other admin caller of this endpoint.

**Decision:** Treat **omitted `post_as_dlogos`** as "preserve old behavior" (null) for THIS endpoint only. The toggle's effect happens only when the field is *explicitly* present. This keeps any unmigrated admin flow exactly as it is today.

- [ ] **Step 1: Write the failing test**

Create `pages/api/v2/embedded-media/__tests__/post.toggle.test.ts`:

```ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../index";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/auth", () => ({
  getDeepAuthUserIds: jest.fn(() =>
    Promise.resolve({ supabaseUserId: "auth-uid-1" })
  ),
}));

jest.mock("@/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(),
}));

import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";

const checkAdminAccessMock = jest.fn();
jest.mock("@/utils/checkAdminAccess", () => ({
  checkAdminAccess: (...args: any[]) => checkAdminAccessMock(...args),
}));

const insertMock = jest.fn();
const adminSupabase = {
  from: jest.fn((table: string) => {
    if (table === "podcasts") {
      return {
        select: () => ({
          eq: () => ({ single: () => Promise.resolve({ data: { id: "p1" }, error: null }) }),
        }),
      };
    }
    if (table === "podcast_embedded_media") {
      return {
        insert: (row: any) => {
          insertMock(row);
          return {
            select: () => ({ single: () => Promise.resolve({ data: { id: "m1", ...row }, error: null }) }),
          };
        },
      };
    }
    return {};
  }),
};

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(() => adminSupabase),
}));

beforeEach(() => {
  jest.clearAllMocks();
  checkAdminAccessMock.mockResolvedValue({ isAdmin: true });
});

function call(body: any) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    body,
  });
  return handler(req, res).then(() => res);
}

it("writes seeder id when toggle is true", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
  await call({
    podcast_id: "p1",
    asset_url: "https://x.com/a",
    post_as_dlogos: true,
  });
  expect(insertMock.mock.calls[0][0].creator_id).toBe("seeder-id");
  expect(insertMock.mock.calls[0][0].approver_id).toBe("seeder-id");
});

it("writes admin profile id when toggle is false", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("admin-profile-id");
  await call({
    podcast_id: "p1",
    asset_url: "https://x.com/a",
    post_as_dlogos: false,
  });
  expect(insertMock.mock.calls[0][0].creator_id).toBe("admin-profile-id");
  expect(insertMock.mock.calls[0][0].approver_id).toBe("admin-profile-id");
});

it("preserves null creator_id when toggle is omitted (legacy)", async () => {
  await call({ podcast_id: "p1", asset_url: "https://x.com/a" });
  expect(insertMock.mock.calls[0][0].creator_id).toBeNull();
  expect(insertMock.mock.calls[0][0].approver_id).toBeNull();
  expect(resolveAuthorId).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the test — verify it fails**

Run: `npx jest pages/api/v2/embedded-media/__tests__/post.toggle.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update the POST handler**

Edit `pages/api/v2/embedded-media/index.ts`:

3a. Add imports near the top:

```ts
import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
import { getDeepAuthUserIds } from "@/utils/auth";
```

3b. Add `post_as_dlogos: z.boolean().optional()` to `CreatePodcastEmbeddedMediaSchema` in `schemas/podcast.ts:112` (sibling of `podcast_id`, `x_handle`, `asset_url`, etc.).

3c. Inside the POST handler, after `bodyValidation.success` check, destructure `post_as_dlogos` along with the other fields (line 238):

```ts
const {
  podcast_id, x_handle, asset_url, description, order,
  show_on_podcast, show_on_speaker, show_on_nomination, asset_type,
  post_as_dlogos,
} = bodyValidation.data;
```

3d. Resolve `creatorId` / `approverId` once, BEFORE the insert. Treat omitted `post_as_dlogos` as legacy (null) to avoid silently changing behavior for unmigrated callers:

```ts
let resolvedCreatorId: string | null = null;
let resolvedApproverId: string | null = null;
if (post_as_dlogos !== undefined) {
  const { supabaseUserId } = await getDeepAuthUserIds(req);
  if (!supabaseUserId) {
    return res.status(401).json(errorResponse("Authentication required"));
  }
  const authorId = await resolveAuthorId(adminSupabase, post_as_dlogos, supabaseUserId);
  resolvedCreatorId = authorId;
  resolvedApproverId = authorId;
}
```

3e. Replace the existing `creator_id: null, approver_id: null` (lines 284-285) with:

```ts
creator_id: resolvedCreatorId,
approver_id: resolvedApproverId,
```

- [ ] **Step 4: Run the test — verify it passes**

Run: `npx jest pages/api/v2/embedded-media/__tests__/post.toggle.test.ts`
Expected: PASS — all 3 cases.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/embedded-media/index.ts schemas/podcast.ts pages/api/v2/embedded-media/__tests__/post.toggle.test.ts
git commit -m "feat(admin): wire post-as-dlogos toggle into embedded-media POST"
```

---

## Task 10: Add `/api/v2/admin/me` endpoint

The `PostAsDlogosToggle` component shows the admin's avatar/handle when toggled OFF. The codebase doesn't have a dedicated admin-self endpoint that returns the lightweight profile fields we need (`id`, `first_name`, `last_name`, `x_handle`, `image_url`).

**Files:**
- Create: `pages/api/v2/admin/me.ts`
- Test: `pages/api/v2/admin/__tests__/me.test.ts`

- [ ] **Step 1: Write the failing test**

Create `pages/api/v2/admin/__tests__/me.test.ts`:

```ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../me";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/utils", () => ({
  isDLogosEmail: jest.fn(() => true),
}));

const single = jest.fn();
const eq = jest.fn(() => ({ single }));
const select = jest.fn(() => ({ eq }));
const from = jest.fn(() => ({ select }));

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => ({ from })),
}));

jest.mock("@/utils/auth", () => ({
  getDeepAuthUserIds: jest.fn(() =>
    Promise.resolve({ supabaseUserId: "auth-uid-1", email: "admin@dlogos.xyz" })
  ),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

it("returns the admin profile fields", async () => {
  single.mockResolvedValue({
    data: {
      id: "admin-id",
      first_name: "Ada",
      last_name: "Lovelace",
      x_handle: "@ada",
      image_url: "https://example.com/ada.png",
      email: "admin@dlogos.xyz",
    },
    error: null,
  });

  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
  await handler(req, res);

  expect(res._getStatusCode()).toBe(200);
  const body = JSON.parse(res._getData());
  expect(body.success).toBe(true);
  expect(body.data).toEqual({
    id: "admin-id",
    first_name: "Ada",
    last_name: "Lovelace",
    x_handle: "@ada",
    image_url: "https://example.com/ada.png",
  });
});

it("returns 403 for non-dlogos email", async () => {
  const { isDLogosEmail } = require("@/utils/utils");
  (isDLogosEmail as jest.Mock).mockReturnValue(false);
  single.mockResolvedValue({
    data: {
      id: "u-id",
      first_name: "X",
      last_name: "Y",
      x_handle: "@xy",
      image_url: null,
      email: "user@example.com",
    },
    error: null,
  });

  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
  await handler(req, res);

  expect(res._getStatusCode()).toBe(403);
});
```

- [ ] **Step 2: Run the test — verify it fails**

Run: `npx jest pages/api/v2/admin/__tests__/me.test.ts`
Expected: FAIL — module `../me` not found.

- [ ] **Step 3: Create `me.ts`**

Create `pages/api/v2/admin/me.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/auth";
import { isDLogosEmail } from "@/utils/utils";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const sec = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!sec || !("success" in sec) || !sec.success) return;
  if (req.method !== "GET") return res.status(405).json(errorResponse("Method not allowed"));

  try {
    const supabase = createBackendSupabaseClient(req);
    const { supabaseUserId } = await getDeepAuthUserIds(req);
    if (!supabaseUserId) return res.status(401).json(errorResponse("Authentication required"));

    const { data, error } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, x_handle, image_url, email")
      .eq("supabase_user_id", supabaseUserId)
      .single();

    if (error || !data) {
      return res.status(404).json(errorResponse("Admin profile not found"));
    }
    if (!data.email || !isDLogosEmail(data.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    return res.status(200).json(
      successResponse({
        id: data.id,
        first_name: data.first_name,
        last_name: data.last_name,
        x_handle: data.x_handle,
        image_url: data.image_url,
      })
    );
  } catch (e) {
    return res.status(500).json(
      errorResponse(e instanceof Error ? e.message : "Internal server error")
    );
  }
}
```

- [ ] **Step 4: Run the test — verify it passes**

Run: `npx jest pages/api/v2/admin/__tests__/me.test.ts`
Expected: PASS — both cases green.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/me.ts pages/api/v2/admin/__tests__/me.test.ts
git commit -m "feat(admin): add /api/v2/admin/me endpoint for current admin profile"
```

---

## Task 11: Build `useCurrentAdminProfile` hook

**Files:**
- Create: `hooks/admin/useCurrentAdminProfile.ts`
- Test: `hooks/admin/__tests__/useCurrentAdminProfile.test.ts`

- [ ] **Step 1: Write the failing test**

Create `hooks/admin/__tests__/useCurrentAdminProfile.test.ts`:

```ts
import { renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import React from "react";
import { useCurrentAdminProfile } from "../useCurrentAdminProfile";

jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: "token-abc" }),
}));

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as any;
});

const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    {children}
  </SWRConfig>
);

it("returns the admin profile from /api/v2/admin/me", async () => {
  fetchMock.mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({
      success: true,
      data: {
        id: "admin-id",
        first_name: "Ada",
        last_name: "Lovelace",
        x_handle: "@ada",
        image_url: "https://example.com/ada.png",
      },
    }),
  });

  const { result } = renderHook(() => useCurrentAdminProfile(), { wrapper });
  await waitFor(() => expect(result.current.profile?.id).toBe("admin-id"));
  expect(result.current.profile?.firstName).toBe("Ada");
  expect(result.current.profile?.xHandle).toBe("@ada");
  expect(result.current.profile?.imageUrl).toBe("https://example.com/ada.png");
});

it("returns null profile while loading", async () => {
  fetchMock.mockReturnValue(new Promise(() => {})); // never resolves
  const { result } = renderHook(() => useCurrentAdminProfile(), { wrapper });
  expect(result.current.profile).toBeNull();
  expect(result.current.isLoading).toBe(true);
});
```

- [ ] **Step 2: Run the test — verify it fails**

Run: `npx jest hooks/admin/__tests__/useCurrentAdminProfile.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the hook**

Create `hooks/admin/useCurrentAdminProfile.ts`:

```ts
import useSWR from "swr";
import { useAccessToken } from "@/hooks/useAccessToken";

export interface AdminProfile {
  id: string;
  firstName: string | null;
  lastName: string | null;
  xHandle: string | null;
  imageUrl: string | null;
}

const KEY = "/api/v2/admin/me";

export function useCurrentAdminProfile(): {
  profile: AdminProfile | null;
  isLoading: boolean;
  error: Error | null;
} {
  const { accessToken } = useAccessToken();

  const { data, error, isLoading } = useSWR(
    accessToken ? [KEY, accessToken] : null,
    async ([url, token]: [string, string]) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      return json.data;
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60_000,
      keepPreviousData: true,
    }
  );

  const profile: AdminProfile | null = data
    ? {
        id: data.id,
        firstName: data.first_name ?? null,
        lastName: data.last_name ?? null,
        xHandle: data.x_handle ?? null,
        imageUrl: data.image_url ?? null,
      }
    : null;

  return {
    profile,
    isLoading,
    error: error ?? null,
  };
}
```

- [ ] **Step 4: Run the test — verify it passes**

Run: `npx jest hooks/admin/__tests__/useCurrentAdminProfile.test.ts`
Expected: PASS — both cases.

- [ ] **Step 5: Commit**

```bash
git add hooks/admin/useCurrentAdminProfile.ts hooks/admin/__tests__/useCurrentAdminProfile.test.ts
git commit -m "feat(admin): add useCurrentAdminProfile hook for toggle preview"
```

---

## Task 12: Build `PostAsDlogosToggle` component

**Files:**
- Create: `components/admin/PostAsDlogosToggle.tsx`
- Test: `components/admin/__tests__/PostAsDlogosToggle.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `components/admin/__tests__/PostAsDlogosToggle.test.tsx`:

```tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PostAsDlogosToggle } from "../PostAsDlogosToggle";

jest.mock("@/hooks/admin/useCurrentAdminProfile", () => ({
  useCurrentAdminProfile: () => ({
    profile: {
      id: "admin-id",
      firstName: "Ada",
      lastName: "Lovelace",
      xHandle: "@ada",
      imageUrl: "https://example.com/ada.png",
    },
    isLoading: false,
    error: null,
  }),
}));

describe("PostAsDlogosToggle", () => {
  it("renders checked by default with @dlogosxyz target", () => {
    const onChange = jest.fn();
    render(<PostAsDlogosToggle value={true} onChange={onChange} />);
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByText(/@dlogosxyz/i)).toBeInTheDocument();
  });

  it("shows admin handle when value is false", () => {
    const onChange = jest.fn();
    render(<PostAsDlogosToggle value={false} onChange={onChange} />);
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(screen.getByText(/@ada/)).toBeInTheDocument();
  });

  it("calls onChange when toggled", () => {
    const onChange = jest.fn();
    render(<PostAsDlogosToggle value={true} onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("respects currentAdmin override prop", () => {
    const onChange = jest.fn();
    render(
      <PostAsDlogosToggle
        value={false}
        onChange={onChange}
        currentAdmin={{
          id: "x",
          firstName: "Bob",
          lastName: null,
          xHandle: "@bob",
          imageUrl: null,
        }}
      />
    );
    expect(screen.getByText(/@bob/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test — verify it fails**

Run: `npx jest components/admin/__tests__/PostAsDlogosToggle.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the component**

Create `components/admin/PostAsDlogosToggle.tsx`:

```tsx
"use client";

import React from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useCurrentAdminProfile, type AdminProfile } from "@/hooks/admin/useCurrentAdminProfile";

const DLOGOS_TARGET = {
  name: "dLogos",
  handle: "@dlogosxyz",
  imageUrl: "/dlogos-mark.png",
};

export interface PostAsDlogosToggleProps {
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  currentAdmin?: AdminProfile;
  label?: string;
}

export function PostAsDlogosToggle({
  value,
  onChange,
  disabled,
  currentAdmin,
  label = "Post as @dlogosxyz",
}: PostAsDlogosToggleProps) {
  const { profile: hookProfile } = useCurrentAdminProfile();
  const admin = currentAdmin ?? hookProfile;

  const target = value
    ? {
        name: DLOGOS_TARGET.name,
        handle: DLOGOS_TARGET.handle,
        imageUrl: DLOGOS_TARGET.imageUrl,
        initials: "DL",
      }
    : {
        name: admin
          ? [admin.firstName, admin.lastName].filter(Boolean).join(" ") || admin.xHandle || "You"
          : "You",
        handle: admin?.xHandle || "(your profile)",
        imageUrl: admin?.imageUrl || null,
        initials:
          (admin?.firstName?.[0] ?? "?").toUpperCase() +
          (admin?.lastName?.[0] ?? "").toUpperCase(),
      };

  return (
    <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-4 py-3 gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <Avatar className="w-8 h-8 shrink-0">
          {target.imageUrl ? <AvatarImage src={target.imageUrl} alt="" /> : null}
          <AvatarFallback>{target.initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{label}</p>
          <p className="text-xs text-muted-foreground truncate">
            Will post as <span className="font-medium text-foreground">{target.name}</span>
            {target.handle ? <span className="ml-1">{target.handle}</span> : null}
          </p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!value)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
          value ? "bg-emerald-500" : "bg-muted-foreground/30"
        } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
      >
        <span
          className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
            value ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}
```

- [ ] **Step 4: Run the test — verify it passes**

Run: `npx jest components/admin/__tests__/PostAsDlogosToggle.test.tsx`
Expected: PASS — all 4 cases.

- [ ] **Step 5: Commit**

```bash
git add components/admin/PostAsDlogosToggle.tsx components/admin/__tests__/PostAsDlogosToggle.test.tsx
git commit -m "feat(admin): add PostAsDlogosToggle component"
```

---

## Task 13: Add Storybook story for `PostAsDlogosToggle`

**Files:**
- Create: `components/admin/PostAsDlogosToggle.stories.tsx`

- [ ] **Step 1: Write the story file**

Create `components/admin/PostAsDlogosToggle.stories.tsx`:

```tsx
import type { Meta, StoryObj } from "@storybook/nextjs";
import React, { useState } from "react";
import { PostAsDlogosToggle } from "./PostAsDlogosToggle";

const meta: Meta<typeof PostAsDlogosToggle> = {
  title: "Admin/PostAsDlogosToggle",
  component: PostAsDlogosToggle,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof PostAsDlogosToggle>;

const adaProfile = {
  id: "admin-id",
  firstName: "Ada",
  lastName: "Lovelace",
  xHandle: "@ada",
  imageUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=64&h=64&fit=crop",
};

function Wrapper({ initial, currentAdmin }: { initial: boolean; currentAdmin?: typeof adaProfile }) {
  const [v, setV] = useState(initial);
  return (
    <div className="max-w-md">
      <PostAsDlogosToggle value={v} onChange={setV} currentAdmin={currentAdmin} />
      <p className="mt-3 text-xs text-muted-foreground">
        Wire value: <code>{`{ post_as_dlogos: ${v} }`}</code>
      </p>
    </div>
  );
}

export const On: Story = { render: () => <Wrapper initial={true} currentAdmin={adaProfile} /> };
export const Off: Story = { render: () => <Wrapper initial={false} currentAdmin={adaProfile} /> };
export const NoAdminLoaded: Story = { render: () => <Wrapper initial={false} /> };
```

- [ ] **Step 2: Verify the story renders**

Run: `npm run storybook`
Visit `http://localhost:6006/?path=/story/admin-postasdlogostoggle--on` and verify the three stories render without errors.

- [ ] **Step 3: Commit**

```bash
git add components/admin/PostAsDlogosToggle.stories.tsx
git commit -m "docs(admin): add PostAsDlogosToggle storybook stories"
```

---

## Task 14: Wire toggle into `AddTopicsDialog`

**Files:**
- Modify: `components/admin/AddTopicsDialog.tsx`

- [ ] **Step 1: Add toggle state**

Edit `components/admin/AddTopicsDialog.tsx`. Near the top of the component (just below the existing `useState` hooks for `queuedTopics`, `parsedRows`, etc.), add:

```ts
const [postAsDlogos, setPostAsDlogos] = useState(true);
```

- [ ] **Step 2: Render the toggle in the dialog header**

Find the opening of the dialog content (look for `<DialogHeader>` or `<DialogTitle>`). Just below the title and description, add an import and the toggle:

Add import at the top of the file:

```ts
import { PostAsDlogosToggle } from "@/components/admin/PostAsDlogosToggle";
```

Render the toggle inside `<DialogContent>`, after `<DialogHeader>`:

```tsx
<div className="px-1 pb-3">
  <PostAsDlogosToggle
    value={postAsDlogos}
    onChange={setPostAsDlogos}
    label="Post fallback author as @dlogosxyz"
  />
  <p className="mt-1.5 text-xs text-muted-foreground">
    Topic rows with an <code>asked_by</code> handle keep that attribution.
  </p>
</div>
```

- [ ] **Step 3: Forward `post_as_dlogos` on every fetch in `submitTopicOneByOne`**

The function currently sends `body: JSON.stringify({ topics: [...] })` (line 498). Change it to include `post_as_dlogos`. Update the function signature to receive the flag, and update the body:

3a. Change the function signature near line 457:

```ts
const submitTopicOneByOne = async (
  topicsPayload: Array<{
    podcast_id: string;
    speaker_x_handle: string;
    title: string;
    type?: string;
    description?: string;
    source_url?: string;
    asked_by?: string;
  }>,
  topicMeta: Array<{ title: string; podcastName: string; speakerHandle: string; askedBy?: string }>,
  postAsDlogos: boolean
) => {
```

3b. Update the body at line 498:

```ts
body: JSON.stringify({ topics: [topicsPayload[i]], post_as_dlogos: postAsDlogos }),
```

3c. Update both call sites to pass the flag:

In `handleSubmitManual` (line 573):

```ts
await submitTopicOneByOne(topicsPayload, topicMeta, postAsDlogos);
```

In `handleSubmitCSV` (line 625):

```ts
await submitTopicOneByOne(topicsPayload, topicMeta, postAsDlogos);
```

- [ ] **Step 4: Manual verification**

Start the dev server: `npm run dev`. Open `/admin` (or wherever `AddTopicsDialog` is mounted), open the dialog, and confirm:
- Toggle renders, defaults ON.
- The text reads "Will post as dLogos @dlogosxyz".
- Clicking the toggle flips the avatar to your admin profile and the handle text updates.

Open DevTools → Network. Submit a topic with the toggle ON. Inspect the request to `/api/v2/admin/topics/bulk` — confirm body contains `post_as_dlogos: true`. Toggle OFF, submit again, confirm body contains `post_as_dlogos: false`.

- [ ] **Step 5: Commit**

```bash
git add components/admin/AddTopicsDialog.tsx
git commit -m "feat(admin): add post-as-dlogos toggle to AddTopicsDialog"
```

---

## Task 15: Wire toggle into `SectionSeedDialog`

**Files:**
- Modify: `components/admin/SectionSeedDialog.tsx`

`SectionSeedDialog` is shared. The toggle is rendered only when the calling site opts in (`showAuthorToggle`). The dialog appends `post_as_dlogos` to the seed-endpoint body, AND passes the value as a second argument to `onSave(data, postAsDlogos)` so each parent can include it in its own apply call.

- [ ] **Step 1: Update props and state**

Edit `components/admin/SectionSeedDialog.tsx`:

1a. Add the prop to `SectionSeedDialogProps` (line 35):

```ts
/** Show the "Post as @dlogosxyz" toggle. Only enable for sections whose row has an author column. */
showAuthorToggle?: boolean;
```

1b. Update `onSave` signature (line 45) to take the toggle value:

```ts
onSave: (data: any, postAsDlogos: boolean) => Promise<void>;
```

1c. Destructure the new prop (line 150-ish):

```ts
showAuthorToggle = false,
```

1d. Add state inside the component near the other `useState` calls:

```ts
const [postAsDlogos, setPostAsDlogos] = useState(true);
```

1e. Reset toggle on open (inside the existing `useEffect` at line 178):

```ts
setPostAsDlogos(true);
```

- [ ] **Step 2: Render the toggle in step 1**

Inside the `step === 1` block (around line 334), below the zeitgeist toggle (line 398) and above the sub-task checkboxes (line 401), add:

```tsx
{showAuthorToggle && (
  <PostAsDlogosToggle value={postAsDlogos} onChange={setPostAsDlogos} />
)}
```

Add the import at the top:

```ts
import { PostAsDlogosToggle } from "@/components/admin/PostAsDlogosToggle";
```

- [ ] **Step 3: Forward `post_as_dlogos` on the seed call**

Inside `runSeed` (line 220), update the `body` object (line 251) to include `post_as_dlogos` only when `showAuthorToggle` is true:

```ts
const body: Record<string, any> = {
  ...seedParams,
  podcast_id: podcastId,
  zeitgeist_context: zeitgeistContext,
  ...(prompt ? { prompt_override: prompt } : {}),
  ...(subTasks && selectedSubTasks.size > 0 ? { sections: Array.from(selectedSubTasks) } : {}),
  ...(showAuthorToggle ? { post_as_dlogos: postAsDlogos } : {}),
};
```

- [ ] **Step 4: Pass toggle value to `onSave`**

Inside `handleSave` (line 288):

```ts
const handleSave = useCallback(async () => {
  setSaving(true);
  try {
    await onSave(results, postAsDlogos);
    toast({ title: `${title} saved` });
    onOpenChange(false);
  } catch (err) {
    toast({ variant: "destructive", title: err instanceof Error ? err.message : "Failed to save" });
  } finally {
    setSaving(false);
  }
}, [results, onSave, title, onOpenChange, postAsDlogos]);
```

- [ ] **Step 5: Update the type for non-passing call sites (compile-only check)**

Since we changed `onSave` from `(data) => ...` to `(data, postAsDlogos) => ...`, every existing call site still compiles (extra arg is ignored). But TypeScript will flag any call site whose signature was explicitly typed. Run a typecheck to surface any:

Run: `npx tsc --noEmit`
Expected: no new errors related to `onSave`. If any, the call site needs updating in Tasks 16–20.

- [ ] **Step 6: Commit**

```bash
git add components/admin/SectionSeedDialog.tsx
git commit -m "feat(admin): add post-as-dlogos toggle to SectionSeedDialog"
```

---

## Task 16: Wire toggle into nomination section dialogs (Catalysts, Updates, Embedded Media, What People Are Saying, Shape Discussion)

**Files (all under `components/nomination/`):**
- `NominationCatalystsSection.tsx`
- `NominationUpdatesSection.tsx`
- `NominationEmbeddedMediaSection.tsx`
- `NominationWhatPeopleAreSayingSection.tsx`
- `ShapeDiscussionSection.tsx`

For each file: pass `showAuthorToggle` to the `<SectionSeedDialog>` mount, and pass `post_as_dlogos` through in the `onSave` apply request.

- [ ] **Step 1: `NominationCatalystsSection.tsx`**

Find the `<SectionSeedDialog>` mount (line 561). Make two edits:

1a. Add `showAuthorToggle` prop:

```tsx
<SectionSeedDialog
  open={seedOpen}
  onOpenChange={setSeedOpen}
  title="Key Catalysts"
  ...
  showAuthorToggle
```

1b. Update the `onSave` body (line 594):

```ts
onSave={async (data, postAsDlogos) => {
  const rows: CatalystRow[] = Array.isArray(data?.rows) ? data.rows : [];
  if (rows.length === 0) {
    adminToast({ variant: "destructive", title: "Nothing to save — add at least one catalyst." });
    throw new Error("empty rows");
  }
  const res = await fetch("/api/v2/admin/seed-nomination/catalysts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken ?? ""}`,
    },
    body: JSON.stringify({
      podcast_id: podcastId,
      x_handle: xHandle,
      mode: "apply",
      rows,
      post_as_dlogos: postAsDlogos,
    }),
  });
  const payload = await res.json();
  if (!res.ok || !payload.success) {
    throw new Error(payload?.error || `HTTP ${res.status}`);
  }
  mutateCatalysts();
}}
```

- [ ] **Step 2: `NominationUpdatesSection.tsx`**

Find the `<SectionSeedDialog>` mount. Add `showAuthorToggle` and update `onSave` to pass `post_as_dlogos: postAsDlogos` in the apply body.

- [ ] **Step 3: `NominationEmbeddedMediaSection.tsx`**

Same pattern: add `showAuthorToggle` and forward `post_as_dlogos` on the apply call.

- [ ] **Step 4: `NominationWhatPeopleAreSayingSection.tsx`**

Same pattern. The endpoint here is `/api/v2/admin/seed-nomination/seed-comments`.

- [ ] **Step 5: `ShapeDiscussionSection.tsx`**

Same pattern. The endpoint is `/api/v2/admin/seed-nomination/topics-questions`.

- [ ] **Step 6: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 7: Manual verification**

`npm run dev` → open a nomination page as admin → click "Seed" on Key Catalysts → confirm the toggle appears in step 1, defaults ON, and the request to `/api/v2/admin/seed-nomination/catalysts` (mode=apply) carries `post_as_dlogos: true` in the body. Toggle OFF and confirm `false`.

Repeat for all 5 nomination sections.

- [ ] **Step 8: Commit**

```bash
git add components/nomination/NominationCatalystsSection.tsx \
       components/nomination/NominationUpdatesSection.tsx \
       components/nomination/NominationEmbeddedMediaSection.tsx \
       components/nomination/NominationWhatPeopleAreSayingSection.tsx \
       components/nomination/ShapeDiscussionSection.tsx
git commit -m "feat(nomination): wire post-as-dlogos toggle into per-section seed dialogs"
```

---

## Task 17: Wire toggle into V3 Podcast page section dialogs

**Files:**
- Modify: `components/podcast/v3/V3PodcastPage.tsx`

There are four `<SectionSeedDialog>` mounts in this file (lines 1692, 1733, 1799, 1846). Toggle treatment per mount:

| Mount | Section | `showAuthorToggle` |
|---|---|---|
| 1692 | Community Highlights (Clips) | `true` — writes `podcast_embedded_media.creator_id` |
| 1733 | Categories & Similar Pods | `false` — patches `podcasts` row, no author |
| 1799 | Similar Pods (sub-section) | `false` — same patch path |
| 1846 | Dive Deeper | `true` — writes `podcast_embedded_media.creator_id` |

- [ ] **Step 1: Clips (line 1692) — add prop and update onSave**

```tsx
<SectionSeedDialog
  open={clipsSeedOpen}
  ...
  showAuthorToggle
  ...
  onSave={async (data, postAsDlogos) => {
    if (!accessToken) throw new Error("Not authenticated");
    const clips = data?.clips || data || [];
    for (const clip of clips) {
      await fetch("/api/v2/embedded-media", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          podcast_id: podcast.id, asset_url: clip.url, description: clip.title || clip.description,
          asset_type: "media", show_on_podcast: true, show_on_speaker: false, show_on_nomination: false,
          post_as_dlogos: postAsDlogos,
        }),
      });
    }
    swrMutate((key) => typeof key === "string" && key.includes("/api/v2/embedded-media") && key.includes(podcast.id), undefined, { revalidate: true });
  }}
```

- [ ] **Step 2: Dive Deeper (line 1846) — same treatment**

```tsx
<SectionSeedDialog
  open={deepDiveSeedOpen}
  ...
  showAuthorToggle
  ...
  onSave={async (data, postAsDlogos) => {
    if (!accessToken) throw new Error("Not authenticated");
    const links = data?.links || data || [];
    for (const link of links) {
      await fetch("/api/v2/embedded-media", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          podcast_id: podcast.id, asset_url: link.url, description: link.description,
          asset_type: "link", show_on_podcast: true, show_on_speaker: false, show_on_nomination: false,
          post_as_dlogos: postAsDlogos,
        }),
      });
    }
    mutateLinks();
    swrMutate((key) => typeof key === "string" && key.includes("/api/v2/embedded-media") && key.includes(podcast.id), undefined, { revalidate: true });
  }}
```

- [ ] **Step 3: Categories & Similar (line 1733) and Similar Pods (line 1799) — explicitly do NOT pass showAuthorToggle**

These two mounts patch the `podcasts` row, no author column. No prop addition needed; default of `false` keeps the toggle hidden.

But because the `onSave` signature now takes a second arg, update them to accept it (and ignore):

```tsx
onSave={async (data /*, postAsDlogos */) => {
  // ... existing logic unchanged
}}
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Manual verification**

`npm run dev` → open a V3 podcast page as admin →
- Click "Seed" on Community Highlights → confirm toggle appears, defaults ON → click "Seed with AI" then Save → confirm POSTs to `/api/v2/embedded-media` carry `post_as_dlogos: true`.
- Click "Seed" on Categories & Similar Pods → confirm toggle is NOT shown (no author column).
- Click "Seed" on Dive Deeper → confirm toggle appears.
- Toggle OFF on Clips and confirm DB row's `creator_id` is your admin profile id.

- [ ] **Step 6: Commit**

```bash
git add components/podcast/v3/V3PodcastPage.tsx
git commit -m "feat(v3-podcast): wire post-as-dlogos toggle into clips and deep-dive seed dialogs"
```

---

## Task 18: Wire toggle into bundled `SeedNominationModal`

**Files:**
- Modify: `components/admin/SeedNominationModal/SeedNominationModal.tsx`

One toggle at the top of the modal. Applies to all 5 authored sections; the Why-This-Matters sub-section silently ignores it on the server (Task 7).

- [ ] **Step 1: Add toggle state**

Edit `components/admin/SeedNominationModal/SeedNominationModal.tsx`. Near the other top-level `useState` hooks (around line 130-180), add:

```ts
const [postAsDlogos, setPostAsDlogos] = useState(true);
```

- [ ] **Step 2: Render the toggle in step 1 (Configure)**

Find the step 1 render block. Render the toggle near the top of the configure pane, with a label that signals "applies to all authored sections":

```tsx
<PostAsDlogosToggle
  value={postAsDlogos}
  onChange={setPostAsDlogos}
  label="Post authored sections as @dlogosxyz"
/>
```

Add the import at the top:

```ts
import { PostAsDlogosToggle } from "@/components/admin/PostAsDlogosToggle";
```

- [ ] **Step 3: Forward `post_as_dlogos` on every generate call**

Inside `runGenerate` (line 210), update the body (line 223):

```ts
body: JSON.stringify({
  podcast_id: podcastId,
  x_handle: xHandle,
  mode: "generate",
  force_regenerate: forceRegenerate,
  post_as_dlogos: postAsDlogos,
}),
```

Also include `postAsDlogos` in the dependency array of the `useCallback`:

```ts
}, [accessToken, podcastId, xHandle, forceRegenerate, postAsDlogos, updateGenerate]);
```

- [ ] **Step 4: Forward `post_as_dlogos` on every apply call**

Inside `applySectionBody` (line 284), include the field on both branches:

```ts
const applySectionBody = (sec: SectionDef): Record<string, any> | null => {
  if (!isApplicable(sec.id)) return null;
  if (sec.id === "why_this_matters") {
    if (!wtmDraft.trim()) return null;
    return {
      mode: "apply",
      podcast_id: podcastId,
      x_handle: xHandle,
      why_this_matters: wtmDraft,
      post_as_dlogos: postAsDlogos,
    };
  }
  const rows = ...;
  if (rows.length === 0) return null;
  return {
    mode: "apply",
    podcast_id: podcastId,
    x_handle: xHandle,
    rows,
    post_as_dlogos: postAsDlogos,
  };
};
```

- [ ] **Step 5: Manual verification**

`npm run dev` → open a nomination page as admin → trigger the bundled "Seed All" modal → confirm the toggle appears at the top of step 1 → run a generate → confirm every fan-out request body contains `post_as_dlogos`. Save All → confirm every apply request body contains it.

- [ ] **Step 6: Commit**

```bash
git add components/admin/SeedNominationModal/SeedNominationModal.tsx
git commit -m "feat(admin): add post-as-dlogos toggle to bundled SeedNominationModal"
```

---

## Task 19: Wire toggle into bundled `SeedPageModal`

**Files:**
- Modify: `components/admin/SeedPageModal/SeedPageModal.tsx`

The modal generates clips/deep-dives (no DB write at generate time) and on save POSTs to `/api/v2/embedded-media` for each clip/link. The toggle's value rides on those POSTs.

- [ ] **Step 1: Add toggle state**

Near the existing `useState` hooks at the top of the component, add:

```ts
const [postAsDlogos, setPostAsDlogos] = useState(true);
```

- [ ] **Step 2: Render the toggle in step 1 (Configure)**

Locate the configure pane. Render the toggle near the top:

```tsx
<PostAsDlogosToggle
  value={postAsDlogos}
  onChange={setPostAsDlogos}
  label="Post authored sections as @dlogosxyz"
/>
```

Add the import.

- [ ] **Step 3: Forward `post_as_dlogos` on the embedded-media POSTs**

Find the two `await fetch("/api/v2/embedded-media", ...)` calls (lines 1675 and 1690). Add `post_as_dlogos: postAsDlogos` to each body:

```ts
body: JSON.stringify({
  podcast_id: podcastId, asset_url: clip.url, description: clip.title || clip.description,
  asset_type: "media", show_on_podcast: true, show_on_speaker: false, show_on_nomination: false,
  post_as_dlogos: postAsDlogos,
}),
```

- [ ] **Step 4: Manual verification**

`npm run dev` → open a V3 podcast page as admin → trigger the bundled `SeedPageModal` → confirm the toggle appears in step 1 → save with toggle ON → confirm clips/deep-dives in the DB have `creator_id` set to `@dlogosxyz`'s profile id. Toggle OFF and confirm admin's id.

- [ ] **Step 5: Commit**

```bash
git add components/admin/SeedPageModal/SeedPageModal.tsx
git commit -m "feat(admin): add post-as-dlogos toggle to bundled SeedPageModal"
```

---

## Task 20: Final integration check

- [ ] **Step 1: Run the full test suite**

Run: `npx jest`
Expected: all tests pass.

- [ ] **Step 2: Run the typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: success.

- [ ] **Step 4: Manual QA pass**

For each of the modals listed below, exercise once with toggle ON and once with toggle OFF. Verify the resulting DB rows in Supabase.

| Modal | Section | Expected toggle visible? |
|---|---|---|
| `AddTopicsDialog` | (top of dialog) | Yes |
| `SeedNominationModal` (bundled) | (top of step 1) | Yes |
| `SeedPageModal` (bundled) | (top of step 1) | Yes |
| `SectionSeedDialog` (Nomination — Catalysts) | step 1 | Yes |
| `SectionSeedDialog` (Nomination — Updates) | step 1 | Yes |
| `SectionSeedDialog` (Nomination — Embedded Media) | step 1 | Yes |
| `SectionSeedDialog` (Nomination — What People Are Saying) | step 1 | Yes |
| `SectionSeedDialog` (Nomination — Shape Discussion) | step 1 | Yes |
| `SectionSeedDialog` (V3 — Community Highlights) | step 1 | Yes |
| `SectionSeedDialog` (V3 — Categories & Similar) | step 1 | **No** |
| `SectionSeedDialog` (V3 — Similar Pods) | step 1 | **No** |
| `SectionSeedDialog` (V3 — Dive Deeper) | step 1 | Yes |
| `NominationContextSection` (Why This Matters direct callback) | n/a | **No** |

For ON: query the DB and confirm the new row's author column equals the `@dlogosxyz` profile id.
For OFF: query and confirm it equals the admin's profile id.

- [ ] **Step 5: Commit any final docs / lint cleanups**

If any of the prior tasks left unstaged formatting changes, commit them now under a small "chore" commit. Otherwise skip.

```bash
git status
# (only commit if there's something)
```

---

## Notes & Caveats

- **No DB migrations.** The toggle only affects what value is written to existing columns.
- **No backfill.** Existing `null` `creator_id` rows in `podcast_embedded_media` (per the brainstorming decision) stay `null`.
- **Idempotency is unchanged.** The seed-nomination endpoints continue to use `seederId` (the `@dlogosxyz` profile id) as the `created_by` filter when checking/purging existing AI-seeded rows. The toggle only changes what gets *written* on the new insert, not what gets matched on idempotency.

  Consequence: if an admin saves a section with the toggle OFF, then re-runs the same flow, the second run won't see the previous "OFF" insert as a duplicate (because that row's `created_by` is the admin's id, not `seederId`). The `mode=apply` paths use `purgeAiSeededRows` keyed on `seederId` — admin-authored rows survive the purge. This is intentional: an admin-authored row is treated as "authoritative human content," not AI-seeded fodder.
- **`AddTopicsDialog` `asked_by` precedence is documented** inline in `bulk.ts` (Task 8 step 3e) and surfaced to the user in the dialog (Task 14 step 2).
