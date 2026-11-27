# Nomination Page Admin Controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship six admin features on the nomination page (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`): per-page show/hide toggles for the topics carousel and stats card, faceted tabs in the "What People Are Saying" section (All / dynamic platform tabs / Others) with lazy link fetching, an admin "Replace speaker photo" flow that invalidates stale canvas-rendered share images, ordering safeguards on embedded media (visible order badges, Auto-order button, always-renormalize on save), and a "Paste from Claude" flow for Why-This-Matters that parses JSON output.

**Architecture:** Reuse the existing `podcast_nomination_metadata.page_config` JSONB column for new toggle ids (no DB schema change). One new Supabase storage bucket (`speaker-profile-images`) and one new API endpoint (`POST /api/v2/admin/speakers/[xHandle]/photo`) that uploads + invalidates rendered share-image files in `seo-images` so the existing `useEnsureShareImages` canvas hook regenerates lazily. Two new modals (`ReplaceSpeakerPhotoModal`, `PasteFromClaudeModal`) and one pure parser. The standalone `case "deep_dive"` rendering block stays — its default `visible` flips to `false`. Existing OpenAI "Seed with AI" path is untouched. No bulk endpoints; existing per-item embedded-media routes stay.

**Tech Stack:** Next.js Pages Router, TypeScript, Supabase (Postgres + service-role client + Storage), SWR, TailwindCSS, Radix UI/ShadCN, Jest (`jest.config.js` already present, `*.test.ts(x)` colocated under `__tests__/`).

**Spec:** `docs/superpowers/specs/2026-04-27-nomination-admin-controls-design.md`

---

## File Structure

**Create:**
- `components/nomination/isSectionVisible.ts` — pure helper to read `page_config.sections`
- `components/nomination/__tests__/isSectionVisible.test.ts`
- `components/nomination/savingSectionTabs.ts` — pure helpers for tab derivation (platform list, page slicing)
- `components/nomination/__tests__/savingSectionTabs.test.ts`
- `components/nomination/parseClaudePaste.ts` — pure parser
- `components/nomination/__tests__/parseClaudePaste.test.ts`
- `components/nomination/PasteFromClaudeModal.tsx`
- `components/nomination/ReplaceSpeakerPhotoModal.tsx`
- `pages/api/v2/admin/speakers/[xHandle]/photo.ts`
- `supabase/migrations/20260427000000_create_speaker_profile_images_bucket.sql`

**Modify:**
- `components/nomination/EditNominationLayoutModal.tsx` — add `topics_carousel`, `stats` ids; flip `deep_dive` default to `false`
- `components/nomination/NominationEmbeddedMediaSection.tsx` — add tab strip + pagination + lazy link fetch
- `components/nomination/NominationEmbeddedMediaManager.tsx` — visible order badges, Auto-order, renormalize on save
- `components/admin/AdminEditButton.tsx` — add "Replace speaker photo" entry
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — wrap topics carousel & stats with `isSectionVisible`; pass `initialNominationLinks` to saying section; wire up Paste-from-Claude entry points

---

## Task 1: Section visibility helper + tests

**Files:**
- Create: `components/nomination/isSectionVisible.ts`
- Create: `components/nomination/__tests__/isSectionVisible.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// components/nomination/__tests__/isSectionVisible.test.ts
import { isSectionVisible } from "../isSectionVisible";
import type { NominationPageSection } from "../EditNominationLayoutModal";

describe("isSectionVisible", () => {
  it("returns the default when sections is undefined", () => {
    expect(isSectionVisible(undefined, "stats", true)).toBe(true);
    expect(isSectionVisible(undefined, "stats", false)).toBe(false);
  });

  it("returns the default when sections is an empty array", () => {
    expect(isSectionVisible([], "stats", true)).toBe(true);
  });

  it("returns the default when the id is not in the array", () => {
    const sections: NominationPageSection[] = [
      { id: "context", visible: true, order: 1 },
    ];
    expect(isSectionVisible(sections, "stats", false)).toBe(false);
    expect(isSectionVisible(sections, "stats", true)).toBe(true);
  });

  it("returns the stored visibility when present (overrides default)", () => {
    const sections: NominationPageSection[] = [
      { id: "stats", visible: false, order: 1 },
    ];
    expect(isSectionVisible(sections, "stats", true)).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest components/nomination/__tests__/isSectionVisible.test.ts`
Expected: FAIL — `isSectionVisible` not exported.

- [ ] **Step 3: Implement the helper**

```ts
// components/nomination/isSectionVisible.ts
import type {
  NominationPageSection,
  NominationSectionId,
} from "./EditNominationLayoutModal";

/**
 * Read visibility for a given section id from the persisted page_config.
 * Returns `defaultVisible` when the id is not present (older config rows
 * that predate the section, or rows with no page_config at all).
 */
export function isSectionVisible(
  sections: NominationPageSection[] | undefined,
  id: NominationSectionId,
  defaultVisible: boolean,
): boolean {
  if (!sections?.length) return defaultVisible;
  const found = sections.find((s) => s.id === id);
  return found ? found.visible : defaultVisible;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest components/nomination/__tests__/isSectionVisible.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add components/nomination/isSectionVisible.ts components/nomination/__tests__/isSectionVisible.test.ts
git commit -m "feat(nomination): add isSectionVisible helper"
```

---

## Task 2: Extend EditNominationLayoutModal with new ids and flip deep_dive default

**Files:**
- Modify: `components/nomination/EditNominationLayoutModal.tsx`

- [ ] **Step 1: Add the new ids to `NominationSectionId` union**

Find:
```ts
export type NominationSectionId =
  | "context"
  | "voices"
  | "catalysts"
  | "updates"
  | "shape"
  | "supporters"
  | "deep_dive"
  | "related"
  | "saying";
```

Replace with:
```ts
export type NominationSectionId =
  | "context"
  | "voices"
  | "catalysts"
  | "updates"
  | "shape"
  | "supporters"
  | "deep_dive"
  | "related"
  | "saying"
  | "topics_carousel"
  | "stats";
```

- [ ] **Step 2: Add labels for the new ids**

Find:
```ts
const SECTION_LABELS: Record<NominationSectionId, string> = {
  context: "Context (Why it matters)",
  voices: "Voices (Videos)",
  catalysts: "Catalysts (Endorsers)",
  updates: "Updates",
  shape: "Shape the discussion (Topics & Questions)",
  supporters: "Supporters",
  deep_dive: "Deep dive",
  related: "Related nominations",
  saying: "What People Are Saying",
};
```

Replace with:
```ts
const SECTION_LABELS: Record<NominationSectionId, string> = {
  context: "Context (Why it matters)",
  voices: "Voices (Videos)",
  catalysts: "Catalysts (Endorsers)",
  updates: "Updates",
  shape: "Shape the discussion (Topics & Questions)",
  supporters: "Supporters",
  deep_dive: "Deep dive",
  related: "Related nominations",
  saying: "What People Are Saying",
  topics_carousel: "Topics carousel",
  stats: "Stats card",
};
```

