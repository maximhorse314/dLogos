# Nomination Host Overlay + Admin Host Management — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the guest-avatar overlay on the nomination-page hero with a podcast host(s) avatar stack, and let admins manage up to 2 hosts (name, handle, image) from the existing admin dropdown.

**Architecture:** Reuse existing data model (`podcasts.host`, `podcasts.host_x_handle`, `page_config.additional_hosts`) and existing endpoints (PATCH `/api/v2/podcasts`, POST `/api/v2/admin/speakers/{handle}/photo`). Add one server-side change (upsert `reserved_profiles` when missing) so uploaded host images are reachable via the profile-search read path. Surface admin tooling via new dropdown items in `AdminEditButton`; modals mount at the page root.

**Tech Stack:** Next.js Pages Router, TypeScript, Supabase (service-role for admin handler), SWR, TailwindCSS, Radix UI dialogs, Jest + node-mocks-http for tests.

**Spec:** `docs/superpowers/specs/2026-05-06-nomination-host-overlay-design.md`

---

## File Structure

**New files:**
- `utils/hostHandle.ts` — shared `normalizeHostHandle` (X handle / X URL / dLogos URL).
- `utils/__tests__/hostHandle.test.ts` — unit test for the normalizer (non-negotiable).
- `hooks/useHostProfiles.ts` — fixed-2 SWR hook returning host profile data per handle slot.
- `components/nomination/HostsAvatarStack.tsx` — visual component for 0/1/2 hosts (incl. admin "add" placeholder).
- `components/nomination/ManageHostsModal.tsx` — admin modal to edit slot 1 and slot 2.
- `pages/api/v2/admin/speakers/[xHandle]/__tests__/photo.test.ts` — handler test for the new upsert path (non-negotiable).

**Modified files:**
- `components/podcast/v3/V3PodcastPage.tsx` — replace inline `normalizeHostHandle` with import.
- `components/nomination/ReplaceSpeakerPhotoModal.tsx` — add optional `hostName` prop, append as multipart `name` field.
- `pages/api/v2/admin/speakers/[xHandle]/photo.ts` — upsert `reserved_profiles` row when none exists for the handle.
- `components/nomination/HeroSection.tsx` — restructure podcast cover + overlay; accept `hostProfiles`, `onAddHostsClick`; render `HostsAvatarStack`.
- `components/admin/AdminEditButton.tsx` — add nomination-context dropdown items (Manage hosts, Customize layout) and corresponding callback props.
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — wire host handles, mount `ManageHostsModal`, pass new props to `AdminEditButton`, remove the standalone Customize-layout `<button>`.
- `components/nomination/index.ts` — export new components.

---

## Task 1: Lift `normalizeHostHandle` into a shared util (TDD)

**Files:**
- Create: `utils/hostHandle.ts`
- Create: `utils/__tests__/hostHandle.test.ts`
- Modify: `components/podcast/v3/V3PodcastPage.tsx:573-586`

The function exists today inlined in `V3PodcastPage.tsx`. We lift it verbatim (no behavior change), keep V3 working by importing from the new path, and add a unit test that the spec calls out as load-bearing.

- [ ] **Step 1: Write the failing test**

Create `utils/__tests__/hostHandle.test.ts`:

```ts
import { normalizeHostHandle } from "@/utils/hostHandle";

describe("normalizeHostHandle", () => {
  it("normalizes a bare handle to @handle", () => {
    expect(normalizeHostHandle("dwarkesh")).toBe("@dwarkesh");
    expect(normalizeHostHandle("@dwarkesh")).toBe("@dwarkesh");
  });

  it("extracts handle from x.com / twitter.com URLs", () => {
    expect(normalizeHostHandle("https://x.com/dwarkesh")).toBe("@dwarkesh");
    expect(normalizeHostHandle("http://www.twitter.com/dwarkesh")).toBe("@dwarkesh");
    expect(normalizeHostHandle("x.com/@dwarkesh")).toBe("@dwarkesh");
  });

  it("preserves dlogos.xyz URLs as full URLs", () => {
    expect(normalizeHostHandle("https://dlogos.xyz/dwarkesh")).toBe("https://dlogos.xyz/dwarkesh");
    expect(normalizeHostHandle("dlogos.xyz/dwarkesh")).toBe("https://dlogos.xyz/dwarkesh");
  });

  it("returns null for invalid input", () => {
    expect(normalizeHostHandle("")).toBeNull();
    expect(normalizeHostHandle("   ")).toBeNull();
    expect(normalizeHostHandle("not a handle!@#")).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest utils/__tests__/hostHandle.test.ts`
Expected: FAIL — module `@/utils/hostHandle` not found.

- [ ] **Step 3: Create the util by lifting the V3 inline implementation**

Read the current implementation in `components/podcast/v3/V3PodcastPage.tsx:573-586` (also note the imports it uses: `formatTwitterHandle`, `isValidTwitterHandle` from `@/utils/utils`).

Create `utils/hostHandle.ts`:

```ts
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

/**
 * Normalize a host handle input. Accepts X handles, X / Twitter URLs, and
 * dLogos.xyz profile URLs. Returns the @-prefixed handle for X inputs, the
 * full https URL for dLogos inputs, or null when the input is not parseable.
 */
export function normalizeHostHandle(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/dlogos\.xyz/i.test(trimmed)) {
    return trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
  }
  const urlMatch = trimmed.match(/(?:https?:\/\/)?(?:www\.)?(?:x\.com|twitter\.com)\/(@?[\w]+)/i);
  const extracted = urlMatch ? urlMatch[1] : trimmed;
  const formatted = formatTwitterHandle(extracted);
  if (!isValidTwitterHandle(formatted)) return null;
  return formatted;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest utils/__tests__/hostHandle.test.ts`
Expected: PASS — all four `it` blocks green.

- [ ] **Step 5: Replace the inline implementation in V3 with the import**

In `components/podcast/v3/V3PodcastPage.tsx`, delete the local definition (lines 573-586) and add the import alongside the other `@/utils/...` imports near the top of the file:

```ts
import { normalizeHostHandle } from "@/utils/hostHandle";
```

The two existing call sites (`handleHostSave` at line 594 and `cleanAdditional.map` at line 608) keep working unchanged — same function name.

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7: Commit**

```
git add utils/hostHandle.ts utils/__tests__/hostHandle.test.ts components/podcast/v3/V3PodcastPage.tsx
git commit -m "refactor(util): lift normalizeHostHandle into utils/hostHandle"
```