- [ ] **Step 3: Update `DEFAULT_NOMINATION_SECTIONS` (flip deep_dive, add new entries)**

Find:
```ts
export const DEFAULT_NOMINATION_SECTIONS: NominationPageSection[] = [
  { id: "context", visible: true, order: 1 },
  { id: "voices", visible: true, order: 2 },
  { id: "catalysts", visible: true, order: 3 },
  { id: "updates", visible: true, order: 4 },
  { id: "shape", visible: true, order: 5 },
  { id: "saying", visible: true, order: 6 },
  { id: "supporters", visible: true, order: 7 },
  { id: "deep_dive", visible: true, order: 8 },
  { id: "related", visible: true, order: 9 },
];
```

Replace with:
```ts
export const DEFAULT_NOMINATION_SECTIONS: NominationPageSection[] = [
  { id: "context", visible: true, order: 1 },
  { id: "voices", visible: true, order: 2 },
  { id: "catalysts", visible: true, order: 3 },
  { id: "updates", visible: true, order: 4 },
  { id: "shape", visible: true, order: 5 },
  { id: "saying", visible: true, order: 6 },
  { id: "supporters", visible: true, order: 7 },
  { id: "deep_dive", visible: false, order: 8 },
  { id: "related", visible: true, order: 9 },
  { id: "topics_carousel", visible: true, order: 10 },
  { id: "stats", visible: true, order: 11 },
];
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 5: Commit**

```bash
git add components/nomination/EditNominationLayoutModal.tsx
git commit -m "feat(nomination): add topics_carousel/stats toggles, flip deep_dive default off"
```

---

## Task 3: Gate topics carousel + stats render via isSectionVisible on nomination page

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

This task wires the two new toggles into the page render. The standalone deep-dive section is already config-driven, so its default flip from Task 2 is enough.

- [ ] **Step 1: Import the helper**

Add to existing imports near the other `@/components/nomination/...` imports:

```ts
import { isSectionVisible } from "@/components/nomination/isSectionVisible";
```

- [ ] **Step 2: Locate the page_config sections variable**

Search the file for `page_config` to find where the parsed config / sections array is in scope. (It is already used in the section-render switch.) Confirm a local variable like `pageConfig?.sections` (or whatever the existing identifier is) is in scope around the hero render and the `NominationPulseCard` render.

- [ ] **Step 3: Gate the rotating topics carousel**

Around line 2782 the page passes `rotatingTopics={realRotatingTopics}` to `<HeroSection ... />`. Replace that single prop with a conditional:

Find:
```tsx
                  rotatingTopics={realRotatingTopics}
```

Replace with:
```tsx
                  rotatingTopics={
                    isSectionVisible(pageConfig?.sections, "topics_carousel", true)
                      ? realRotatingTopics
                      : []
                  }
```

(Hero treats an empty `rotatingTopics` array as "no carousel" — verify by reading `HeroSection` if uncertain. If Hero requires a different prop value to skip rendering, swap to `undefined`.)

- [ ] **Step 4: Gate `NominationPulseCard`**

Find the existing render (around lines 2793–2802):
```tsx
                <NominationPulseCard
                  topicsCount={topicsPagination?.total_count ?? realTopicsData?.length ?? 0}
                  ...
                />
```

Wrap with the helper:
```tsx
                {isSectionVisible(pageConfig?.sections, "stats", true) && (
                  <NominationPulseCard
                    topicsCount={topicsPagination?.total_count ?? realTopicsData?.length ?? 0}
                    ...
                  />
                )}
```

(Preserve the existing prop set; only the wrapper changes.)

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Manual smoke**

Run: `npm run dev` (port 3100 if configured, else 3000).
Open a nomination page as an admin. Open "Customize Nomination Layout" → toggle "Topics carousel" off → save → confirm the rotating carousel disappears. Toggle off "Stats card" → save → confirm `NominationPulseCard` disappears. Toggle both back on → confirm they return.

- [ ] **Step 7: Commit**

```bash
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx
git commit -m "feat(nomination): gate topics carousel & stats card behind page_config toggles"
```

---

## Task 4: Embedded media ordering safeguards (badges, Auto-order, renormalize-on-save)

**Files:**
- Modify: `components/nomination/NominationEmbeddedMediaManager.tsx`

- [ ] **Step 1: Replace the index-based pill with the actual `order` value**

Find:
```tsx
                          <Badge variant="outline" className="text-xs">
                            #{idx + 1}
                          </Badge>
```

Replace with:
```tsx
                          <Badge variant="outline" className="text-xs">
                            #{item.order}
                          </Badge>
```

- [ ] **Step 2: Add an `Auto-order` handler**

Insert just above `handleSave`:

```tsx
  // Renumber non-deleted items to 0..N-1 by their current `order`, preserving
  // the admin's visible intent (chevron moves are reflected in `order`).
  const handleAutoOrder = () => {
    const active = media
      .filter((m) => !m.isDeleted)
      .sort((a, b) => a.order - b.order)
      .map((m, i) => ({ ...m, order: i }));
    const deleted = media.filter((m) => m.isDeleted);
    setMedia([...active, ...deleted]);
  };
```

- [ ] **Step 3: Renormalize at the start of `handleSave`**

Find the start of `handleSave`:
```tsx
  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Items to delete (existing items marked as deleted)
      const toDelete = media.filter(m => m.isDeleted && !m.isNew);
```

Insert renormalization before reading `toDelete`:
```tsx
  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Always renormalize order so two cards never share the same order on save.
      const normalizedActive = media
        .filter((m) => !m.isDeleted)
        .sort((a, b) => a.order - b.order)
        .map((m, i) => ({ ...m, order: i }));
      const deletedItems = media.filter((m) => m.isDeleted);
      const normalized = [...normalizedActive, ...deletedItems];

      // Items to delete (existing items marked as deleted)
      const toDelete = normalized.filter((m) => m.isDeleted && !m.isNew);
```

Then update the two subsequent lines to read from `normalized`:

Find:
```tsx
      // Items to create (new items not deleted)
      const toCreate = media.filter(m => m.isNew && !m.isDeleted);

      // Items to update (existing items not deleted - for reorder/edit)
      const toUpdate = media.filter(m => !m.isNew && !m.isDeleted);
```

Replace with:
```tsx
      // Items to create (new items not deleted)
      const toCreate = normalized.filter((m) => m.isNew && !m.isDeleted);

      // Items to update (existing items not deleted - for reorder/edit)
      const toUpdate = normalized.filter((m) => !m.isNew && !m.isDeleted);
```

- [ ] **Step 4: Add the Auto-order button to the modal footer**

Find the footer:
```tsx
        <div className="flex justify-end gap-2 pt-4 border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Save Changes
          </Button>
        </div>
```

Replace with:
```tsx
        <div className="flex justify-end gap-2 pt-4 border-t">
          <Button variant="outline" onClick={handleAutoOrder} disabled={isSaving}>
            Auto-order
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Save Changes
          </Button>
        </div>