---

## Task 2: Add `reserved_profiles` upsert to speaker photo handler (TDD)

**Files:**
- Modify: `pages/api/v2/admin/speakers/[xHandle]/photo.ts:78-189`
- Create: `pages/api/v2/admin/speakers/[xHandle]/__tests__/photo.test.ts`

The handler currently `UPDATE`s `reserved_profiles.image_url` and `profiles.image_url` filtered by handle. If neither table has a row for the handle, both updates silently no-op. We add: after both UPDATEs, check whether `reserved_profiles` has a row for the handle. If not, upsert one with the public URL and a fallback `first_name` (taken from a new optional `name` form field, falling back to the bare handle).

- [ ] **Step 1: Write the failing test**

Create `pages/api/v2/admin/speakers/[xHandle]/__tests__/photo.test.ts`:

```ts
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

// Mock formidable BEFORE importing handler. The handler reads the file via
// fs.readFileSync(filepath); we point that at a tiny fixture buffer.
jest.mock("formidable", () => {
  return jest.fn(() => ({
    parse: (_req: any, cb: (err: unknown, fields: any, files: any) => void) =>
      cb(null, { name: ["Ada Lovelace"] }, {
        file: { filepath: "/tmp/fake.jpg", mimetype: "image/jpeg" },
      }),
  }));
});

jest.mock("fs", () => ({
  readFileSync: jest.fn(() => Buffer.from("fake-bytes")),
  unlink: jest.fn((_p: string, cb: () => void) => cb()),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/utils", () => {
  const actual = jest.requireActual("@/utils/utils");
  return {
    ...actual,
    isDLogosEmail: jest.fn(() => true),
    formatTwitterHandle: jest.fn((h: string) => (h.startsWith("@") ? h : `@${h}`)),
  };
});

jest.mock("@/services/backendAuthService", () => ({
  getBackendSupabaseUser: jest.fn(() =>
    Promise.resolve({ email: "admin@dlogos.xyz" }),
  ),
  createBackendServiceRoleClient: jest.fn(),
}));

import handler from "../photo";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";

// Helper: build a fluent fake builder that records the path it took.
function fakeFromBuilder() {
  const calls: any = { update: null, select: null, upsertArgs: null };

  const updateChain = {
    filter: jest.fn(() => Promise.resolve({ error: null })),
  };
  const selectChain = {
    ilike: jest.fn(() => ({
      maybeSingle: jest.fn(() => Promise.resolve({ data: null, error: null })),
    })),
  };
  const upsert = jest.fn(() => Promise.resolve({ error: null }));

  return {
    update: jest.fn((payload: any) => {
      calls.update = payload;
      return updateChain;
    }),
    select: jest.fn(() => {
      calls.select = true;
      return selectChain;
    }),
    upsert: jest.fn((row: any, opts: any) => {
      calls.upsertArgs = { row, opts };
      return upsert();
    }),
    _calls: calls,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

it("upserts reserved_profiles when no row exists for the handle", async () => {
  const reservedBuilder = fakeFromBuilder();
  const profilesBuilder = fakeFromBuilder();
  const nomBuilder = {
    select: jest.fn(() => ({
      ilike: jest.fn(() => Promise.resolve({ data: [], error: null })),
    })),
  };

  const tableMap: Record<string, any> = {
    reserved_profiles: reservedBuilder,
    profiles: profilesBuilder,
    nomination_signatures: nomBuilder,
  };

  (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
    storage: {
      getBucket: jest.fn(() => Promise.resolve({ data: { name: "speaker-profile-images" } })),
      from: jest.fn(() => ({
        upload: jest.fn(() => Promise.resolve({ error: null })),
        remove: jest.fn(() => Promise.resolve({ error: null })),
      })),
    },
    from: jest.fn((table: string) => tableMap[table]),
  });

  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    query: { xHandle: "newhost" },
    headers: { "content-type": "multipart/form-data; boundary=---" },
  });

  await handler(req, res);

  expect(res._getStatusCode()).toBe(200);
  expect(reservedBuilder._calls.upsertArgs).not.toBeNull();
  expect(reservedBuilder._calls.upsertArgs.row).toEqual(
    expect.objectContaining({
      x_handle: "@newhost",
      first_name: "Ada Lovelace",
      image_url: expect.stringContaining("/storage/v1/object/public/speaker-profile-images/newhost."),
    }),
  );
  expect(reservedBuilder._calls.upsertArgs.opts).toEqual({ onConflict: "x_handle" });
});

it("does not upsert when reserved_profiles already has a row", async () => {
  const reservedBuilder = fakeFromBuilder();
  // Override the select chain to return an existing row.
  (reservedBuilder.select as jest.Mock).mockReturnValueOnce({
    ilike: jest.fn(() => ({
      maybeSingle: jest.fn(() =>
        Promise.resolve({ data: { id: "existing-id" }, error: null }),
      ),
    })),
  });
  const profilesBuilder = fakeFromBuilder();
  const nomBuilder = {
    select: jest.fn(() => ({
      ilike: jest.fn(() => Promise.resolve({ data: [], error: null })),
    })),
  };
  const tableMap: Record<string, any> = {
    reserved_profiles: reservedBuilder,
    profiles: profilesBuilder,
    nomination_signatures: nomBuilder,
  };

  (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
    storage: {
      getBucket: jest.fn(() => Promise.resolve({ data: { name: "speaker-profile-images" } })),
      from: jest.fn(() => ({
        upload: jest.fn(() => Promise.resolve({ error: null })),
        remove: jest.fn(() => Promise.resolve({ error: null })),
      })),
    },
    from: jest.fn((table: string) => tableMap[table]),
  });

  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    query: { xHandle: "existinghost" },
    headers: { "content-type": "multipart/form-data; boundary=---" },
  });

  await handler(req, res);

  expect(res._getStatusCode()).toBe(200);
  expect(reservedBuilder._calls.upsertArgs).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest pages/api/v2/admin/speakers/[xHandle]/__tests__/photo.test.ts`
Expected: FAIL — both tests fail because the handler does not call `select` / `upsert` on `reserved_profiles` yet.

- [ ] **Step 3: Implement the upsert in the handler**