```

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Manual smoke**

`npm run dev`. As admin, open a nomination page, click the embed media admin pencil. Reorder a few cards via chevrons — the `#N` badge should update to match. Click Auto-order — collapses any gaps. Click Save — confirm rows persist with sequential 0..N-1 in the DB (`select id, "order" from embedded_media where podcast_id = ... and x_handle = ...`).

- [ ] **Step 7: Commit**

```bash
git add components/nomination/NominationEmbeddedMediaManager.tsx
git commit -m "feat(nomination): add Auto-order button + renormalize-on-save for embedded media"
```

---

## Task 5: Create speaker-profile-images storage bucket

**Files:**
- Create: `supabase/migrations/20260427000000_create_speaker_profile_images_bucket.sql`

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/20260427000000_create_speaker_profile_images_bucket.sql
--
-- Creates a public-read storage bucket for admin-uploaded raw speaker photos.
-- Writes are restricted to the service role (no anon insert/update policy).
-- Used by POST /api/v2/admin/speakers/[xHandle]/photo to overwrite the file
-- at path "{handle_lower}.{ext}" and update reserved_profiles.image_url.

INSERT INTO storage.buckets (id, name, public)
VALUES ('speaker-profile-images', 'speaker-profile-images', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read speaker-profile-images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'speaker-profile-images');
```

- [ ] **Step 2: Apply locally**

Run: `npx supabase db reset` (if the workflow is full-reset) **OR** `npx supabase migration up` (if incremental migration is the project convention — check recent migration history). If unsure, check `package.json` scripts and `supabase/config.toml`. Confirm the bucket exists:

```bash
psql "$SUPABASE_DB_URL" -c "select id, public from storage.buckets where id = 'speaker-profile-images';"
```

Expected: one row, `public = t`.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260427000000_create_speaker_profile_images_bucket.sql
git commit -m "feat(storage): create speaker-profile-images bucket"
```

---

## Task 6: Speaker photo upload API endpoint with cache invalidation

**Files:**
- Create: `pages/api/v2/admin/speakers/[xHandle]/photo.ts`

- [ ] **Step 1: Write the endpoint**

```ts
// pages/api/v2/admin/speakers/[xHandle]/photo.ts
//
// POST multipart/form-data { file: image }
// 1. Uploads to speaker-profile-images/{handle}.{ext}
// 2. Updates reserved_profiles.image_url and profiles.image_url for that handle
// 3. Deletes stale canvas-rendered share images from seo-images so they re-render
// Requires admin (dlogos.xyz email).

import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import fs from "fs";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import {
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { isDLogosEmail } from "@/utils/utils";

export const config = {
  api: { bodyParser: false },
};

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const TONES = ["gd", "gc", "gt", "gh", "gr"];

function parseForm(
  req: NextApiRequest,
): Promise<{ fields: formidable.Fields; files: formidable.Files }> {
  const form = formidable({ maxFileSize: 5 * 1024 * 1024 });
  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) reject(err);
      else resolve({ fields, files });
    });
  });
}

function extFromMime(mime: string): string {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  return "jpg";
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const user = await getBackendSupabaseUser(req);
  if (!user?.email || !isDLogosEmail(user.email)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  const rawHandle = req.query.xHandle;
  const xHandleParam = Array.isArray(rawHandle) ? rawHandle[0] : rawHandle;
  if (!xHandleParam) {
    return res.status(400).json(errorResponse("Missing xHandle"));
  }
  const handle = xHandleParam.replace(/^@/, "").toLowerCase();
  if (!handle) {
    return res.status(400).json(errorResponse("Invalid xHandle"));
  }

  try {
    const { files } = await parseForm(req);
    const fileEntry = Array.isArray(files.file) ? files.file[0] : files.file;
    if (!fileEntry) {
      return res.status(400).json(errorResponse("Missing file upload"));
    }
    const mime = fileEntry.mimetype || "image/jpeg";
    if (!ALLOWED_MIME.has(mime)) {
      return res.status(400).json(errorResponse(`Unsupported MIME: ${mime}`));
    }
    const ext = extFromMime(mime);
    const storagePath = `${handle}.${ext}`;

    const fileBuffer = fs.readFileSync(fileEntry.filepath);
    fs.unlink(fileEntry.filepath, () => {});

    const service = createBackendServiceRoleClient();

    // 1. Upload to the new bucket
    const { error: uploadError } = await service.storage
      .from("speaker-profile-images")
      .upload(storagePath, fileBuffer, { contentType: mime, upsert: true });
    if (uploadError) {
      console.error("Speaker photo upload error:", uploadError);
      return res.status(500).json(errorResponse("Failed to upload image"));
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicUrl =
      `${supabaseUrl}/storage/v1/object/public/speaker-profile-images/${storagePath}`;

    // 2. Update reserved_profiles.image_url and profiles.image_url
    const { error: rpUpdateError } = await service
      .from("reserved_profiles")
      .update({ image_url: publicUrl })
      .filter("reserved_x_handle", "ilike", handle); // case-insensitive
    if (rpUpdateError) {
      console.error("reserved_profiles update error:", rpUpdateError);
      // Continue — failure here shouldn't block the upload, but log it.
    }
    const { error: pUpdateError } = await service
      .from("profiles")
      .update({ image_url: publicUrl })
      .filter("x_handle", "ilike", handle);
    if (pUpdateError) {
      console.error("profiles update error:", pUpdateError);
    }

    // 3. Build the list of stale rendered share images to delete from seo-images
    const paths: string[] = [`share/speaker/${handle}/sd.jpg`];
    const { data: noms, error: nomError } = await service
      .from("podcast_nomination")
      .select("podcasts:podcast_id(slug)")
      .ilike("x_handle", handle);
    if (nomError) {
      console.error("nomination lookup error:", nomError);
    }
    const slugs: string[] =
      (noms ?? [])
        .map((row: { podcasts?: { slug?: string } | null }) => row.podcasts?.slug)
        .filter((s): s is string => typeof s === "string" && s.length > 0);
    for (const slug of slugs) {
      for (const tone of TONES) {
        paths.push(`share/guest/${slug}/${handle}/${tone}.jpg`);
      }
    }
    const { error: removeError } = await service.storage
      .from("seo-images")
      .remove(paths);
    if (removeError) {
      // remove() returns no error for "not found"; this only fires for permission issues.
      console.error("seo-images remove error:", removeError);
    }

    return res.status(200).json(
      successResponse({
        image_url: publicUrl,
        invalidated_count: paths.length,
      }),
    );
  } catch (err) {
    console.error("Speaker photo handler error:", err);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Lint**

Run: `npx eslint pages/api/v2/admin/speakers/[xHandle]/photo.ts`
Expected: no errors.

- [ ] **Step 4: Manual smoke**

`npm run dev`. With an admin session cookie, run:

```bash
curl -i -X POST -H "Cookie: <copy-from-browser>" \
  -F "file=@/path/to/photo.jpg" \
  "http://localhost:3000/api/v2/admin/speakers/elonmusk/photo"
```

Expected: `200` with `{ success: true, data: { image_url, invalidated_count: N } }`. Hit the public URL in a browser to confirm the image loaded. Verify `reserved_profiles.image_url` now points to the new URL.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/speakers/[xHandle]/photo.ts
git commit -m "feat(admin): speaker photo upload API w/ canvas share-image cache invalidation"
```