In `pages/api/v2/admin/speakers/[xHandle]/photo.ts`, modify the section that runs the two UPDATEs (lines 129-143). After the existing `profiles` UPDATE, add a check + upsert. Also extract the optional `name` form field at the top of the `try` block (alongside the `file` extraction):

Find:
```ts
    const { files } = await parseForm(req);
    const fileEntry = Array.isArray(files.file) ? files.file[0] : files.file;
```

Replace with:
```ts
    const { fields, files } = await parseForm(req);
    const fileEntry = Array.isArray(files.file) ? files.file[0] : files.file;
    const formNameField = Array.isArray(fields.name) ? fields.name[0] : fields.name;
    const fallbackName = (typeof formNameField === "string" && formNameField.trim())
      || handle;
```

Then find the block ending at line 143:
```ts
    const { error: pUpdateError } = await service
      .from("profiles")
      .update({ image_url: publicUrl })
      .filter("x_handle", "ilike", handleWithAt);
    if (pUpdateError) {
      console.error("profiles update error:", pUpdateError);
    }
```

Append after that block (before the `// 3. Build the list of stale rendered share images...` comment):

```ts
    // 2b. If no reserved_profiles row exists for this handle, create one so
    // the public profile-search read path resolves to the uploaded image.
    // (UPDATE alone silently no-ops on zero rows, leaving the upload orphaned.)
    const { data: existingReserved, error: rpSelectError } = await service
      .from("reserved_profiles")
      .select("id")
      .ilike("x_handle", handleWithAt)
      .maybeSingle();
    if (rpSelectError) {
      console.error("reserved_profiles select error:", rpSelectError);
    } else if (!existingReserved) {
      const { error: rpUpsertError } = await service
        .from("reserved_profiles")
        .upsert(
          { x_handle: handleWithAt, image_url: publicUrl, first_name: fallbackName },
          { onConflict: "x_handle" },
        );
      if (rpUpsertError) {
        console.error("reserved_profiles upsert error:", rpUpsertError);
      }
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest pages/api/v2/admin/speakers/[xHandle]/__tests__/photo.test.ts`
Expected: PASS — both tests green.

- [ ] **Step 5: Run all tests to make sure nothing else broke**

Run: `npx jest`
Expected: green. (If a pre-existing test fails for unrelated reasons, leave it as-is and note it — only this plan's tests must be clean.)

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7: Commit**

```
git add pages/api/v2/admin/speakers/[xHandle]/photo.ts pages/api/v2/admin/speakers/[xHandle]/__tests__/photo.test.ts
git commit -m "feat(api): upsert reserved_profiles on host photo upload when missing"
```

---

## Task 3: Add optional `hostName` to `ReplaceSpeakerPhotoModal`

**Files:**
- Modify: `components/nomination/ReplaceSpeakerPhotoModal.tsx`

Pass-through prop so the upsert path in Task 2 gets a sensible `first_name`. No test (UI glue, change is small).

- [ ] **Step 1: Add the prop and wire it into the FormData**

In `components/nomination/ReplaceSpeakerPhotoModal.tsx`:

1. Update the props interface:

```ts
interface ReplaceSpeakerPhotoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  xHandle: string;
  /** Optional display name; sent as a `name` form field so the server can
   *  populate first_name when it has to create a new reserved_profiles row. */
  hostName?: string;
  /** Called with the new public URL after a successful upload. */
  onUploaded?: (newImageUrl: string) => void;
}
```

2. Destructure `hostName` in the component args:

```tsx
export function ReplaceSpeakerPhotoModal({
  open, onOpenChange, xHandle, hostName, onUploaded,
}: ReplaceSpeakerPhotoModalProps) {
```

3. In `handleUpload`, append the name field when present. Find:

```ts
      const formData = new FormData();
      formData.append("file", file);
```

Replace with:

```ts
      const formData = new FormData();
      formData.append("file", file);
      if (hostName && hostName.trim()) {
        formData.append("name", hostName.trim());
      }
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 3: Commit**

```
git add components/nomination/ReplaceSpeakerPhotoModal.tsx
git commit -m "feat(nom): pass optional hostName to speaker photo upload"
```

---

## Task 4: Create `useHostProfiles` hook

**Files:**
- Create: `hooks/useHostProfiles.ts`

Fixed two-slot SWR hook. Each call site passes one or two handles; nulls/empty pass through to preserve slot order. No test (thin SWR wrapper).

- [ ] **Step 1: Create the hook**

Create `hooks/useHostProfiles.ts`:

```ts
import useSWR from "swr";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export interface HostProfile {
  handle: string;
  name: string;
  image_url: string | null;
}

/** Fetch up to two host profiles by X handle (or dLogos URL handles).
 *  Returns one entry per input slot, in input order, with `null` for empty
 *  slots or when the profile lookup returns nothing.
 *
 *  Uses two `useSWR` calls (slot 0 and slot 1) to keep Rules of Hooks happy
 *  without dynamic-length hooks. Callers must pass at most 2 entries.
 */
export function useHostProfiles(
  handles: Array<string | null | undefined>,
): Array<HostProfile | null> {
  if (handles.length > 2) {
    throw new Error("useHostProfiles supports at most 2 handles");
  }

  const slot0 = handles[0] ?? null;
  const slot1 = handles[1] ?? null;

  const { data: data0 } = useSWR(
    slot0 ? `/api/v2/profiles/search?x_handle=${encodeURIComponent(slot0)}` : null,
    fetcher,
    { revalidateOnFocus: false },
  );
  const { data: data1 } = useSWR(
    slot1 ? `/api/v2/profiles/search?x_handle=${encodeURIComponent(slot1)}` : null,
    fetcher,
    { revalidateOnFocus: false },
  );

  const buildEntry = (
    handle: string | null,
    data: any,
  ): HostProfile | null => {
    if (!handle) return null;
    const first = data?.data?.[0];
    if (!first) return { handle, name: handle.replace(/^@/, ""), image_url: null };
    return {
      handle,
      name: first.first_name ?? first.name ?? handle.replace(/^@/, ""),
      image_url: first.image_url ?? null,
    };
  };

  return [buildEntry(slot0, data0), buildEntry(slot1, data1)];
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 3: Commit**

```
git add hooks/useHostProfiles.ts
git commit -m "feat(nom): add useHostProfiles hook for fixed 2-slot lookup"
```

---

## Task 5: Create `HostsAvatarStack` component

**Files:**
- Create: `components/nomination/HostsAvatarStack.tsx`
- Modify: `components/nomination/index.ts`

Visual component for 0/1/2 hosts with admin "add" placeholder. Uses the gold-ring style per CLAUDE.md `GoldRingAvatar` convention.

- [ ] **Step 1: Create the component**

Create `components/nomination/HostsAvatarStack.tsx`:

```tsx
"use client";

import React from "react";
import Image from "next/image";
import NextLink from "next/link";
import { Plus } from "lucide-react";

interface HostInput {
  handle: string;
  name: string;
  image_url?: string | null;
}

export interface HostsAvatarStackProps {
  hosts: Array<HostInput | null>;
  isAdmin: boolean;
  onAddClick?: () => void;
}

const SLOT_BASE =
  "absolute -bottom-2 -right-2 pointer-events-auto flex items-center";

/** Resolve `/{handle}` href for the dLogos profile page (matches the link
 *  used by the big speaker avatar in HeroSection). dLogos.xyz URL handles
 *  are passed through verbatim. */
function profileHref(handle: string): string {
  if (/^https?:\/\//i.test(handle)) return handle;
  if (/dlogos\.xyz/i.test(handle)) {
    return handle.startsWith("http") ? handle : `https://${handle}`;
  }
  return `/${handle.replace(/^@/, "")}`;
}

function GoldRing({
  src,
  name,
  size = "md",
}: {
  src?: string | null;
  name: string;
  size?: "md" | "sm";
}) {
  const sizeClass =
    size === "md" ? "w-12 h-12 md:w-14 md:h-14" : "w-10 h-10 md:w-12 md:h-12";
  return (
    <div className={`relative ${sizeClass}`}>
      <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-lg">
        <div className="w-full h-full rounded-full bg-white dark:bg-[#090909] p-[2px]">
          {src ? (
            <Image
              src={src}
              alt={name}
              width={80}
              height={80}
              className="w-full h-full object-cover rounded-full"
            />
          ) : (
            <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-gold2 flex items-center justify-center font-semibold text-sm">
              {name[0]?.toUpperCase() ?? "?"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function HostsAvatarStack({
  hosts,
  isAdmin,
  onAddClick,
}: HostsAvatarStackProps) {
  const filled = hosts.filter((h): h is HostInput => !!h);

  // Empty state.
  if (filled.length === 0) {
    if (!isAdmin) return null;
    return (
      <button
        type="button"
        onClick={onAddClick}
        aria-label="Add host"
        title="Add host"
        className={`${SLOT_BASE}`}
      >
        <div className="relative w-12 h-12 md:w-14 md:h-14">
          <div
            className="absolute inset-0 rounded-full p-[2px] shadow-lg"
            style={{
              background:
                "linear-gradient(135deg, #fbbf24, #f59e0b, #d97706)",
            }}
          >
            <div className="w-full h-full rounded-full bg-white dark:bg-[#090909] p-[2px]">
              <div className="w-full h-full rounded-full border-2 border-dashed border-dld-gold2/60 flex items-center justify-center text-dld-gold2">
                <Plus className="w-5 h-5" />
              </div>
            </div>
          </div>
        </div>
      </button>
    );
  }

  // 1 host.
  if (filled.length === 1) {
    const h = filled[0];
    return (
      <div className={SLOT_BASE}>
        <NextLink
          href={profileHref(h.handle)}
          className="block hover:scale-105 transition-transform"
        >
          <GoldRing src={h.image_url ?? undefined} name={h.name} />
        </NextLink>
      </div>
    );
  }

  // 2 hosts: stack with second offset to the left so both faces show.
  const [a, b] = filled;
  return (
    <div className={SLOT_BASE}>
      <NextLink
        href={profileHref(a.handle)}
        className="block hover:scale-105 transition-transform"
      >
        <GoldRing src={a.image_url ?? undefined} name={a.name} size="sm" />
      </NextLink>
      <NextLink
        href={profileHref(b.handle)}
        className="block hover:scale-105 transition-transform -ml-4"
      >
        <GoldRing src={b.image_url ?? undefined} name={b.name} size="sm" />
      </NextLink>
    </div>
  );
}
```

- [ ] **Step 2: Export from `components/nomination/index.ts`**

In `components/nomination/index.ts`, add:

```ts
export { HostsAvatarStack } from "./HostsAvatarStack";
export type { HostsAvatarStackProps } from "./HostsAvatarStack";
```

(Place near other component exports — check the file's existing structure and follow the same pattern.)

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 4: Commit**

```
git add components/nomination/HostsAvatarStack.tsx components/nomination/index.ts
git commit -m "feat(nom): add HostsAvatarStack component"
```

---

## Task 6: Create `ManageHostsModal` component

**Files:**
- Create: `components/nomination/ManageHostsModal.tsx`
- Modify: `components/nomination/index.ts`

Modal with two slots, each with name + handle inputs and a "Replace photo" button. Saves via PATCH `/api/v2/podcasts?id=…`.

- [ ] **Step 1: Create the modal**

Create `components/nomination/ManageHostsModal.tsx`:

```tsx
"use client";

import { useState, useEffect } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import { useAccessToken } from "@/hooks/useAccessToken";
import { useSWRConfig } from "swr";
import { ReplaceSpeakerPhotoModal } from "./ReplaceSpeakerPhotoModal";
import { normalizeHostHandle } from "@/utils/hostHandle";
import type { PodcastPageConfig } from "@/interfaces/podcast";
import { useHostProfiles } from "@/hooks/useHostProfiles";

interface HostSlot {
  name: string;
  handle: string;
}

export interface ManageHostsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  pageConfig: PodcastPageConfig | null;
  initialPrimary: HostSlot | null;
  initialSecondary: HostSlot | null;
  onSaved?: (updated: {
    host: string;
    host_x_handle: string | null;
    page_config: PodcastPageConfig;
  }) => void;
}

const empty = (): HostSlot => ({ name: "", handle: "" });

export function ManageHostsModal({
  open,
  onOpenChange,
  podcastId,
  pageConfig,
  initialPrimary,
  initialSecondary,
  onSaved,
}: ManageHostsModalProps) {
  const { accessToken } = useAccessToken();
  const { mutate } = useSWRConfig();

  const [slot1, setSlot1] = useState<HostSlot>(initialPrimary ?? empty());
  const [slot2, setSlot2] = useState<HostSlot | null>(initialSecondary ?? null);
  const [isSaving, setIsSaving] = useState(false);
  const [replacePhotoSlot, setReplacePhotoSlot] = useState<1 | 2 | null>(null);

  // Reset when modal re-opens with different initial values.
  useEffect(() => {
    if (open) {
      setSlot1(initialPrimary ?? empty());
      setSlot2(initialSecondary ?? null);
    }
  }, [open, initialPrimary, initialSecondary]);

  // Live previews via the same SWR lookup the page uses.
  const previews = useHostProfiles([
    slot1.handle || null,
    slot2?.handle || null,
  ]);

  const handlePhotoSlot = replacePhotoSlot === 1 ? slot1 : replacePhotoSlot === 2 ? slot2 : null;

  const handleSave = async () => {
    if (!accessToken) {
      toast({ variant: "destructive", title: "Not authenticated" });
      return;
    }

    // Validate slot 1.
    const s1Name = slot1.name.trim();
    const s1HandleRaw = slot1.handle.trim();
    const s1Normalized = s1HandleRaw ? normalizeHostHandle(s1HandleRaw) : null;
    if (s1HandleRaw && !s1Normalized) {
      toast({ variant: "destructive", title: "Invalid host 1 handle" });
      return;
    }
    if (s1Name && !s1HandleRaw) {
      toast({ variant: "destructive", title: "Host 1 needs an X handle" });
      return;
    }
    if (!s1Name && s1HandleRaw) {
      toast({ variant: "destructive", title: "Host 1 needs a name" });
      return;
    }

    // Validate slot 2 if present.
    let s2Final: { name: string; handle: string } | null = null;
    if (slot2) {
      const s2Name = slot2.name.trim();
      const s2HandleRaw = slot2.handle.trim();
      if (!s2Name && !s2HandleRaw) {
        s2Final = null; // collapsed/empty — drop it
      } else if (!s2Name || !s2HandleRaw) {
        toast({ variant: "destructive", title: "Host 2 needs both name and handle" });
        return;
      } else {
        const s2Normalized = normalizeHostHandle(s2HandleRaw);
        if (!s2Normalized) {
          toast({ variant: "destructive", title: "Invalid host 2 handle" });
          return;
        }
        s2Final = { name: s2Name, handle: s2Normalized };
      }
    }

    setIsSaving(true);
    try {
      const updatedConfig: PodcastPageConfig = {
        ...(pageConfig ?? ({} as PodcastPageConfig)),
        additional_hosts: s2Final ? [s2Final] : undefined,
      };

      const patchBody: Record<string, unknown> = {
        host: s1Name,
        host_x_handle: s1Normalized,
        page_config: updatedConfig,
      };

      const res = await fetch(`/api/v2/podcasts?id=${podcastId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(patchBody),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Save failed");
      }

      toast({ title: "Hosts updated" });
      onSaved?.({
        host: s1Name,
        host_x_handle: s1Normalized,
        page_config: updatedConfig,
      });

      // Revalidate profile lookups for both handles.
      if (s1Normalized) {
        mutate(`/api/v2/profiles/search?x_handle=${encodeURIComponent(s1Normalized)}`);
      }
      if (s2Final?.handle) {
        mutate(`/api/v2/profiles/search?x_handle=${encodeURIComponent(s2Final.handle)}`);
      }

      onOpenChange(false);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to save",
        description: err instanceof Error ? err.message : "Try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage hosts</DialogTitle>
          </DialogHeader>

          <div className="space-y-5 py-2">
            <SlotPanel
              label="Host 1"
              slot={slot1}
              preview={previews[0]}
              onChange={setSlot1}
              onReplacePhoto={() => setReplacePhotoSlot(1)}
              canRemove={false}
            />

            {slot2 ? (
              <SlotPanel
                label="Host 2"
                slot={slot2}
                preview={previews[1]}
                onChange={setSlot2}
                onReplacePhoto={() => setReplacePhotoSlot(2)}
                canRemove
                onRemove={() => setSlot2(null)}
              />
            ) : (
              <Button
                variant="outline"
                onClick={() => setSlot2(empty())}
                className="w-full"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add second host
              </Button>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Save
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Photo replacement, keyed to the active slot's handle. Mounted at root
          so closing this child doesn't dismiss the parent modal. */}
      {handlePhotoSlot && handlePhotoSlot.handle && (
        <ReplaceSpeakerPhotoModal
          open={replacePhotoSlot !== null}
          onOpenChange={(o) => { if (!o) setReplacePhotoSlot(null); }}
          xHandle={handlePhotoSlot.handle}
          hostName={handlePhotoSlot.name}
          onUploaded={(newImageUrl) => {
            const normalized = normalizeHostHandle(handlePhotoSlot.handle);
            if (normalized) {
              mutate(`/api/v2/profiles/search?x_handle=${encodeURIComponent(normalized)}`);
            }
            // Optimistically log; live preview will refresh from the SWR mutate above.
            void newImageUrl;
          }}
        />
      )}
    </>
  );
}

interface SlotPanelProps {
  label: string;
  slot: HostSlot;
  preview: { image_url: string | null } | null;
  onChange: (next: HostSlot) => void;
  onReplacePhoto: () => void;
  canRemove: boolean;
  onRemove?: () => void;
}

function SlotPanel({
  label, slot, preview, onChange, onReplacePhoto, canRemove, onRemove,
}: SlotPanelProps) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
          {label}
        </span>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="text-xs text-red-500 hover:text-red-600 inline-flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            Remove
          </button>
        )}
      </div>

      <div className="flex items-start gap-3">
        <div className="flex-shrink-0">
          {preview?.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview.image_url}
              alt={slot.name || "Host"}
              className="w-14 h-14 rounded-full object-cover ring-2 ring-amber-400"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-300 flex items-center justify-center font-semibold">
              {(slot.name || "?")[0]?.toUpperCase()}
            </div>
          )}
        </div>
        <div className="flex-1 space-y-2 min-w-0">
          <input
            type="text"
            value={slot.name}
            onChange={(e) => onChange({ ...slot, name: e.target.value })}
            placeholder="Host name"
            className="w-full text-sm px-2 py-1.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
          />
          <input
            type="text"
            value={slot.handle}
            onChange={(e) => onChange({ ...slot, handle: e.target.value })}
            placeholder="@handle, x.com/handle, or dlogos.xyz/handle"
            className="w-full text-sm px-2 py-1.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!slot.handle.trim()}
            onClick={onReplacePhoto}
          >
            <Upload className="w-3.5 h-3.5 mr-1.5" />
            Replace photo
          </Button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Export from `components/nomination/index.ts`**

Add to `components/nomination/index.ts`:

```ts
export { ManageHostsModal } from "./ManageHostsModal";
export type { ManageHostsModalProps } from "./ManageHostsModal";
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 4: Commit**

```
git add components/nomination/ManageHostsModal.tsx components/nomination/index.ts
git commit -m "feat(nom): add ManageHostsModal for admin host management"
```

---

## Task 7: Restructure `HeroSection.tsx` to render `HostsAvatarStack`

**Files:**
- Modify: `components/nomination/HeroSection.tsx:13-228`

The current overlay (lines 207-221) sits *inside* the podcast cover's `<NextLink>`. We move it out to a sibling so each host avatar can have its own link without nested anchors.

- [ ] **Step 1: Add the new props to the interface**

In `components/nomination/HeroSection.tsx`, find the `HeroSectionProps` interface (lines 13-25) and add two props:

Replace:
```ts
interface HeroSectionProps {
  nominationData: NominationData;
  customTitle?: string | null;
  rotatingTopics: RotatingTopic[];
  rotatingTopicIndex: number;
  onScrollToShape?: () => void;
  onUpvote?: (id: string, type: "statement" | "question") => void;
  isAdmin?: boolean;
  podcastId?: string;
  xHandle?: string | null;
  onCustomTitleSaved?: (title: string | null) => void;
  showSpeakerOverlay?: boolean;
}
```

With:
```ts
interface HeroSectionProps {
  nominationData: NominationData;
  customTitle?: string | null;
  rotatingTopics: RotatingTopic[];
  rotatingTopicIndex: number;
  onScrollToShape?: () => void;
  onUpvote?: (id: string, type: "statement" | "question") => void;
  isAdmin?: boolean;
  podcastId?: string;
  xHandle?: string | null;
  onCustomTitleSaved?: (title: string | null) => void;
  showSpeakerOverlay?: boolean;
  hostProfiles?: Array<{ handle: string; name: string; image_url?: string | null } | null>;
  onAddHostsClick?: () => void;
}
```

- [ ] **Step 2: Update the destructured args + import**

Add the import alongside other component imports:

```tsx
import { HostsAvatarStack } from "./HostsAvatarStack";
```

Update the function signature (line 28). Replace:
```tsx
function HeroSection({ nominationData, customTitle, rotatingTopics, rotatingTopicIndex, onScrollToShape, onUpvote, isAdmin, podcastId, xHandle, onCustomTitleSaved, showSpeakerOverlay = true }, ref) {
```

With:
```tsx
function HeroSection({ nominationData, customTitle, rotatingTopics, rotatingTopicIndex, onScrollToShape, onUpvote, isAdmin, podcastId, xHandle, onCustomTitleSaved, showSpeakerOverlay = true, hostProfiles, onAddHostsClick }, ref) {
```

- [ ] **Step 3: Restructure the podcast cover block**

Replace the entire block from line 193 (`<NextLink href={\`/podcasts/${nominationData.podcast.slug}\`} ...>`) through line 223 (`</NextLink>`):

Find:
```tsx
          <NextLink href={`/podcasts/${nominationData.podcast.slug}`} className="group flex-shrink-0 overflow-visible">
            <div className="relative w-32 h-32 md:w-40 md:h-40 group-hover:scale-105 transition-all overflow-visible">
              {/* Gradient Glow Layers - Purple */}
              <div className="absolute -inset-3 rounded-2xl opacity-50 blur-xl animate-pulse pointer-events-none" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }} />
              <div className="absolute -inset-2 rounded-2xl opacity-40 blur-lg pointer-events-none" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)", animationDelay: "150ms" }} />

              {/* Purple Gradient Ring */}
              <div className="absolute inset-0 rounded-2xl p-[3px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                <div className="w-full h-full rounded-xl bg-white dark:bg-[#090909] p-[4px]">
                  <Image src={nominationData.podcast.image} alt={nominationData.podcast.name} width={200} height={200} className="w-full h-full object-cover rounded-lg" />
                </div>
              </div>

              {/* Speaker avatar overlay — gold ring, bottom-right corner */}
              {showSpeakerOverlay && (
                <div className="absolute -bottom-2 -right-2 w-12 h-12 md:w-14 md:h-14 pointer-events-none">
                  <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-lg">
                    <div className="w-full h-full rounded-full bg-white dark:bg-[#090909] p-[2px]">
                      <Image
                        src={getHighResTwitterAvatar(nominationData.speaker.image)}
                        alt={nominationData.speaker.name}
                        width={80}
                        height={80}
                        className="w-full h-full object-cover rounded-full"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </NextLink>
```

Replace with:
```tsx
          <div className="relative w-32 h-32 md:w-40 md:h-40 flex-shrink-0 overflow-visible">
            <NextLink
              href={`/podcasts/${nominationData.podcast.slug}`}
              className="group block w-full h-full relative overflow-visible"
            >
              <div className="relative w-full h-full group-hover:scale-105 transition-all overflow-visible">
                {/* Gradient Glow Layers - Purple */}
                <div className="absolute -inset-3 rounded-2xl opacity-50 blur-xl animate-pulse pointer-events-none" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }} />
                <div className="absolute -inset-2 rounded-2xl opacity-40 blur-lg pointer-events-none" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)", animationDelay: "150ms" }} />

                {/* Purple Gradient Ring */}
                <div className="absolute inset-0 rounded-2xl p-[3px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                  <div className="w-full h-full rounded-xl bg-white dark:bg-[#090909] p-[4px]">
                    <Image src={nominationData.podcast.image} alt={nominationData.podcast.name} width={200} height={200} className="w-full h-full object-cover rounded-lg" />
                  </div>
                </div>
              </div>
            </NextLink>

            {/* Host avatar overlay — sibling of the podcast NextLink so each
                host can have its own link without nested anchors. */}
            {showSpeakerOverlay && (
              <HostsAvatarStack
                hosts={hostProfiles ?? []}
                isAdmin={!!isAdmin}
                onAddClick={onAddHostsClick}
              />
            )}
          </div>
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 5: Commit**

```
git add components/nomination/HeroSection.tsx
git commit -m "feat(nom): render HostsAvatarStack overlay on podcast cover"
```

---

## Task 8: Extend `AdminEditButton` with nomination-context dropdown items

**Files:**
- Modify: `components/admin/AdminEditButton.tsx:34-340`

Add two new dropdown items for `context === "nomination"`: Manage hosts and Customize layout. Modal state lives at the page; the dropdown invokes callbacks.

- [ ] **Step 1: Add new optional props**

In `components/admin/AdminEditButton.tsx`, find the `AdminEditButtonProps` interface (line 45). Add three new optional props at the bottom, just before the closing brace:

```ts
  // Nomination-context callbacks. Modal state owned by the page; the
  // dropdown only fires the open intent.
  onManageHostsOpen?: () => void;
  onLayoutEditOpen?: () => void;
```

- [ ] **Step 2: Destructure them in the component args**

Find the function args (lines 89-118). Add the new props to the destructure (alongside other optional props near the bottom):

```tsx
  onManageHostsOpen,
  onLayoutEditOpen,
```

- [ ] **Step 3: Compute when nomination layout edit + hosts items should show**

After the `showEditLayout` line at 217, add:

```tsx
  // Nomination-context: show layout-edit and manage-hosts dropdown items
  // when the page provides the corresponding callback.
  const showNominationLayoutEdit = context === "nomination" && !!onLayoutEditOpen;
  const showManageHosts = context === "nomination" && !!onManageHostsOpen && !!podcast;
```

- [ ] **Step 4: Add the new items to the dropdown**

Import `Users` if not already imported (it is — line 4) and `Pencil` (also already imported as `Icon`). For "Manage hosts" we'll use `Users`; for "Customize layout" we'll use the existing `LayoutGrid` import.

Find the existing podcast layout-edit `DropdownMenuItem` (lines 233-242) and add the two new nomination items immediately after it (so all "page-level" actions are grouped together before the separator at line 298):

After:
```tsx
          {/* Edit Layout (podcast page only) */}
          {showEditLayout && (
            <DropdownMenuItem
              onClick={() => setEditLayoutModalOpen(true)}
              className="cursor-pointer"
            >
              <LayoutGrid className="mr-2 h-4 w-4" />
              Edit Layout
            </DropdownMenuItem>
          )}
```

Add:
```tsx
          {/* Customize Layout (nomination context — modal owned by the page) */}
          {showNominationLayoutEdit && (
            <DropdownMenuItem
              onClick={() => onLayoutEditOpen?.()}
              className="cursor-pointer"
            >
              <LayoutGrid className="mr-2 h-4 w-4" />
              Customize Layout
            </DropdownMenuItem>
          )}

          {/* Manage Hosts (nomination context — modal owned by the page) */}
          {showManageHosts && (
            <DropdownMenuItem
              onClick={() => onManageHostsOpen?.()}
              className="cursor-pointer"
            >
              <Users className="mr-2 h-4 w-4" />
              Manage Hosts
            </DropdownMenuItem>
          )}
```

- [ ] **Step 5: Update the trailing separator condition**

The separator at line 298 today fires when *any* of the page-level items rendered. Add the new conditions to keep the separator semantics consistent. Find:

```tsx
          {(showEditLayout || onSeedPage || onSeedSuccess || (context === "nomination" && onSeedNominationSuccess && podcast && speaker?.x_handle)) && <DropdownMenuSeparator />}
```

Replace with:
```tsx
          {(showEditLayout || showNominationLayoutEdit || showManageHosts || onSeedPage || onSeedSuccess || (context === "nomination" && onSeedNominationSuccess && podcast && speaker?.x_handle)) && <DropdownMenuSeparator />}
```

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7: Commit**

```
git add components/admin/AdminEditButton.tsx
git commit -m "feat(admin): add Manage Hosts + Customize Layout to nomination dropdown"
```

---

## Task 9: Wire it all into the nomination page

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

This is the integration step. Add modal state, build host handles, plumb props to `HeroSection` and `AdminEditButton`, mount `ManageHostsModal`, remove the standalone Customize-layout button.

- [ ] **Step 1: Add imports**

Near other `@/components/nomination` and hook imports near the top of the file, add:

```ts
import { ManageHostsModal } from "@/components/nomination";
import { useHostProfiles } from "@/hooks/useHostProfiles";
```

(Check `components/nomination/index.ts` already exports `ManageHostsModal` from Task 6.)

- [ ] **Step 2: Add modal state alongside `showLayoutModal`**

Find line 1615:
```ts
  const [showLayoutModal, setShowLayoutModal] = useState(false);
```

Add immediately below it:
```ts
  const [manageHostsOpen, setManageHostsOpen] = useState(false);
```

- [ ] **Step 3: Compute host handles + profiles**

Find where the page reads `podcast?.id` and other podcast-derived values for the hero (search for `podcast?.host_x_handle` — likely doesn't exist yet). Add a memoized handle list and the profile lookup near where `localPageConfig` is defined. After the `localPageConfig` declaration (search for `localPageConfig`), add:

```tsx
  // Build the host handle list (slot 1 = primary host on podcast row,
  // slot 2 = first additional host in page_config). Capped at 2 by the editor.
  const hostHandles = useMemo<Array<string | null>>(() => {
    const primary = podcast?.host_x_handle?.trim() || null;
    const secondary = localPageConfig?.additional_hosts?.[0]?.handle?.trim() || null;
    return [primary, secondary];
  }, [podcast?.host_x_handle, localPageConfig?.additional_hosts]);

  const hostProfiles = useHostProfiles(hostHandles);
```

(`useMemo` is already imported on line 1.)

- [ ] **Step 4: Pass new props to `<HeroSection>`**

Find the `<HeroSection ...>` invocation (lines 3267-3309). Inside the props, add:

```tsx
                  hostProfiles={hostProfiles}
                  onAddHostsClick={() => setManageHostsOpen(true)}
```

- [ ] **Step 5: Remove the standalone Customize-layout button**

Find lines 3266-3274:
```tsx
                <button
                  type="button"
                  onClick={() => setShowLayoutModal(true)}
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors h-auto inline-flex items-center justify-center"
                  title="Customize layout"
                  aria-label="Customize layout"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
```

Delete this `<button>` block entirely (and the `LayoutGrid` import at line 47 if no other usage remains in this file — search for `LayoutGrid` in the file first; if other usages exist, keep the import).

- [ ] **Step 6: Pass new callbacks to `<AdminEditButton>`**

Find the `<AdminEditButton>` invocation in the same area (a few lines above the deleted button). Add to its props:

```tsx
                  onLayoutEditOpen={() => setShowLayoutModal(true)}
                  onManageHostsOpen={() => setManageHostsOpen(true)}
```

(The page may pass `pageConfig` and `onPageConfigChange` already; if not, add them too:
```tsx
                  pageConfig={localPageConfig}
                  onPageConfigChange={setLocalPageConfig}
```
— check the existing prop list to avoid duplicates.)

- [ ] **Step 7: Mount `<ManageHostsModal>` next to `<EditNominationLayoutModal>`**

Find the `<EditNominationLayoutModal>` mount at lines 4305-4315 (search for `EditNominationLayoutModal`). Immediately after that block, add:

```tsx
        {/* Admin: Manage hosts */}
        {isAdmin && podcast?.id && (
          <ManageHostsModal
            open={manageHostsOpen}
            onOpenChange={setManageHostsOpen}
            podcastId={podcast.id}
            pageConfig={localPageConfig ?? null}
            initialPrimary={
              podcast.host || podcast.host_x_handle
                ? { name: podcast.host ?? "", handle: podcast.host_x_handle ?? "" }
                : null
            }
            initialSecondary={localPageConfig?.additional_hosts?.[0] ?? null}
            onSaved={(updated) => {
              // Patch local state so the overlay refreshes immediately.
              setLocalPageConfig(updated.page_config);
              // The page's `podcast` may come from SWR — trigger a revalidate
              // (look for a `mutatePodcast` or similar in scope; otherwise the
              // SWR keys for this podcast will revalidate on focus).
            }}
          />
        )}
```

If the page has a function for revalidating the podcast SWR (search for `mutatePodcast`, `swrMutate`, or similar SWR mutate calls already used after admin actions), add a call to it inside `onSaved` to refresh `podcast.host` / `podcast.host_x_handle`.

- [ ] **Step 8: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 9: Commit**

```
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx
git commit -m "feat(nom): wire host overlay + ManageHostsModal into nomination page"
```

---

## Task 10: Manual verification

**Files:** none (browser smoke).

Per CLAUDE.md: UI changes must be tested in a browser before claiming completion.

- [ ] **Step 1: Run the dev server**

```
npm run dev
```

- [ ] **Step 2: Open a nomination page that has no host configured**

Navigate to `http://localhost:3000/podcasts/<some-podcast-slug>/guests/<some-x-handle>`. As a non-admin: confirm no overlay appears on the podcast cover (when `hero_speaker_overlay` flag is on). As an admin: confirm the dashed-ring "+ Add host" placeholder appears in the bottom-right of the podcast cover.

- [ ] **Step 3: Open the admin dropdown**

As admin, click the admin pencil button. Confirm the dropdown shows "Customize Layout" and "Manage Hosts" items, and that there's no longer a separate `<LayoutGrid>` button outside the dropdown.

- [ ] **Step 4: Add a host via the modal**

Click "Manage Hosts". Fill in name + handle for slot 1, save. Confirm:
- Toast "Hosts updated".
- The overlay updates to a single gold-ring avatar (initials if no profile image).
- Clicking the avatar navigates to `/{handle}` (the dLogos profile).

- [ ] **Step 5: Upload a host photo**

Reopen "Manage Hosts". Click "Replace photo" on slot 1, choose a JPEG, upload. Confirm:
- Toast "Speaker photo updated".
- The slot preview updates with the new image.
- Closing/reopening the modal shows the same image.
- The overlay on the page renders the uploaded image (may need to revalidate by interacting; check that within ~10s the image is live).

- [ ] **Step 6: Add a second host**

In the modal, click "+ Add second host". Fill in name + handle for slot 2, save. Confirm:
- Overlay now shows two overlapping circles, both faces visible.
- Each links to its own `/{handle}`.

- [ ] **Step 7: Remove the second host**

Reopen the modal, click "Remove" on slot 2, save. Confirm overlay returns to a single avatar.

- [ ] **Step 8: Validate error states**

In the modal, leave slot 1 name empty but type a handle, save. Confirm an error toast and the modal stays open. Try an invalid handle like `not a handle!@#` — confirm the same.

- [ ] **Step 9: Type-check final state**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 10: Run all tests**

Run: `npx jest`
Expected: green (or only pre-existing unrelated failures).

- [ ] **Step 11: No commit**

This task is verification only. If any step uncovered an issue, return to the relevant task and fix it. Otherwise we're done — branch contains 9 commits implementing the spec.

---

## Self-Review Notes

**Spec coverage check:**
- ✅ Overlay shows host(s) avatar stack (Task 5, 7)
- ✅ Overlay flag ON + 0 hosts + admin → "add" placeholder (Task 5, in `HostsAvatarStack`)
- ✅ Overlay flag ON + 0 hosts + non-admin → nothing (Task 5)
- ✅ Admin manages up to 2 hosts via dropdown → modal (Task 6, 8, 9)
- ✅ Reuse existing speaker photo upload endpoint (Task 6 calls `ReplaceSpeakerPhotoModal`)
- ✅ Server upserts `reserved_profiles` so uploaded image reachable via profile-search (Task 2)
- ✅ Standalone Customize-layout button folded into the dropdown (Task 8, 9)
- ✅ Each host avatar links to dLogos profile (Task 5, `profileHref`)
- ✅ Existing `hero_speaker_overlay` flag still gates visibility (Task 7)
- ✅ Non-negotiable tests only (Task 1: hostHandle util test, Task 2: photo handler upsert test)
- ✅ No schema migration (uses existing fields)
- ✅ No new API endpoint (PATCH `/api/v2/podcasts` already accepts the body shape)

**Type/name consistency:**
- `HostInput` (in `HostsAvatarStack`) and `HostProfile` (returned by `useHostProfiles`) share `{handle, name, image_url}` shape — `HostsAvatarStack` accepts `HostProfile | null` entries via its `hosts: Array<HostInput | null>` prop because `HostProfile` is structurally compatible.
- `ManageHostsModal` builds `HostSlot {name, handle}` for slot state — distinct from `HostInput` (no `image_url`) because the slot owns text input only.
- `normalizeHostHandle` returns `string | null` — every call site checks for null.
- `additional_hosts: Array<{ name; handle }>` in `PodcastPageConfig` matches the existing field declared in `interfaces/podcast.ts:53-54`.

No placeholders, no TBDs. Plan ready for execution.