---

## Task 7: ReplaceSpeakerPhotoModal component

**Files:**
- Create: `components/nomination/ReplaceSpeakerPhotoModal.tsx`

- [ ] **Step 1: Write the modal**

```tsx
// components/nomination/ReplaceSpeakerPhotoModal.tsx
"use client";

import { useState, useRef } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Upload } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAccessToken } from "@/hooks/useAccessToken";

interface ReplaceSpeakerPhotoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  xHandle: string;
  /** Called with the new public URL after a successful upload. */
  onUploaded?: (newImageUrl: string) => void;
}

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 5 * 1024 * 1024;

export function ReplaceSpeakerPhotoModal({
  open, onOpenChange, xHandle, onUploaded,
}: ReplaceSpeakerPhotoModalProps) {
  const { accessToken } = useAccessToken();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handlePick = (f: File | null) => {
    if (!f) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    if (f.size > MAX_BYTES) {
      toast({ title: "File too large", description: "Max 5 MB.", variant: "destructive" });
      return;
    }
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  };

  const handleUpload = async () => {
    if (!file) return;
    setIsUploading(true);
    try {
      const handle = xHandle.replace(/^@/, "").toLowerCase();
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/v2/admin/speakers/${handle}/photo`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Upload failed");
      }
      const { image_url, invalidated_count } = data.data as {
        image_url: string; invalidated_count: number;
      };
      toast({
        title: "Speaker photo updated",
        description: `${invalidated_count} share image${invalidated_count === 1 ? "" : "s"} will regenerate on next visit.`,
      });
      onUploaded?.(image_url);
      onOpenChange(false);
      setFile(null);
      setPreviewUrl(null);
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Replace speaker photo</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => handlePick(e.target.files?.[0] ?? null)}
          />
          <Button
            variant="outline"
            className="w-full"
            onClick={() => inputRef.current?.click()}
            disabled={isUploading}
          >
            <Upload className="w-4 h-4 mr-2" />
            {file ? "Choose a different image" : "Choose image"}
          </Button>

          {previewUrl && (
            <div className="flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Preview"
                className="w-32 h-32 rounded-full object-cover ring-2 ring-amber-400"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isUploading}
          >
            Cancel
          </Button>
          <Button onClick={handleUpload} disabled={!file || isUploading}>
            {isUploading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Upload
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add components/nomination/ReplaceSpeakerPhotoModal.tsx
git commit -m "feat(nomination): ReplaceSpeakerPhotoModal admin component"
```

---

## Task 8: Wire "Replace speaker photo" into AdminEditButton

**Files:**
- Modify: `components/admin/AdminEditButton.tsx`

- [ ] **Step 1: Inspect the component to find the menu structure**

Read `components/admin/AdminEditButton.tsx`. Locate where the existing menu items render (the section with `Embed Media`, `Deep Dive Links`, `Add Votes`, `Seed with AI`). Note the local state for which sub-modal is currently open and how each menu entry triggers it.

- [ ] **Step 2: Add modal import**

```ts
import { ReplaceSpeakerPhotoModal } from "@/components/nomination/ReplaceSpeakerPhotoModal";
```

- [ ] **Step 3: Add an open-state + render the modal**

Add a `useState` near the others:

```tsx
const [isReplacePhotoOpen, setIsReplacePhotoOpen] = useState(false);
```

Render the modal alongside the other modals (only when `context === "nomination"`):

```tsx
{context === "nomination" && xHandle && (
  <ReplaceSpeakerPhotoModal
    open={isReplacePhotoOpen}
    onOpenChange={setIsReplacePhotoOpen}
    xHandle={xHandle}
    onUploaded={() => {
      // Trigger any existing parent revalidation (mutate metadata SWR key).
      // The page consumer will pass an onSuccess prop or use SWR mutate.
      onSuccess?.();
    }}
  />
)}
```

(`onSuccess` is the existing prop already used by other entries — verify the exact prop name in this file.)

- [ ] **Step 4: Add a menu item next to the other nomination entries**

Add inside the menu, only when `context === "nomination"`:

```tsx
<button
  type="button"
  onClick={() => {
    setIsReplacePhotoOpen(true);
    setMenuOpen(false);
  }}
  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-sm rounded-md hover:bg-accent"
>
  <Upload className="w-3.5 h-3.5 text-muted-foreground" />
  Replace speaker photo
</button>
```

(Import `Upload` from `lucide-react` if not already imported.)

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Manual smoke**

`npm run dev`. As admin, open a nomination page → admin pencil → "Replace speaker photo" → upload a JPEG. Confirm toast appears, modal closes, and after a hard refresh the speaker avatar shows the new image.

- [ ] **Step 7: Commit**

```bash
git add components/admin/AdminEditButton.tsx
git commit -m "feat(admin): Replace speaker photo entry in AdminEditButton"
```

---

## Task 9: Saying-section tab helpers + tests

**Files:**
- Create: `components/nomination/savingSectionTabs.ts`
- Create: `components/nomination/__tests__/savingSectionTabs.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
// components/nomination/__tests__/savingSectionTabs.test.ts
import {
  derivePlatformTabs,
  pageSliceCombined,
  type SayingTabId,
} from "../savingSectionTabs";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";

const m = (overrides: Partial<PodcastEmbeddedMedia>): PodcastEmbeddedMedia =>
  ({
    id: overrides.id ?? "x",
    podcast_id: "p",
    x_handle: "h",
    asset_url: overrides.asset_url ?? "https://twitter.com/foo/status/1",
    description: null,
    status: "approved",
    order: overrides.order ?? 0,
    show_on_podcast: false,
    show_on_speaker: false,
    show_on_nomination: true,
    asset_type: "media",
    created_at: new Date().toISOString(),
    ...overrides,
  } as PodcastEmbeddedMedia);

describe("derivePlatformTabs", () => {
  it("returns [] when there is no media", () => {
    expect(derivePlatformTabs([])).toEqual([]);
  });

  it("returns canonical platform order, only those with content", () => {
    const media = [
      m({ id: "1", asset_url: "https://twitter.com/a/status/1" }),
      m({ id: "2", asset_url: "https://www.reddit.com/r/x/comments/1" }),
      m({ id: "3", asset_url: "https://www.youtube.com/watch?v=abc" }),
      m({ id: "4", asset_url: "https://twitter.com/b/status/2" }),
    ];
    // Canonical order is [youtube, twitter, reddit, tiktok, instagram];
    // tabs returned only for platforms present.
    expect(derivePlatformTabs(media)).toEqual(["youtube", "twitter", "reddit"]);
  });

  it("ignores unknown platforms silently", () => {
    const media = [m({ id: "1", asset_url: "https://example.com/article" })];
    expect(derivePlatformTabs(media)).toEqual([]);
  });
});

describe("pageSliceCombined", () => {
  const media = Array.from({ length: 7 }, (_, i) =>
    m({ id: `m${i}`, order: i, asset_type: "media" }),
  );
  const links = Array.from({ length: 5 }, (_, i) =>
    m({ id: `l${i}`, order: i, asset_type: "link" }),
  );
  const PAGE = 6;

  it("page 0 returns first 6 media items", () => {
    const out = pageSliceCombined(media, links, 0, PAGE);
    expect(out.map((x) => x.id)).toEqual(["m0", "m1", "m2", "m3", "m4", "m5"]);
  });

  it("page 1 spans the last media item then continues into links", () => {
    const out = pageSliceCombined(media, links, 1, PAGE);
    expect(out.map((x) => x.id)).toEqual(["m6", "l0", "l1", "l2", "l3", "l4"]);
  });

  it("returns empty for a page past all content", () => {
    const out = pageSliceCombined(media, links, 5, PAGE);
    expect(out).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest components/nomination/__tests__/savingSectionTabs.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement helpers**

```ts
// components/nomination/savingSectionTabs.ts
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { extractMediaType } from "@/utils/utils";

export type PlatformId = "youtube" | "twitter" | "reddit" | "tiktok" | "instagram";
export type SayingTabId = "all" | "others" | PlatformId;

const CANONICAL_PLATFORM_ORDER: PlatformId[] = [
  "youtube",
  "twitter",
  "reddit",
  "tiktok",
  "instagram",
];

export function detectPlatform(url: string): PlatformId | null {
  const t = extractMediaType(url);
  if (t === "twitter" || t === "youtube" || t === "tiktok" || t === "instagram") {
    return t;
  }
  const lower = url.toLowerCase();
  if (lower.includes("reddit.com") || lower.includes("redd.it")) return "reddit";
  return null;
}

/**
 * Returns the platform ids that have ≥1 media item, in canonical order.
 */
export function derivePlatformTabs(media: PodcastEmbeddedMedia[]): PlatformId[] {
  const present = new Set<PlatformId>();
  for (const item of media) {
    const p = detectPlatform(item.asset_url);
    if (p) present.add(p);
  }
  return CANONICAL_PLATFORM_ORDER.filter((p) => present.has(p));
}

/**
 * For the All tab — pages are computed against a virtual list `[...media, ...links]`.
 * Slices a single page worth of items in that combined order.
 */
export function pageSliceCombined<T>(
  media: T[],
  links: T[],
  pageIndex: number,
  pageSize: number,
): T[] {
  const combined = [...media, ...links];
  const start = pageIndex * pageSize;
  return combined.slice(start, start + pageSize);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest components/nomination/__tests__/savingSectionTabs.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add components/nomination/savingSectionTabs.ts components/nomination/__tests__/savingSectionTabs.test.ts
git commit -m "feat(nomination): saying-section tab + pagination helpers"
```

---

## Task 10: Faceted tabs UI in NominationEmbeddedMediaSection

**Files:**
- Modify: `components/nomination/NominationEmbeddedMediaSection.tsx`

- [ ] **Step 1: Read the current component to anchor changes**

Skim `components/nomination/NominationEmbeddedMediaSection.tsx` end-to-end. Note: how `embeddedMedia` is consumed today, where the title "What People Are Saying" renders, the existing card grid markup. Identify the prop contract.

- [ ] **Step 2: Update the props to accept link items + lazy fetch them**

Replace the existing prop interface (or add the `initialLinks` prop) so the component receives the page's `initialNominationLinks`:

```ts
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { useEmbeddedMedia } from "@/hooks/useEmbeddedMedia";
import { derivePlatformTabs, detectPlatform, pageSliceCombined, type PlatformId, type SayingTabId } from "./savingSectionTabs";
import { useState, useMemo } from "react";

interface NominationEmbeddedMediaSectionProps {
  podcastId: string;
  xHandle: string;
  initialMedia?: PodcastEmbeddedMedia[];
  initialLinks?: PodcastEmbeddedMedia[];
  // ...preserve any existing props
}

const PAGE_SIZE = 6;
```

(Adjust prop name to match the existing one — many sections in this codebase pass `propMedia`. If the existing prop is named `media`, keep it and add `initialLinks` alongside.)

- [ ] **Step 3: Replace the body with tab strip + paginated list**

Replace the section's render body with:

```tsx
export function NominationEmbeddedMediaSection({
  podcastId,
  xHandle,
  initialMedia,
  initialLinks,
}: NominationEmbeddedMediaSectionProps) {
  // Media — eager fetch (with SSR fallback)
  const { media: mediaItems = [] } = useEmbeddedMedia({
    podcastId,
    xHandle,
    assetType: "media",
    fallbackData: initialMedia,
  });

  // Per-tab page state
  const [activeTab, setActiveTab] = useState<SayingTabId>("all");
  const [pageByTab, setPageByTab] = useState<Record<SayingTabId, number>>({
    all: 0, others: 0, youtube: 0, twitter: 0, reddit: 0, tiktok: 0, instagram: 0,
  });
  const page = pageByTab[activeTab];

  // Decide whether to fetch links: All tab past media, OR Others tab.
  const sortedMedia = useMemo(
    () => [...mediaItems].sort((a, b) => a.order - b.order),
    [mediaItems],
  );
  const shouldFetchLinks =
    activeTab === "others" ||
    (activeTab === "all" && page * PAGE_SIZE >= sortedMedia.length);

  const { media: linkItems = [] } = useEmbeddedMedia({
    podcastId: shouldFetchLinks ? podcastId : undefined,
    xHandle: shouldFetchLinks ? xHandle : undefined,
    assetType: "link",
    fallbackData: shouldFetchLinks ? initialLinks : undefined,
  });

  const sortedLinks = useMemo(
    () => [...linkItems].sort((a, b) => a.order - b.order),
    [linkItems],
  );

  // Build tab list dynamically
  const platformTabs = useMemo(() => derivePlatformTabs(sortedMedia), [sortedMedia]);
  const showOthers = sortedLinks.length > 0;
  const allTabs: { id: SayingTabId; label: string }[] = [
    { id: "all", label: "All" },
    ...platformTabs.map((p) => ({ id: p as SayingTabId, label: platformLabel(p) })),
    ...(showOthers ? [{ id: "others" as SayingTabId, label: "Others" }] : []),
  ];

  // Items for the active tab
  const items = useMemo(() => {
    if (activeTab === "all") {
      return pageSliceCombined(sortedMedia, sortedLinks, page, PAGE_SIZE);
    }
    if (activeTab === "others") {
      return sortedLinks.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    }
    const filtered = sortedMedia.filter((m) => detectPlatform(m.asset_url) === activeTab);
    return filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  }, [activeTab, page, sortedMedia, sortedLinks]);

  // Total pages for the active tab
  const totalForActive = useMemo(() => {
    if (activeTab === "all") return sortedMedia.length + sortedLinks.length;
    if (activeTab === "others") return sortedLinks.length;
    return sortedMedia.filter((m) => detectPlatform(m.asset_url) === activeTab).length;
  }, [activeTab, sortedMedia, sortedLinks]);
  const pageCount = Math.max(1, Math.ceil(totalForActive / PAGE_SIZE));

  // Don't render if nothing to show at all
  if (sortedMedia.length === 0 && sortedLinks.length === 0) return null;

  const showTabStrip = allTabs.length > 1;

  return (
    <section id="why" className="...your-existing-section-classes">
      <h2 className="...existing-title-classes">What People Are Saying</h2>

      {showTabStrip && (
        <div className="flex flex-wrap gap-2 mb-4" role="tablist">
          {allTabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={
                "px-3 py-1 rounded-full text-sm border transition-colors " +
                (activeTab === t.id
                  ? "bg-foreground text-background"
                  : "bg-background text-foreground hover:bg-accent")
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Card grid — reuse existing card markup; pass `items` instead of media */}
      <div className="grid gap-4">
        {items.map((item) => (
          <EmbeddedMediaCard key={item.id} media={item} />
        ))}
      </div>

      {pageCount > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button
            type="button"
            onClick={() =>
              setPageByTab((s) => ({ ...s, [activeTab]: Math.max(0, page - 1) }))
            }
            disabled={page === 0}
            className="px-2 py-1 text-sm disabled:opacity-30"
          >
            ‹
          </button>
          {Array.from({ length: pageCount }).map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPageByTab((s) => ({ ...s, [activeTab]: i }))}
              className={
                "px-2 py-1 text-sm rounded " +
                (i === page ? "bg-foreground text-background" : "hover:bg-accent")
              }
            >
              {i + 1}
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              setPageByTab((s) => ({
                ...s,
                [activeTab]: Math.min(pageCount - 1, page + 1),
              }))
            }
            disabled={page >= pageCount - 1}
            className="px-2 py-1 text-sm disabled:opacity-30"
          >
            ›
          </button>
        </div>
      )}
    </section>
  );
}

function platformLabel(p: PlatformId): string {
  switch (p) {
    case "youtube": return "YouTube";
    case "twitter": return "X";
    case "reddit": return "Reddit";
    case "tiktok": return "TikTok";
    case "instagram": return "Instagram";
  }
}
```

(Reuse the existing card subcomponent — the snippet above shows `EmbeddedMediaCard` as a placeholder for whichever component the file uses today. Find it inside the file before replacing.)

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 5: Commit**

```bash
git add components/nomination/NominationEmbeddedMediaSection.tsx
git commit -m "feat(nomination): faceted tabs + pagination + lazy link fetch in saying section"
```

---

## Task 11: Pass initialNominationLinks from page to saying section

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

- [ ] **Step 1: Find the saying-section render**

Search for `NominationEmbeddedMediaSection` in `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (around line 2892). Note the existing prop set.

- [ ] **Step 2: Add the new prop**

Find the existing render (excerpt — actual prop names will vary):
```tsx
<NominationEmbeddedMediaSection
  podcastId={podcastId}
  xHandle={xHandle}
  initialMedia={initialNominationMedia}
  ...other-existing-props
/>
```

Replace with:
```tsx
<NominationEmbeddedMediaSection
  podcastId={podcastId}
  xHandle={xHandle}
  initialMedia={initialNominationMedia}
  initialLinks={initialNominationLinks}
  ...other-existing-props
/>
```

(`initialNominationLinks` is already defined in scope — see lines 1204–1211 of the same file.)

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Manual smoke**

`npm run dev`. Visit a nomination page that has both media and deep-dive links.

- Confirm "What People Are Saying" header is unchanged.
- Confirm "All" tab is selected by default and shows media first.
- Confirm only platforms with content appear as tabs (e.g. only "YouTube" if all media is YouTube).
- Confirm "Others" tab appears when there are deep-dive links and shows them when clicked.
- Confirm pagination crosses from media into links on the All tab.
- On a nomination with no deep-dive links, "Others" tab should not appear.

- [ ] **Step 5: Commit**

```bash
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx
git commit -m "feat(nomination): pass initial deep-dive links to saying section"
```

---

## Task 12: parseClaudePaste pure function + tests

**Files:**
- Create: `components/nomination/parseClaudePaste.ts`
- Create: `components/nomination/__tests__/parseClaudePaste.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
// components/nomination/__tests__/parseClaudePaste.test.ts
import { parseClaudePaste } from "../parseClaudePaste";

describe("parseClaudePaste", () => {
  it("parses a clean JSON object", () => {
    const input = JSON.stringify({
      why_this_matters: "Foo. Bar.\n\nBaz. Qux.",
      sources: [
        { title: "NYT", url: "https://nyt.com/a" },
        { title: "BBC", url: "https://bbc.com/b" },
      ],
    });
    const out = parseClaudePaste(input);
    expect(out.error).toBeUndefined();
    expect(out.whyThisMatters).toBe("Foo. Bar.\n\nBaz. Qux.");
    expect(out.sources).toEqual([
      { title: "NYT", url: "https://nyt.com/a" },
      { title: "BBC", url: "https://bbc.com/b" },
    ]);
  });

  it("strips a ```json fence wrapper", () => {
    const json = JSON.stringify({ why_this_matters: "X.", sources: [] });
    const out = parseClaudePaste("```json\n" + json + "\n```");
    expect(out.error).toBeUndefined();
    expect(out.whyThisMatters).toBe("X.");
  });

  it("ignores stray preamble around the JSON", () => {
    const json = JSON.stringify({ why_this_matters: "Y.", sources: [] });
    const out = parseClaudePaste("Sure, here you go:\n" + json + "\nLet me know if you need more!");
    expect(out.error).toBeUndefined();
    expect(out.whyThisMatters).toBe("Y.");
  });

  it("drops invalid sources but keeps valid ones", () => {
    const input = JSON.stringify({
      why_this_matters: "Z.",
      sources: [
        { title: "Good", url: "https://good.com" },
        { title: 123, url: "https://bad-title.com" },
        { title: "Bad URL", url: "ftp://bad-protocol.com" },
        { title: "Missing URL" },
        { title: "Plain text" },
      ],
    });
    const out = parseClaudePaste(input);
    expect(out.sources).toEqual([{ title: "Good", url: "https://good.com" }]);
  });

  it("errors when JSON is malformed", () => {
    const out = parseClaudePaste("{ not json");
    expect(out.error).toMatch(/Invalid JSON/);
  });

  it("errors when no { is found", () => {
    const out = parseClaudePaste("no object here");
    expect(out.error).toMatch(/Couldn't find/);
  });

  it("errors when why_this_matters is missing or empty", () => {
    const out = parseClaudePaste(JSON.stringify({ why_this_matters: "", sources: [] }));
    expect(out.error).toMatch(/missing/);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest components/nomination/__tests__/parseClaudePaste.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the parser**

```ts
// components/nomination/parseClaudePaste.ts
//
// Pure parser for the JSON paste produced by Claude per the prompt in
// PasteFromClaudeModal. Forgiving about wrapping fences and stray preamble;
// strict about the JSON structure once isolated.

export interface ParsedClaudePaste {
  whyThisMatters: string;
  sources: { title: string; url: string }[];
  error?: string;
}

export function parseClaudePaste(input: string): ParsedClaudePaste {
  let s = input.trim();

  // Strip optional code-fence wrapper, e.g. ```json ... ``` or ``` ... ```
  s = s.replace(/^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/, "$1").trim();

  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");
  if (first < 0 || last <= first) {
    return {
      whyThisMatters: "",
      sources: [],
      error: "Couldn't find a JSON object in the paste.",
    };
  }
  s = s.slice(first, last + 1);

  let parsed: unknown;
  try {
    parsed = JSON.parse(s);
  } catch (e) {
    return {
      whyThisMatters: "",
      sources: [],
      error: `Invalid JSON: ${(e as Error).message}`,
    };
  }

  const obj = parsed as { why_this_matters?: unknown; sources?: unknown };
  const wtm =
    typeof obj.why_this_matters === "string" ? obj.why_this_matters.trim() : "";
  if (!wtm) {
    return {
      whyThisMatters: "",
      sources: [],
      error: "JSON missing non-empty `why_this_matters` string.",
    };
  }

  const rawSources = Array.isArray(obj.sources) ? obj.sources : [];
  const sources = rawSources
    .map((src) => src as { title?: unknown; url?: unknown })
    .filter(
      (src) =>
        typeof src.title === "string" &&
        typeof src.url === "string" &&
        /^https?:\/\//.test(src.url),
    )
    .map((src) => ({
      title: (src.title as string).trim(),
      url: (src.url as string).trim(),
    }));

  return { whyThisMatters: wtm, sources };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest components/nomination/__tests__/parseClaudePaste.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add components/nomination/parseClaudePaste.ts components/nomination/__tests__/parseClaudePaste.test.ts
git commit -m "feat(nomination): parseClaudePaste JSON parser w/ defensive fence/preamble stripping"
```

---

## Task 13: PasteFromClaudeModal component

**Files:**
- Create: `components/nomination/PasteFromClaudeModal.tsx`

- [ ] **Step 1: Write the modal**

```tsx
// components/nomination/PasteFromClaudeModal.tsx
"use client";

import { useState, useMemo } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, Copy, Check } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAccessToken } from "@/hooks/useAccessToken";
import { parseClaudePaste } from "./parseClaudePaste";

interface PasteFromClaudeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  xHandle: string;
  nomineeName: string;
  podcastName: string;
  onSaved?: (data: { whyThisMatters: string; sources: { title: string; url: string }[] }) => void;
}

const PROMPT_TEMPLATE = `STRICT OUTPUT CONTRACT — read carefully.

Return ONLY a single JSON object. No preamble, no commentary, no markdown
prose, no code fences. The first character must be "{" and the last "}".

Schema:
{
  "why_this_matters": "<4–5 sentences. No em-dashes. Specific facts. Human voice. Insert \\n\\n after every 2 sentences. End with a call to action urging support.>",
  "sources": [
    { "title": "<short source title>", "url": "<https URL>" }
  ]
}

CLEANUP RULES (apply before returning):
- No em-dashes ("—"). Use commas or periods.
- Fix typos.
- Sound human, not corporate.
- 3–8 sources ordered by relevance.

CONTEXT
Guest:   {{nominee_name}} ({{x_handle}})
Podcast: {{podcast_name}}

TASK
Search the web for recent news about this guest. Explain why this person
appearing on this podcast matters RIGHT NOW. Be specific with facts.`;

function buildPrompt(opts: {
  nomineeName: string; xHandle: string; podcastName: string;
}): string {
  const handle = opts.xHandle.startsWith("@") ? opts.xHandle : `@${opts.xHandle}`;
  return PROMPT_TEMPLATE
    .replace(/\{\{nominee_name\}\}/g, opts.nomineeName)
    .replace(/\{\{x_handle\}\}/g, handle)
    .replace(/\{\{podcast_name\}\}/g, opts.podcastName);
}

type Step = "paste" | "preview";

export function PasteFromClaudeModal({
  open, onOpenChange,
  podcastId, xHandle, nomineeName, podcastName,
  onSaved,
}: PasteFromClaudeModalProps) {
  const { accessToken } = useAccessToken();
  const [step, setStep] = useState<Step>("paste");
  const [pasted, setPasted] = useState("");
  const [parsed, setParsed] = useState<ReturnType<typeof parseClaudePaste> | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const prompt = useMemo(
    () => buildPrompt({ nomineeName, xHandle, podcastName }),
    [nomineeName, xHandle, podcastName],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast({ title: "Copy failed", description: "Select & copy manually.", variant: "destructive" });
    }
  };

  const handleParse = () => {
    const result = parseClaudePaste(pasted);
    setParsed(result);
    if (!result.error) {
      setStep("preview");
    } else {
      toast({ title: "Parse error", description: result.error, variant: "destructive" });
    }
  };

  const handleSave = async () => {
    if (!parsed || parsed.error) return;
    setIsSaving(true);
    try {
      const handle = xHandle.replace(/^@/, "").toLowerCase();
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${handle}/metadata`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            why_this_matters: parsed.whyThisMatters,
            sources: parsed.sources,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Save failed");
      }
      toast({ title: "Saved" });
      onSaved?.({ whyThisMatters: parsed.whyThisMatters, sources: parsed.sources });
      // Reset and close
      setStep("paste");
      setPasted("");
      setParsed(null);
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBack = () => setStep("paste");
  const handleCancel = () => {
    setStep("paste");
    setPasted("");
    setParsed(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Paste from Claude — Why This Matters</DialogTitle>
        </DialogHeader>

        {step === "paste" && (
          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">1. Copy this prompt and run it in Claude</Label>
                <Button size="sm" variant="outline" onClick={handleCopy}>
                  {copied ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <Textarea
                value={prompt}
                readOnly
                rows={10}
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-medium">2. Paste Claude's JSON response</Label>
              <Textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={10}
                placeholder='{"why_this_matters": "...", "sources": [...]}'
                className="font-mono text-xs"
              />
            </div>
          </div>
        )}

        {step === "preview" && parsed && !parsed.error && (
          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            <div>
              <Label className="text-sm font-medium">Why this matters</Label>
              <div className="mt-2 p-3 border rounded text-sm whitespace-pre-wrap">
                {parsed.whyThisMatters}
              </div>
            </div>
            <div>
              <Label className="text-sm font-medium">Sources ({parsed.sources.length})</Label>
              <ul className="mt-2 space-y-1 list-disc pl-6 text-sm">
                {parsed.sources.map((src, i) => (
                  <li key={i}>
                    <a href={src.url} target="_blank" rel="noopener noreferrer" className="underline">
                      {src.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-4 border-t">
          {step === "paste" && (
            <>
              <Button variant="outline" onClick={handleCancel}>Cancel</Button>
              <Button onClick={handleParse} disabled={!pasted.trim()}>Parse → Preview</Button>
            </>
          )}
          {step === "preview" && (
            <>
              <Button variant="outline" onClick={handleBack} disabled={isSaving}>Back</Button>
              <Button onClick={handleSave} disabled={isSaving}>
                {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Save
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add components/nomination/PasteFromClaudeModal.tsx
git commit -m "feat(nomination): PasteFromClaudeModal — copy prompt, paste JSON, parse, save"
```

---

## Task 14: Wire Paste-from-Claude entry points (admin pencil + empty state)

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

The Why-This-Matters section already has admin controls — locate the existing `AdminSectionControls` instance (Edit Manually / Seed with AI) and the empty-state buttons (Seed with AI / Add context). Add a third entry to each.

- [ ] **Step 1: Import the modal and wire local state**

Add imports near other nomination component imports:
```ts
import { PasteFromClaudeModal } from "@/components/nomination/PasteFromClaudeModal";
```

Add state inside the page component near the other modal-open states:
```ts
const [isPasteFromClaudeOpen, setIsPasteFromClaudeOpen] = useState(false);
```

- [ ] **Step 2: Render the modal**

Add near the other modals at the bottom of the JSX (before the closing fragment):

```tsx
<PasteFromClaudeModal
  open={isPasteFromClaudeOpen}
  onOpenChange={setIsPasteFromClaudeOpen}
  podcastId={podcastId}
  xHandle={xHandle}
  nomineeName={nominee.name}
  podcastName={podcastName}
  onSaved={({ whyThisMatters, sources }) => {
    setLocalWhyThisMatters(whyThisMatters);
    setLocalSources(sources);
  }}
/>
```

(Use whatever the existing identifiers are: `nominee.name` may be `nomineeName`, `podcastName` may be `podcast.name`, etc. Match the existing scope.)

- [ ] **Step 3: Add the menu entry to AdminSectionControls**

Find the existing `AdminSectionControls` for the Why-This-Matters section. It currently passes `onEditManually` and `onSeedWithAI`. Today this component takes only those two — extend it (next step) so it accepts a third optional handler.

In `components/admin/AdminSectionControls.tsx`, add an optional `onPasteFromClaude` prop and an extra button:

Find the props interface:
```ts
export interface AdminSectionControlsProps {
  isAdmin: boolean;
  onSeedWithAI?: () => void;
  onEditManually?: () => void;
  editLabel?: string;
  className?: string;
}
```

Replace with:
```ts
export interface AdminSectionControlsProps {
  isAdmin: boolean;
  onSeedWithAI?: () => void;
  onEditManually?: () => void;
  onPasteFromClaude?: () => void;
  editLabel?: string;
  className?: string;
}
```

Inside the popover content, after the existing `onSeedWithAI` button, add:

```tsx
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
```

(Import `Clipboard` from `lucide-react` at the top of the file.)

Also update the early-return guard:
```ts
if (!onSeedWithAI && !onEditManually) return null;
```
to:
```ts
if (!onSeedWithAI && !onEditManually && !onPasteFromClaude) return null;
```

- [ ] **Step 4: Pass the handler from the page**

Back in `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`, locate where `<AdminSectionControls ... />` is rendered for the Why-This-Matters context section. Add the new handler:

```tsx
<AdminSectionControls
  isAdmin={isAdmin}
  onEditManually={() => setIsContextEditOpen(true)}
  onSeedWithAI={handleSeedWhyThisMatters}
  onPasteFromClaude={() => setIsPasteFromClaudeOpen(true)}
/>
```

- [ ] **Step 5: Add the empty-state button**

Find the existing empty-state of the Why-This-Matters section (where "Seed with AI" and "Add context" buttons currently render when there's no `why_this_matters` content). It renders something like:

```tsx
{isAdmin && !whyThisMatters && (
  <div className="flex gap-2">
    <Button onClick={handleSeedWhyThisMatters}>Seed with AI</Button>
    <Button variant="outline" onClick={() => setIsContextEditOpen(true)}>Add context</Button>
  </div>
)}
```

Add a third button:
```tsx
{isAdmin && !whyThisMatters && (
  <div className="flex gap-2">
    <Button onClick={handleSeedWhyThisMatters}>Seed with AI</Button>
    <Button variant="outline" onClick={() => setIsContextEditOpen(true)}>Add context</Button>
    <Button variant="outline" onClick={() => setIsPasteFromClaudeOpen(true)}>Paste from Claude</Button>
  </div>
)}
```

(Verify the exact JSX in the file before editing — the button labels and structure match what's already there; just add the third button.)

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 7: Manual smoke**

`npm run dev`. As admin:

- Open a nomination with no Why-This-Matters yet → see three buttons in the empty state. Click "Paste from Claude" → modal opens at step 1.
- Click "Copy" → confirm the prompt was copied (paste anywhere).
- Open Claude in another tab, paste, run, copy the JSON output back.
- Paste it into the modal's textarea. Click "Parse → Preview". Confirm the preview shows the paragraph + bulleted source list.
- Click "Save" → modal closes, page re-renders showing the new content.
- Open a nomination with existing Why-This-Matters content → admin pencil on the section now shows three options including "Paste from Claude" → opening it works the same way and overwrites on Save.

- [ ] **Step 8: Commit**

```bash
git add pages/podcasts/[slug]/guests/[xHandle]/index.tsx components/admin/AdminSectionControls.tsx
git commit -m "feat(nomination): wire Paste from Claude entry points (admin pencil + empty state)"
```

---

## Task 15: Branch verification before PR

**Files:** none (verification only)

- [ ] **Step 1: Run the test suite**

Run: `npm test -- --testPathPattern='components/nomination|pages/api/v2/admin/speakers'`
Expected: all tests pass.

- [ ] **Step 2: Type-check the whole repo**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 3: Lint**

Run: `npx eslint components/nomination pages/api/v2/admin/speakers components/admin/AdminEditButton.tsx components/admin/AdminSectionControls.tsx`
Expected: clean.

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: clean Next.js production build.

- [ ] **Step 5: End-to-end manual smoke**

`npm run dev`. As admin, run through each feature once on a real nomination page:

1. **Toggles:** Customize layout → toggle Topics carousel off → save → carousel hides. Toggle Stats off → stats card hides. Re-enable both.
2. **Deep dive default flip:** On a fresh nomination row (one with no `page_config` set), confirm the standalone deep-dive section does NOT render. Toggle deep_dive on → it appears.
3. **Faceted tabs:** On a nomination with both media and links, confirm All/{Platform}/Others tabs appear correctly, lazy fetch fires only when hitting Others (check Network tab for the second `/api/v2/embedded-media?...&asset_type=link` request), pagination crosses media→links on All.
4. **Speaker photo:** Replace photo → toast confirms invalidated count. Hard refresh → new image renders. Open share modal → confirm share image regenerates with the new photo.
5. **Embedded media ordering:** Open the media manager, reorder via chevrons (badges update), click Auto-order, save. Confirm rows in DB are 0..N-1.
6. **Paste from Claude:** Empty-state button + admin pencil entry both open the modal. Paste valid JSON → save. Paste invalid JSON → see toast error.

- [ ] **Step 6: Verify nothing untouched broke**

Visit a non-admin nomination page in an incognito window — confirm the page renders identically to before. No console errors.

- [ ] **Step 7: Commit any verification fixes (if needed)**

If smoke testing reveals issues, fix and recommit them as separate fixup commits before opening the PR.
