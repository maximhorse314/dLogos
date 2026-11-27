# Admin Share Cards — Implementation Plan (PR 1: Infrastructure)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** [docs/superpowers/specs/2026-05-21-admin-share-cards-design.md](../specs/2026-05-21-admin-share-cards-design.md)

**Linear:** [BLD-2023](https://linear.app/dlogos/issue/BLD-2023/create-new-share-templates)

**Goal:** Ship the infrastructure for admins to upload HTML share-card templates, preview them with real nomination data swapped in, and download 1200×630 PNGs — plus the public read API that allows future OG/Rally exposure without rework. Three seed templates and any nomination/podcast panel embed are out of scope for this plan (follow-up PRs).

**Architecture:** A new admin-only subsystem under `lib/admin-share-cards/` (sanitize → normalize → parse → substitute) backed by a `share_card_templates` Postgres table; admin REST endpoints under `/api/v2/admin/share-cards/*` using the canonical `withApiSecurity + isDLogosEmail + createBackendServiceRoleClient` pattern from `pages/api/v2/admin/seeding-overview.ts`; public read-only endpoints under `/api/v2/share-cards/*` filtering on `is_public AND archived_at IS NULL`; client-side render via same-origin iframe `srcdoc` + `html-to-image` capture; one consolidated render primitive (`<ShareCardLivePreview>`) used by the gallery thumbnails, template detail page, render/download page, and (future) `<ShareCardPanel>` drop-in.

**Tech Stack:** Next.js Pages Router, TypeScript, Supabase (Postgres + RLS + Storage), Tailwind, Radix UI, SWR, Zod, Jest 30 + Testing Library (jsdom env), Playwright for smoke tests. New deps: `isomorphic-dompurify`, `linkedom`, `html-to-image`, `postcss-safe-parser`.

**Existing patterns this plan follows:**
- Admin gate: `pages/api/v2/admin/seeding-overview.ts:26-56`
- Multipart upload: `pages/api/v2/share-image/upload.ts:32-50`
- Storage path helpers: `lib/share-templates/storage.ts:34-56`
- Admin page wrapper: `components/auth/AdminProtectedPage.tsx`
- SWR data-fetching: existing hooks under `hooks/` (SWR with `keepPreviousData: true` per `CLAUDE.md`)

---

## File structure

```
lib/admin-share-cards/
  types.ts                     Binding, ShareCardTemplate, NominationContext, BindingType/Source
  constants.ts                 Reserved tokens, ALLOWED_URI_REGEXP, BUCKET_NAME, THUMB_PATH_PREFIX
  rowMapper.ts                 DB snake_case ↔ API camelCase
  sanitize.ts                  DOMPurify config + stripDangerousCss (CSS hardening)
  normalizeRemoteUrls.ts       Route remote img / CSS url() through getProxiedImageUrl
  parseBindings.ts             DOM walk → Binding[] (with designer-hint pickup)
  substitute.ts                Template html + bindings + props → substituted html (linkedom, works in Node + browser)
  normalizeProp.ts             Per-type prop validation + locale-format (number → "12,847")
  buildZodSchema.ts            Binding[] → zod object schema
  fetchNominationContext.ts    podcastSlug + xHandle → NominationContext
  capture.ts                   html-to-image wrapper (toPng/toJpeg, 1×/2× pixelRatio, dataUrlToBlob)
  __tests__/
    sanitize.test.ts
    stripDangerousCss.test.ts
    normalizeRemoteUrls.test.ts
    parseBindings.test.ts
    substitute.test.ts
    normalizeProp.test.ts
    buildZodSchema.test.ts
    rowMapper.test.ts

supabase/migrations/
  20260521120000_share_card_templates.sql      Table + indexes + RLS + GRANTs

pages/api/v2/admin/share-cards/templates/
  parse.ts                     POST — sanitize + normalize + parse only; no DB write
  index.ts                     POST (create), GET (list with ?archived=1)
  [id]/index.ts                GET, PATCH, DELETE (DELETE requires archived)
  [id]/thumbnail.ts            POST — multipart PNG, upload to Storage, PATCH thumbnail_path
  [id]/archive.ts              POST — set archived_at
  [id]/restore.ts              POST — clear archived_at
  _shared/adminGate.ts         Extracted helper: returns { adminEmail } or sends 401/403

pages/api/v2/share-cards/templates/
  index.ts                     GET — public list, filters is_public + non-archived
  [id]/index.ts                GET — public fetch
  [id]/render.ts               POST — validates props, returns substituted HTML

components/admin/shareCards/
  ShareCardLivePreview.tsx     iframe-srcdoc renderer; exposes capture() via imperative ref
  TemplateFieldsEditor.tsx     Schema-driven form (one field per binding)
  BindingEditor.tsx            Inline-editable bindings table
  NominationPicker.tsx         Typeahead combobox (gated by needsGuest/needsPodcast)
  UploadTemplateModal.tsx      Two-step modal (parse → review → create)
  ShareCardGalleryPage.tsx     /admin/share-cards content
  ShareCardTemplatePage.tsx    /admin/share-cards/[id] content
  ShareCardRenderPage.tsx      /admin/share-cards/[id]/render content
  ShareCardPanel.tsx           Drop-in skeleton for future nomination/podcast embed
  useShareCardTemplates.ts     SWR hooks (list, single, mutations)

pages/admin/share-cards/
  index.tsx                    Wraps gallery in <AdminProtectedPage>
  [id]/index.tsx               Wraps detail
  [id]/render.tsx              Wraps render flow

docs/
  share-card-template-authoring.md   Designer-facing token convention guide

scripts/share-cards/
  unpack-bundle.mjs            Hyperframes-bundled gallery → individual standalone HTMLs
```

---

## Phase A — Server libraries (TDD)

### Task 1: Install dependencies + create base directories

**Files:**
- Modify: `package.json`
- Create: `lib/admin-share-cards/` (empty directory)
- Create: `lib/admin-share-cards/__tests__/` (empty directory)

- [ ] **Step 1: Install new runtime deps**

Run:
```bash
npm install isomorphic-dompurify@^2 linkedom@^0.18 html-to-image@^1.11 postcss-safe-parser@^7
```

Expected: `package.json` shows the four new entries in `dependencies`; no peer-dep warnings other than the usual existing-repo noise.

- [ ] **Step 2: Confirm versions in package.json**

Run: `grep -E "(isomorphic-dompurify|linkedom|html-to-image|postcss-safe-parser)" package.json`

Expected:
```
    "html-to-image": "^1.11.13",
    "isomorphic-dompurify": "^2.16.0",
    "linkedom": "^0.18.5",
    "postcss-safe-parser": "^7.0.0",
```
(Patch versions may differ.)

- [ ] **Step 3: Create base directories**

Run:
```bash
mkdir -p lib/admin-share-cards/__tests__ \
         components/admin/shareCards \
         pages/api/v2/admin/share-cards/templates/_shared \
         pages/api/v2/share-cards/templates \
         pages/admin/share-cards \
         scripts/share-cards
```

Expected: all directories exist (verify with `ls lib/admin-share-cards`).

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore(share-cards): install isomorphic-dompurify, linkedom, html-to-image, postcss-safe-parser"
```

---

### Task 2: Constants + URL allowlist

**Files:**
- Create: `lib/admin-share-cards/constants.ts`

- [ ] **Step 1: Write the file**

Create `lib/admin-share-cards/constants.ts`:

```ts
/**
 * Share card template constants.
 *
 * Centralized so the same regex / lists are referenced by sanitize.ts,
 * normalizeRemoteUrls.ts, parseBindings.ts, normalizeProp.ts, and tests.
 */

/** URLs allowed anywhere inside a sanitized template (img src, anchors, etc.). */
export const ALLOWED_URI_REGEXP =
  /^(?:https?:|data:image\/[a-z]+;base64,|#|\/(?!\/))/i;

/** Token names that auto-fill from a picked nomination. */
export const RESERVED_NOMINATION_TOKENS = [
  "guestName",
  "guestImageUrl",
  "podcastName",
  "podcastImageUrl",
  "voteCount",
  "podcastSlug",
  "xHandle",
  "fanAvatar0",
  "fanAvatar1",
  "fanAvatar2",
  "fanAvatar3",
  "fanAvatar4",
] as const;

export type ReservedNominationToken = (typeof RESERVED_NOMINATION_TOKENS)[number];

/** Number-y token names trigger BindingType="number" inference. */
export const NUMBER_NAME_HINT = /count|total|goal|backers|pledged|day\b/i;

/** Supabase Storage bucket reused for admin share-card thumbnails. */
export const BUCKET_NAME = "seo-images";

/** Path prefix inside BUCKET_NAME for thumbnails. */
export const THUMB_PATH_PREFIX = "admin-share-cards/thumbs";

/** Max upload size for template HTML files. */
export const MAX_HTML_BYTES = 1 * 1024 * 1024; // 1 MB

/** Max upload size for thumbnail PNGs. */
export const MAX_THUMB_BYTES = 2 * 1024 * 1024; // 2 MB
```

- [ ] **Step 2: Confirm TypeScript parses it**

Run: `npx tsc --noEmit lib/admin-share-cards/constants.ts`

Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add lib/admin-share-cards/constants.ts
git commit -m "feat(share-cards): constants — reserved tokens, URL allowlist, storage paths"
```

---

### Task 3: Type definitions

**Files:**
- Create: `lib/admin-share-cards/types.ts`

- [ ] **Step 1: Write the file**

Create `lib/admin-share-cards/types.ts`:

```ts
/**
 * Type definitions for the admin share-card subsystem.
 *
 * DB columns are snake_case; API + UI shape is camelCase. The mapper in
 * rowMapper.ts converts between the two — types here describe the camelCase
 * shape used everywhere outside the DB.
 */

export type BindingType = "text" | "number" | "image" | "html" | "color";
export type BindingSource = "manual" | "nomination" | "podcast" | "computed";

export interface Binding {
  /** Token name as it appears in the template HTML (e.g. "guestName"). */
  token: string;
  /** Human label shown in the binding editor. */
  label: string;
  type: BindingType;
  /** Value used in thumbnail render + initial form value. */
  default?: string;
  /** "nomination" auto-fills from a picked nomination; "manual" requires admin entry. */
  source: BindingSource;
  required?: boolean;
  /** Only meaningful for type="text" / "html". */
  maxLength?: number;
}

export interface ShareCardTemplate {
  id: string;
  name: string;
  description: string | null;
  html: string;
  bindings: Binding[];
  thumbnailUrl: string | null;
  needsPodcast: boolean;
  needsGuest: boolean;
  isPublic: boolean;
  createdBy: string | null;
  createdAt: string;  // ISO 8601
  updatedAt: string;  // ISO 8601
  archivedAt: string | null;
}

/**
 * Subset of ShareCardTemplate visible to public readers.
 * Excludes audit fields (createdBy, archivedAt — always null when public).
 */
export type PublicShareCardTemplate = Omit<
  ShareCardTemplate,
  "createdBy" | "archivedAt"
>;

/**
 * Data loaded once when an admin picks a nomination in the render flow.
 * Bindings with source="nomination" auto-fill from this shape.
 */
export interface NominationContext {
  podcastSlug: string;
  xHandle: string;             // lowercase no-@
  guestName: string;
  podcastName: string;
  guestImageUrl?: string;
  podcastImageUrl?: string;
  voteCount: number;
  /** Top 5 voter avatars (URL strings); shorter if the nomination has fewer voters. */
  fanAvatarUrls: string[];
}

/** Output of the /parse endpoint — sanitized HTML plus inferred bindings. */
export interface ParseResult {
  sanitizedHtml: string;
  bindings: Binding[];
  /** Non-fatal notes shown to the admin in the review modal. */
  warnings: string[];
}
```

- [ ] **Step 2: Confirm TypeScript parses it**

Run: `npx tsc --noEmit lib/admin-share-cards/types.ts lib/admin-share-cards/constants.ts`

Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add lib/admin-share-cards/types.ts
git commit -m "feat(share-cards): core type definitions (Binding, ShareCardTemplate, NominationContext)"
```

---

### Task 4: Row mapper (DB ↔ API)

**Files:**
- Create: `lib/admin-share-cards/rowMapper.ts`
- Create: `lib/admin-share-cards/__tests__/rowMapper.test.ts`

- [ ] **Step 1: Write the failing test**

Create `lib/admin-share-cards/__tests__/rowMapper.test.ts`:

```ts
import { rowToTemplate, templateToRow } from "../rowMapper";
import { BUCKET_NAME, THUMB_PATH_PREFIX } from "../constants";

const sampleRow = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Classic dark",
  description: null,
  html: "<html><body>hi</body></html>",
  bindings: [{ token: "guestName", label: "Guest", type: "text", source: "nomination" }],
  thumbnail_path: "admin-share-cards/thumbs/11111111.png",
  needs_podcast: true,
  needs_guest: true,
  is_public: false,
  created_by: "u-1",
  created_at: "2026-05-21T00:00:00Z",
  updated_at: "2026-05-21T01:00:00Z",
  archived_at: null,
};

describe("rowToTemplate", () => {
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  });

  it("camelCases boolean and timestamp fields", () => {
    const t = rowToTemplate(sampleRow);
    expect(t.needsPodcast).toBe(true);
    expect(t.needsGuest).toBe(true);
    expect(t.isPublic).toBe(false);
    expect(t.createdAt).toBe("2026-05-21T00:00:00Z");
    expect(t.archivedAt).toBeNull();
  });

  it("resolves thumbnail_path to a public storage URL", () => {
    const t = rowToTemplate(sampleRow);
    expect(t.thumbnailUrl).toBe(
      `https://example.supabase.co/storage/v1/object/public/${BUCKET_NAME}/${THUMB_PATH_PREFIX}/11111111.png`
    );
  });

  it("returns null thumbnailUrl when thumbnail_path is null", () => {
    const t = rowToTemplate({ ...sampleRow, thumbnail_path: null });
    expect(t.thumbnailUrl).toBeNull();
  });
});

describe("templateToRow", () => {
  it("snake_cases for inserts and drops API-only fields like thumbnailUrl", () => {
    const row = templateToRow({
      name: "X",
      description: null,
      html: "<p/>",
      bindings: [],
      needsPodcast: false,
      needsGuest: true,
      isPublic: true,
    });
    expect(row).toEqual({
      name: "X",
      description: null,
      html: "<p/>",
      bindings: [],
      needs_podcast: false,
      needs_guest: true,
      is_public: true,
    });
    expect(row).not.toHaveProperty("thumbnailUrl");
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npx jest lib/admin-share-cards/__tests__/rowMapper.test.ts`

Expected: FAIL — `Cannot find module '../rowMapper'`.

- [ ] **Step 3: Write the minimal implementation**

Create `lib/admin-share-cards/rowMapper.ts`:

```ts
import type { Binding, ShareCardTemplate } from "./types";
import { BUCKET_NAME, THUMB_PATH_PREFIX } from "./constants";

interface DbRow {
  id: string;
  name: string;
  description: string | null;
  html: string;
  bindings: Binding[];
  thumbnail_path: string | null;
  needs_podcast: boolean;
  needs_guest: boolean;
  is_public: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

function resolveThumbnailUrl(path: string | null): string | null {
  if (!path) return null;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return null;
  return `${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/${path}`;
}

export function rowToTemplate(row: DbRow): ShareCardTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    html: row.html,
    bindings: row.bindings,
    thumbnailUrl: resolveThumbnailUrl(row.thumbnail_path),
    needsPodcast: row.needs_podcast,
    needsGuest: row.needs_guest,
    isPublic: row.is_public,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
}

export type TemplateCreateInput = {
  name: string;
  description: string | null;
  html: string;
  bindings: Binding[];
  needsPodcast: boolean;
  needsGuest: boolean;
  isPublic: boolean;
};

export function templateToRow(input: TemplateCreateInput): Record<string, unknown> {
  return {
    name: input.name,
    description: input.description,
    html: input.html,
    bindings: input.bindings,
    needs_podcast: input.needsPodcast,
    needs_guest: input.needsGuest,
    is_public: input.isPublic,
  };
}
```

- [ ] **Step 4: Run the test and verify it passes**

Run: `npx jest lib/admin-share-cards/__tests__/rowMapper.test.ts`

Expected: all 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/admin-share-cards/rowMapper.ts lib/admin-share-cards/__tests__/rowMapper.test.ts
git commit -m "feat(share-cards): DB row ↔ ShareCardTemplate mapper"
```

---

### Task 5: Database migration

**Files:**
- Create: `supabase/migrations/20260521120000_share_card_templates.sql`

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/20260521120000_share_card_templates.sql`:

```sql
-- Admin share card templates.
-- See docs/superpowers/specs/2026-05-21-admin-share-cards-design.md
--
-- Storage:
--   * Bindings are an open-set jsonb array of { token, label, type, default, source, required, maxLength }.
--   * Soft-delete via archived_at (null = active). Hard DELETE requires archived first.
--   * is_public defaults false; flipping promotes a template to the public read API.
--
-- RLS:
--   * Anon / authenticated roles may SELECT only public + non-archived rows.
--   * Writes go through service-role admin endpoints (RLS bypassed).
--   * Admin reads (including archived) also use the service-role client.

create table public.share_card_templates (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  description     text,
  html            text not null,
  bindings        jsonb not null default '[]'::jsonb,
  thumbnail_path  text,
  needs_podcast   boolean not null default true,
  needs_guest     boolean not null default true,
  is_public       boolean not null default false,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz
);

create index share_card_templates_active_idx
  on public.share_card_templates(updated_at desc)
  where archived_at is null;

create index share_card_templates_public_idx
  on public.share_card_templates(id)
  where is_public = true and archived_at is null;

-- updated_at maintenance
create or replace function public.share_card_templates_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger share_card_templates_set_updated_at
  before update on public.share_card_templates
  for each row execute function public.share_card_templates_set_updated_at();

-- RLS
alter table public.share_card_templates enable row level security;

create policy "share_card_templates_public_select"
  on public.share_card_templates
  for select
  to anon, authenticated
  using (is_public = true and archived_at is null);

-- No INSERT/UPDATE/DELETE policies — service-role bypasses RLS for writes.

-- Table-level GRANTs (required in addition to RLS — without these, the
-- role can't even attempt the select). Mirrors the pattern in
-- supabase/migrations/20260407000002_split_podcast_pledges.sql:219.
grant select on table public.share_card_templates to anon, authenticated;
grant select, insert, update, delete on table public.share_card_templates to service_role;
```

- [ ] **Step 2: Verify the SQL is syntactically valid**

Run:
```bash
psql -d postgres -f supabase/migrations/20260521120000_share_card_templates.sql --variable=ON_ERROR_STOP=1 --dry-run 2>/dev/null || \
  npx supabase db lint --file supabase/migrations/20260521120000_share_card_templates.sql 2>/dev/null || \
  echo "Verify by inspection — local Postgres + supabase CLI not available."
```

Expected: either the migration parses cleanly, or the fallback echo. Manual inspection: the file should be valid PostgreSQL with no syntax errors readable to you.

- [ ] **Step 3: Confirm migration is picked up by the next `supabase db push` run**

Run: `ls -1 supabase/migrations/ | tail -3`

Expected: the new file appears as the most recent timestamp (`20260521120000_share_card_templates.sql`).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260521120000_share_card_templates.sql
git commit -m "feat(share-cards): migration — share_card_templates table + RLS + indexes"
```

Note: per project convention, migrations apply via CI/CD on push to main. Do not run `supabase db push` manually against production.

---

### Task 6: Sanitization (DOMPurify config)

**Files:**
- Create: `lib/admin-share-cards/sanitize.ts`
- Create: `lib/admin-share-cards/__tests__/sanitize.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `lib/admin-share-cards/__tests__/sanitize.test.ts`:

```ts
import { sanitizeShareCardHtml } from "../sanitize";

describe("sanitizeShareCardHtml", () => {
  it("strips <script> tags", () => {
    const out = sanitizeShareCardHtml("<html><body><script>alert(1)</script>hi</body></html>");
    expect(out).not.toMatch(/<script/i);
    expect(out).toContain("hi");
  });

  it("strips on* event-handler attributes", () => {
    const out = sanitizeShareCardHtml(`<html><body><div onclick="alert(1)" onmouseover="evil()">x</div></body></html>`);
    expect(out).not.toMatch(/on(click|mouseover)/i);
    expect(out).toContain(">x<");
  });

  it("rejects javascript: URLs in href", () => {
    const out = sanitizeShareCardHtml(`<html><body><a href="javascript:alert(1)">x</a></body></html>`);
    expect(out).not.toMatch(/javascript:/i);
  });

  it("rejects javascript: URLs in img src", () => {
    const out = sanitizeShareCardHtml(`<html><body><img src="javascript:alert(1)"></body></html>`);
    expect(out).not.toMatch(/javascript:/i);
  });

  it("preserves inline <style>", () => {
    const out = sanitizeShareCardHtml(
      `<html><head><style>.x { color: red }</style></head><body><div class="x">x</div></body></html>`
    );
    expect(out).toMatch(/<style[^>]*>[^<]*color:\s*red/i);
  });

  it("preserves data:image/png;base64 URLs", () => {
    const out = sanitizeShareCardHtml(
      `<html><body><img src="data:image/png;base64,AAAA"></body></html>`
    );
    expect(out).toMatch(/data:image\/png;base64,AAAA/);
  });

  it("preserves https:// URLs", () => {
    const out = sanitizeShareCardHtml(
      `<html><body><img src="https://example.com/x.png"></body></html>`
    );
    expect(out).toContain("https://example.com/x.png");
  });

  it("strips <iframe>, <object>, <embed>, <form>", () => {
    const out = sanitizeShareCardHtml(
      `<html><body><iframe></iframe><object></object><embed><form></form></body></html>`
    );
    expect(out).not.toMatch(/<(iframe|object|embed|form)/i);
  });

  it("preserves data-* attributes used by the binding system", () => {
    const out = sanitizeShareCardHtml(
      `<html><body><img data-bind="guestImageUrl" data-bind-type="image" data-bind-default="x" src="https://e/x.png"></body></html>`
    );
    expect(out).toMatch(/data-bind=/);
    expect(out).toMatch(/data-bind-type=/);
    expect(out).toMatch(/data-bind-default=/);
  });

  it("preserves inline SVG", () => {
    const out = sanitizeShareCardHtml(
      `<html><body><svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="red"/></svg></body></html>`
    );
    expect(out).toMatch(/<svg/);
    expect(out).toMatch(/<circle/);
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest lib/admin-share-cards/__tests__/sanitize.test.ts`

Expected: FAIL — `Cannot find module '../sanitize'`.

- [ ] **Step 3: Implement sanitize.ts**

Create `lib/admin-share-cards/sanitize.ts`:

```ts
import createDOMPurify from "isomorphic-dompurify";
import { stripDangerousCss } from "./stripDangerousCss";
import { ALLOWED_URI_REGEXP } from "./constants";

const DOMPurify = createDOMPurify();

DOMPurify.setConfig({
  WHOLE_DOCUMENT: true,
  ALLOW_DATA_ATTR: true,
  ADD_TAGS: ["style"],
  FORBID_TAGS: [
    "script", "iframe", "object", "embed", "form",
    "input", "textarea", "select", "link", "meta",
  ],
  FORBID_ATTR: ["formaction", "srcdoc"],
  ALLOWED_URI_REGEXP,
});

// Belt-and-suspenders: drop any attribute starting with "on".
DOMPurify.addHook("uponSanitizeAttribute", (_node, data) => {
  if (data.attrName.startsWith("on")) data.keepAttr = false;
});

export function sanitizeShareCardHtml(rawHtml: string): string {
  const purified = DOMPurify.sanitize(rawHtml, {
    WHOLE_DOCUMENT: true,
    RETURN_TRUSTED_TYPE: false,
  }) as unknown as string;
  return stripDangerousCss(purified);
}
```

- [ ] **Step 4: Implement a stub stripDangerousCss so sanitize.test.ts can run**

Create `lib/admin-share-cards/stripDangerousCss.ts`:

```ts
/**
 * Stub — real implementation lands in the next task.
 * Sanitize tests don't exercise CSS hardening; pass-through here so import resolves.
 */
export function stripDangerousCss(html: string): string {
  return html;
}
```

- [ ] **Step 5: Run the tests and verify they pass**

Run: `npx jest lib/admin-share-cards/__tests__/sanitize.test.ts`

Expected: all 10 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/admin-share-cards/sanitize.ts lib/admin-share-cards/stripDangerousCss.ts lib/admin-share-cards/__tests__/sanitize.test.ts
git commit -m "feat(share-cards): DOMPurify-based HTML sanitizer with on*-attr hook"
```

---

### Task 7: Dangerous CSS stripping

**Files:**
- Modify: `lib/admin-share-cards/stripDangerousCss.ts`
- Create: `lib/admin-share-cards/__tests__/stripDangerousCss.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `lib/admin-share-cards/__tests__/stripDangerousCss.test.ts`:

```ts
import { stripDangerousCss } from "../stripDangerousCss";

describe("stripDangerousCss", () => {
  it("strips position:fixed from <style> blocks", () => {
    const out = stripDangerousCss("<style>.x { position: fixed; top: 0 }</style>");
    expect(out).not.toMatch(/position:\s*fixed/i);
    // unrelated rules survive
    expect(out).toMatch(/top:\s*0/i);
  });

  it("strips position:fixed from inline style attributes", () => {
    const out = stripDangerousCss(`<div style="position: fixed; color: red">x</div>`);
    expect(out).not.toMatch(/position:\s*fixed/i);
    expect(out).toMatch(/color:\s*red/i);
  });

  it("strips CSS expression() calls", () => {
    const out = stripDangerousCss("<style>.x { width: expression(alert(1)); color: red }</style>");
    expect(out).not.toMatch(/expression\(/i);
    expect(out).toMatch(/color:\s*red/i);
  });

  it("strips -moz-binding declarations", () => {
    const out = stripDangerousCss("<style>.x { -moz-binding: url(evil.xml); color: red }</style>");
    expect(out).not.toMatch(/-moz-binding/i);
  });

  it("strips behavior: declarations", () => {
    const out = stripDangerousCss("<style>.x { behavior: url(htc.htc); color: red }</style>");
    expect(out).not.toMatch(/behavior:/i);
  });

  it("strips @import to non-http(s) protocols", () => {
    const out = stripDangerousCss(`<style>@import url("javascript:alert(1)"); .x { color: red }</style>`);
    expect(out).not.toMatch(/@import/i);
    expect(out).toMatch(/color:\s*red/);
  });

  it("preserves @import to https://", () => {
    const out = stripDangerousCss(`<style>@import url("https://fonts.example.com/x.css"); .x { color: red }</style>`);
    expect(out).toMatch(/@import/);
    expect(out).toMatch(/https:\/\/fonts.example.com/);
  });

  it("leaves harmless CSS untouched", () => {
    const css = ".x { display: flex; background: linear-gradient(135deg, #fff, #000); transform: rotate(45deg) }";
    const out = stripDangerousCss(`<style>${css}</style>`);
    expect(out).toContain("linear-gradient");
    expect(out).toContain("transform");
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest lib/admin-share-cards/__tests__/stripDangerousCss.test.ts`

Expected: FAIL — the stub returns input unchanged, so "strips position:fixed" assertions fail.

- [ ] **Step 3: Replace the stub with a real implementation**

Replace `lib/admin-share-cards/stripDangerousCss.ts` with:

```ts
import safeParser from "postcss-safe-parser";
import { parseHTML } from "linkedom";

/**
 * Remove dangerous CSS from a sanitized HTML document.
 *
 * Walks every <style> block and every inline `style` attribute, parses them
 * with postcss-safe-parser, and strips:
 *   - position:fixed declarations
 *   - expression(...) usage
 *   - -moz-binding / behavior: declarations
 *   - @import rules pointing at non-http(s) protocols
 *
 * Everything else survives.
 */
const FORBIDDEN_DECL_PROPS = new Set([
  "position",     // only stripped when value is "fixed" — handled below
  "-moz-binding",
  "behavior",
]);

function valueIsDangerous(prop: string, value: string): boolean {
  if (prop === "position" && /\bfixed\b/i.test(value)) return true;
  if (prop === "-moz-binding") return true;
  if (prop === "behavior") return true;
  // expression() can appear in any property value (width: expression(...))
  if (/expression\s*\(/i.test(value)) return true;
  return false;
}

function importIsDangerous(params: string): boolean {
  // Allow @import "https://..." or @import url("https://...").
  // Reject anything starting with javascript: / data: / vbscript:.
  const urlMatch = params.match(/url\(\s*['"]?([^'")]+)['"]?\s*\)|['"]([^'"]+)['"]/);
  const url = urlMatch ? (urlMatch[1] ?? urlMatch[2]) : params.trim();
  return !/^https?:/i.test(url);
}

function cleanCss(css: string): string {
  let root;
  try {
    root = safeParser(css);
  } catch {
    return ""; // unparseable → drop
  }

  root.walkAtRules("import", (rule) => {
    if (importIsDangerous(rule.params)) rule.remove();
  });

  root.walkDecls((decl) => {
    if (FORBIDDEN_DECL_PROPS.has(decl.prop.toLowerCase()) || /expression\s*\(/i.test(decl.value)) {
      if (valueIsDangerous(decl.prop.toLowerCase(), decl.value)) decl.remove();
    } else if (/expression\s*\(/i.test(decl.value)) {
      decl.remove();
    }
  });

  return root.toString();
}

export function stripDangerousCss(html: string): string {
  // Fast path: nothing to do
  if (!html) return html;

  const { document } = parseHTML(html);

  // <style> blocks
  document.querySelectorAll("style").forEach((styleEl) => {
    styleEl.textContent = cleanCss(styleEl.textContent ?? "");
  });

  // inline style attributes — wrap as a synthetic rule so postcss can parse declarations
  document.querySelectorAll("[style]").forEach((el) => {
    const raw = el.getAttribute("style") ?? "";
    const cleaned = cleanCss(`* { ${raw} }`)
      .replace(/^\s*\*\s*\{\s*/, "")
      .replace(/\s*\}\s*$/, "")
      .trim();
    if (cleaned) el.setAttribute("style", cleaned);
    else el.removeAttribute("style");
  });

  return document.toString();
}
```

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest lib/admin-share-cards/__tests__/stripDangerousCss.test.ts`

Expected: all 8 tests PASS.

- [ ] **Step 5: Re-run the sanitize tests to confirm nothing regressed**

Run: `npx jest lib/admin-share-cards/__tests__/sanitize.test.ts lib/admin-share-cards/__tests__/stripDangerousCss.test.ts`

Expected: all tests PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/admin-share-cards/stripDangerousCss.ts lib/admin-share-cards/__tests__/stripDangerousCss.test.ts
git commit -m "feat(share-cards): postcss-based stripDangerousCss (position:fixed, expression(), @import)"
```

---

### Task 8: Remote-URL normalization

**Files:**
- Create: `lib/admin-share-cards/normalizeRemoteUrls.ts`
- Create: `lib/admin-share-cards/__tests__/normalizeRemoteUrls.test.ts`

- [ ] **Step 1: Identify the existing image proxy helper**

Run: `grep -n "export function getProxiedImageUrl" utils/imageProxy.ts`

Expected: a function signature. We will use it.

- [ ] **Step 2: Write the failing tests**

Create `lib/admin-share-cards/__tests__/normalizeRemoteUrls.test.ts`:

```ts
import { normalizeRemoteUrls } from "../normalizeRemoteUrls";

jest.mock("@/utils/imageProxy", () => ({
  getProxiedImageUrl: (url: string) => `/api/proxy?u=${encodeURIComponent(url)}`,
}));

describe("normalizeRemoteUrls", () => {
  it("rewrites remote <img src> through the proxy", () => {
    const out = normalizeRemoteUrls(`<html><body><img src="https://pbs.twimg.com/a.png"></body></html>`);
    expect(out).toMatch(/src="\/api\/proxy\?u=https%3A%2F%2Fpbs\.twimg\.com%2Fa\.png"/);
  });

  it("leaves data: URIs alone", () => {
    const out = normalizeRemoteUrls(`<html><body><img src="data:image/png;base64,AAA"></body></html>`);
    expect(out).toContain(`src="data:image/png;base64,AAA"`);
  });

  it("leaves same-origin / relative URLs alone", () => {
    const out = normalizeRemoteUrls(`<html><body><img src="/fonts/x.png"></body></html>`);
    expect(out).toContain(`src="/fonts/x.png"`);
  });

  it("rewrites url() inside <style>", () => {
    const out = normalizeRemoteUrls(
      `<html><head><style>.h { background: url(https://cdn.example.com/x.jpg) }</style></head><body></body></html>`
    );
    expect(out).toMatch(/url\(\/api\/proxy\?u=/);
  });

  it("rewrites url() inside inline style attribute", () => {
    const out = normalizeRemoteUrls(
      `<html><body><div style="background-image: url(https://cdn.example.com/x.jpg)">x</div></body></html>`
    );
    expect(out).toMatch(/url\(\/api\/proxy\?u=/);
  });

  it("does not rewrite @font-face src urls", () => {
    const out = normalizeRemoteUrls(
      `<html><head><style>@font-face { font-family: A; src: url(https://dlogos.xyz/fonts/A.woff2) }</style></head><body></body></html>`
    );
    expect(out).toContain("https://dlogos.xyz/fonts/A.woff2");
  });

  it("rewrites each item in srcset", () => {
    const out = normalizeRemoteUrls(
      `<html><body><img srcset="https://a.com/x.png 1x, https://b.com/y.png 2x"></body></html>`
    );
    expect(out).toMatch(/\/api\/proxy\?u=https%3A%2F%2Fa\.com/);
    expect(out).toMatch(/\/api\/proxy\?u=https%3A%2F%2Fb\.com/);
  });
});
```

- [ ] **Step 3: Run the tests and verify they fail**

Run: `npx jest lib/admin-share-cards/__tests__/normalizeRemoteUrls.test.ts`

Expected: FAIL — `Cannot find module '../normalizeRemoteUrls'`.

- [ ] **Step 4: Implement normalizeRemoteUrls.ts**

Create `lib/admin-share-cards/normalizeRemoteUrls.ts`:

```ts
import { parseHTML } from "linkedom";
import safeParser from "postcss-safe-parser";
import { getProxiedImageUrl } from "@/utils/imageProxy";

function isRemoteHttp(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function rewriteOne(url: string): string {
  if (!isRemoteHttp(url)) return url;
  return getProxiedImageUrl(url) ?? url;
}

function rewriteSrcset(srcset: string): string {
  return srcset
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return part;
      const [url, ...descriptors] = trimmed.split(/\s+/);
      const rewritten = rewriteOne(url);
      return [rewritten, ...descriptors].join(" ");
    })
    .join(", ");
}

function rewriteCss(css: string, { skipFontFace }: { skipFontFace: boolean }): string {
  let root;
  try {
    root = safeParser(css);
  } catch {
    return css;
  }

  root.walkDecls((decl) => {
    // Skip src: urls inside @font-face — fonts should be loaded directly
    // (the designer guide says use dlogos.xyz absolute URLs or inline as data:).
    if (skipFontFace && decl.parent && decl.parent.type === "atrule" && (decl.parent as { name?: string }).name === "font-face") {
      return;
    }
    decl.value = decl.value.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_match, quote, raw) => {
      const rewritten = rewriteOne(raw);
      return `url(${quote}${rewritten}${quote})`;
    });
  });

  root.walkAtRules("font-face", (rule) => {
    // Don't rewrite anything inside font-face — leave untouched
    rule.walkDecls((decl) => {
      // intentional no-op so the outer walker doesn't re-enter
      void decl;
    });
  });

  return root.toString();
}

export function normalizeRemoteUrls(html: string): string {
  if (!html) return html;
  const { document } = parseHTML(html);

  document.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src");
    if (src) img.setAttribute("src", rewriteOne(src));
    const srcset = img.getAttribute("srcset");
    if (srcset) img.setAttribute("srcset", rewriteSrcset(srcset));
  });

  document.querySelectorAll("source[srcset]").forEach((source) => {
    const srcset = source.getAttribute("srcset")!;
    source.setAttribute("srcset", rewriteSrcset(srcset));
  });

  document.querySelectorAll("image").forEach((image) => {
    const href = image.getAttribute("href") ?? image.getAttribute("xlink:href");
    if (href) {
      const rewritten = rewriteOne(href);
      if (image.hasAttribute("href")) image.setAttribute("href", rewritten);
      if (image.hasAttribute("xlink:href")) image.setAttribute("xlink:href", rewritten);
    }
  });

  // <style> blocks (skip @font-face)
  document.querySelectorAll("style").forEach((style) => {
    style.textContent = rewriteCss(style.textContent ?? "", { skipFontFace: true });
  });

  // inline style attributes
  document.querySelectorAll("[style]").forEach((el) => {
    const raw = el.getAttribute("style")!;
    const wrapped = `* { ${raw} }`;
    const cleaned = rewriteCss(wrapped, { skipFontFace: false })
      .replace(/^\s*\*\s*\{\s*/, "")
      .replace(/\s*\}\s*$/, "")
      .trim();
    el.setAttribute("style", cleaned);
  });

  return document.toString();
}
```

- [ ] **Step 5: Run the tests and verify they pass**

Run: `npx jest lib/admin-share-cards/__tests__/normalizeRemoteUrls.test.ts`

Expected: all 7 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/admin-share-cards/normalizeRemoteUrls.ts lib/admin-share-cards/__tests__/normalizeRemoteUrls.test.ts
git commit -m "feat(share-cards): normalizeRemoteUrls — route remote img/CSS-url() through image proxy"
```

---

### Task 9: parseBindings

**Files:**
- Create: `lib/admin-share-cards/parseBindings.ts`
- Create: `lib/admin-share-cards/__tests__/parseBindings.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `lib/admin-share-cards/__tests__/parseBindings.test.ts`:

```ts
import { parseBindings } from "../parseBindings";

describe("parseBindings", () => {
  it("extracts a simple {{token}} text binding", () => {
    const out = parseBindings(`<html><body><h1>Get {{guestName}} on JRE</h1></body></html>`);
    expect(out).toEqual([
      expect.objectContaining({
        token: "guestName",
        type: "text",
        source: "nomination",   // reserved auto-fill
      }),
    ]);
  });

  it("classifies number-y token names as type=number", () => {
    const out = parseBindings(`<html><body>{{voteCount}} votes</body></html>`);
    expect(out[0]).toMatchObject({ token: "voteCount", type: "number", source: "nomination" });
  });

  it("classifies triple-brace tokens as type=html", () => {
    const out = parseBindings(`<html><body><div>{{{customHtmlBlock}}}</div></body></html>`);
    expect(out[0]).toMatchObject({ token: "customHtmlBlock", type: "html" });
  });

  it("extracts data-bind on <img> as type=image", () => {
    const out = parseBindings(
      `<html><body><img data-bind="podcastImageUrl" src="x.png"></body></html>`
    );
    expect(out[0]).toMatchObject({
      token: "podcastImageUrl",
      type: "image",
      source: "nomination",
    });
  });

  it("extracts data-bind-style as type=color", () => {
    const out = parseBindings(
      `<html><body><div data-bind-style="accentColor:background-color"></div></body></html>`
    );
    expect(out[0]).toMatchObject({
      token: "accentColor",
      type: "color",
      source: "manual",
    });
  });

  it("uses data-bind-* designer hints to override inference", () => {
    const out = parseBindings(
      `<html><body><span data-bind-type="number" data-bind-default="12,847" data-bind-label="Custom votes" data-bind-required="true" data-bind-max="6">{{customVotes}}</span></body></html>`
    );
    expect(out[0]).toMatchObject({
      token: "customVotes",
      type: "number",
      default: "12,847",
      label: "Custom votes",
      required: true,
      maxLength: 6,
    });
  });

  it("dedupes when the same token appears multiple times", () => {
    const out = parseBindings(
      `<html><body><span>{{guestName}}</span><span>{{guestName}}</span></body></html>`
    );
    expect(out).toHaveLength(1);
    expect(out[0].token).toBe("guestName");
  });

  it("returns an empty array when no tokens are present", () => {
    const out = parseBindings(`<html><body><div>no tokens here</div></body></html>`);
    expect(out).toEqual([]);
  });

  it("maps unknown tokens to source=manual", () => {
    const out = parseBindings(`<html><body>{{whatever}}</body></html>`);
    expect(out[0].source).toBe("manual");
  });

  it("humanizes camelCase tokens into spaced labels by default", () => {
    const out = parseBindings(`<html><body>{{podcastImageUrl}}</body></html>`);
    expect(out[0].label).toBe("Podcast image url");
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest lib/admin-share-cards/__tests__/parseBindings.test.ts`

Expected: FAIL — `Cannot find module '../parseBindings'`.

- [ ] **Step 3: Implement parseBindings.ts**

Create `lib/admin-share-cards/parseBindings.ts`:

```ts
import { parseHTML } from "linkedom";
import type { Binding, BindingSource, BindingType } from "./types";
import { NUMBER_NAME_HINT, RESERVED_NOMINATION_TOKENS } from "./constants";

const RESERVED = new Set<string>(RESERVED_NOMINATION_TOKENS);

function humanize(token: string): string {
  const spaced = token.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function inferTypeFromToken(token: string): BindingType {
  return NUMBER_NAME_HINT.test(token) ? "number" : "text";
}

function inferSource(token: string): BindingSource {
  return RESERVED.has(token) ? "nomination" : "manual";
}

type PartialBinding = Partial<Binding>;

function readDesignerHints(el: Element, into: PartialBinding) {
  const type = el.getAttribute("data-bind-type");
  if (type) into.type = type as BindingType;
  const def = el.getAttribute("data-bind-default");
  if (def != null) into.default = def;
  const label = el.getAttribute("data-bind-label");
  if (label) into.label = label;
  const required = el.getAttribute("data-bind-required");
  if (required === "true") into.required = true;
  const max = el.getAttribute("data-bind-max");
  if (max && Number.isFinite(Number(max))) into.maxLength = Number(max);
}

function merge(map: Map<string, PartialBinding>, token: string, partial: PartialBinding, hostEl?: Element) {
  const existing = map.get(token) ?? {};
  const merged: PartialBinding = { ...existing, ...partial };
  if (hostEl) readDesignerHints(hostEl, merged);
  map.set(token, merged);
}

type ElementLike = { tagName?: string; getAttribute?: (name: string) => string | null; hasAttribute?: (name: string) => boolean };

export function parseBindings(html: string): Binding[] {
  const { document } = parseHTML(html);
  const found = new Map<string, PartialBinding>();

  // Walk text nodes for {{token}} / {{{token}}}
  const walker = document.createTreeWalker(document.body ?? document, /* NodeFilter.SHOW_TEXT */ 0x4);
  let node: Node | null = walker.nextNode();
  while (node) {
    const text = node.nodeValue ?? "";
    for (const m of text.matchAll(/\{\{(\{)?([a-zA-Z][a-zA-Z0-9_]*)\}?\}\}/g)) {
      const isHtmlToken = m[1] === "{";
      const token = m[2];
      merge(
        found,
        token,
        { type: isHtmlToken ? "html" : inferTypeFromToken(token) },
        node.parentElement as ElementLike as Element | undefined
      );
    }
    node = walker.nextNode();
  }

  // data-bind="token" → image (on img) or text (else)
  document.querySelectorAll("[data-bind]").forEach((el) => {
    const token = el.getAttribute("data-bind");
    if (!token) return;
    const type: BindingType = el.tagName === "IMG" ? "image" : "text";
    merge(found, token, { type }, el);
  });

  // data-bind-style="token:property" → color
  document.querySelectorAll("[data-bind-style]").forEach((el) => {
    const raw = el.getAttribute("data-bind-style");
    if (!raw) return;
    const token = raw.split(":")[0];
    if (!token) return;
    merge(found, token, { type: "color" }, el);
  });

  return Array.from(found.entries()).map(([token, partial]): Binding => ({
    token,
    label: partial.label ?? humanize(token),
    type: (partial.type as BindingType | undefined) ?? "text",
    default: partial.default,
    source: partial.source ?? inferSource(token),
    required: partial.required ?? false,
    maxLength: partial.maxLength,
  }));
}
```

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest lib/admin-share-cards/__tests__/parseBindings.test.ts`

Expected: all 10 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/admin-share-cards/parseBindings.ts lib/admin-share-cards/__tests__/parseBindings.test.ts
git commit -m "feat(share-cards): parseBindings — DOM walk, designer-hint pickup, reserved-token autofill"
```

---

### Task 10: substitute

**Files:**
- Create: `lib/admin-share-cards/substitute.ts`
- Create: `lib/admin-share-cards/__tests__/substitute.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `lib/admin-share-cards/__tests__/substitute.test.ts`:

```ts
import { substitute } from "../substitute";
import type { Binding } from "../types";

const textBinding: Binding = { token: "guestName", label: "Guest", type: "text", source: "manual" };
const numberBinding: Binding = { token: "voteCount", label: "Votes", type: "number", source: "manual" };
const imageBinding: Binding = { token: "guestImageUrl", label: "Photo", type: "image", source: "manual" };
const htmlBinding: Binding = { token: "block", label: "Block", type: "html", source: "manual" };
const colorBinding: Binding = { token: "accent", label: "Accent", type: "color", source: "manual" };

describe("substitute", () => {
  it("replaces {{token}} in text nodes (escaped)", () => {
    const out = substitute(
      `<html><body><h1>Get {{guestName}} on the show</h1></body></html>`,
      [textBinding],
      { guestName: "Michael <Saylor>" }
    );
    expect(out).toContain("Michael &lt;Saylor&gt;");
    expect(out).not.toContain("{{guestName}}");
  });

  it("locale-formats numbers", () => {
    const out = substitute(
      `<html><body><span>{{voteCount}}</span></body></html>`,
      [numberBinding],
      { voteCount: 12847 }
    );
    expect(out).toContain("12,847");
  });

  it("swaps img src on data-bind", () => {
    const out = substitute(
      `<html><body><img data-bind="guestImageUrl" src="placeholder.png"></body></html>`,
      [imageBinding],
      { guestImageUrl: "https://e/x.png" }
    );
    expect(out).toContain(`src="https://e/x.png"`);
  });

  it("rejects javascript: URLs at substitute time for image bindings", () => {
    expect(() => substitute(
      `<html><body><img data-bind="guestImageUrl" src="placeholder.png"></body></html>`,
      [imageBinding],
      { guestImageUrl: "javascript:alert(1)" }
    )).toThrow(/invalid url/i);
  });

  it("substitutes {{{token}}} as raw HTML when binding type=html", () => {
    const out = substitute(
      `<html><body><div>{{{block}}}</div></body></html>`,
      [htmlBinding],
      { block: "<em>hi</em>" }
    );
    expect(out).toMatch(/<em>hi<\/em>/);
  });

  it("re-sanitizes html-binding values before insertion (blocks <script>)", () => {
    const out = substitute(
      `<html><body><div>{{{block}}}</div></body></html>`,
      [htmlBinding],
      { block: "<em>hi</em><script>alert(1)</script>" }
    );
    expect(out).toMatch(/<em>hi<\/em>/);
    expect(out).not.toMatch(/<script/i);
  });

  it("re-sanitizes html-binding values to strip on* handlers", () => {
    const out = substitute(
      `<html><body><div>{{{block}}}</div></body></html>`,
      [htmlBinding],
      { block: `<img src="x" onerror="alert(1)">` }
    );
    expect(out).not.toMatch(/onerror/i);
  });

  it("escapes triple-brace value when binding type is not html", () => {
    const out = substitute(
      `<html><body><div>{{{block}}}</div></body></html>`,
      [{ ...htmlBinding, type: "text" }],
      { block: "<em>hi</em>" }
    );
    expect(out).toContain("&lt;em&gt;hi&lt;/em&gt;");
  });

  it("sets style property on data-bind-style", () => {
    const out = substitute(
      `<html><body><div data-bind-style="accent:background-color"></div></body></html>`,
      [colorBinding],
      { accent: "#FFCC5F" }
    );
    expect(out).toMatch(/style="[^"]*background-color:\s*#FFCC5F/i);
  });

  it("renders missing tokens as empty string (not literal {{token}})", () => {
    const out = substitute(
      `<html><body><span>[{{guestName}}]</span></body></html>`,
      [textBinding],
      {}
    );
    expect(out).toContain("[]");
  });

  it("strips all data-bind* attributes from the output", () => {
    const out = substitute(
      `<html><body><img data-bind="guestImageUrl" data-bind-type="image" data-bind-default="x.png" src="x"></body></html>`,
      [imageBinding],
      { guestImageUrl: "https://e/x.png" }
    );
    expect(out).not.toMatch(/data-bind/);
  });

  it("truncates text values per binding maxLength", () => {
    const out = substitute(
      `<html><body><span>{{guestName}}</span></body></html>`,
      [{ ...textBinding, maxLength: 5 }],
      { guestName: "Michael Saylor" }
    );
    expect(out).toMatch(/<span[^>]*>Micha<\/span>/);
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest lib/admin-share-cards/__tests__/substitute.test.ts`

Expected: FAIL — `Cannot find module '../substitute'`.

- [ ] **Step 3: Implement substitute.ts**

Create `lib/admin-share-cards/substitute.ts`:

```ts
import { parseHTML } from "linkedom";
import createDOMPurify from "isomorphic-dompurify";
import { ALLOWED_URI_REGEXP } from "./constants";
import type { Binding } from "./types";

const TOKEN_RX = /\{\{(\{)?([a-zA-Z][a-zA-Z0-9_]*)\}?\}\}/g;
const DOMPurify = createDOMPurify();

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHtmlFragment(html: string): string {
  // Re-purify any admin-/caller-supplied HTML before insertion. Same allowlist
  // as the upload-time sanitizer minus WHOLE_DOCUMENT (this is a fragment).
  return DOMPurify.sanitize(html, {
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      "script", "iframe", "object", "embed", "form",
      "input", "textarea", "select", "link", "meta", "style",
    ],
    ALLOWED_URI_REGEXP,
  }) as unknown as string;
}

function formatByType(binding: Binding, value: unknown): string {
  if (value == null || value === "") {
    // Optional empty bindings render as empty — required validation is
    // upstream (zod schema in buildZodSchemaFromBindings).
    return "";
  }
  switch (binding.type) {
    case "number": {
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(n)) return String(value);
      return n.toLocaleString("en-US");
    }
    case "image": {
      const s = String(value);
      if (!ALLOWED_URI_REGEXP.test(s)) {
        throw new Error(`Invalid URL for binding "${binding.token}": ${s}`);
      }
      return s;
    }
    case "html": {
      const s = String(value);
      const sanitized = sanitizeHtmlFragment(s);
      return binding.maxLength != null ? sanitized.slice(0, binding.maxLength) : sanitized;
    }
    case "color":
    case "text": {
      const s = String(value);
      return binding.maxLength != null ? s.slice(0, binding.maxLength) : s;
    }
  }
}

export function substitute(
  html: string,
  bindings: Binding[],
  props: Record<string, unknown>
): string {
  const byToken = new Map(bindings.map((b) => [b.token, b]));
  const { document } = parseHTML(html);

  // 1. Text-node tokens
  const walker = document.createTreeWalker(document.body ?? document, /* NodeFilter.SHOW_TEXT */ 0x4);
  const textTasks: { node: Node; replacement: string; hasHtml: boolean }[] = [];
  let n: Node | null = walker.nextNode();
  while (n) {
    const text = n.nodeValue ?? "";
    if (TOKEN_RX.test(text)) {
      TOKEN_RX.lastIndex = 0;
      let hasHtml = false;
      const replaced = text.replace(TOKEN_RX, (_full, tripleOpen, token) => {
        const binding = byToken.get(token);
        const value = props[token];
        const formatted = binding ? formatByType(binding, value) : "";
        if (tripleOpen && binding?.type === "html") {
          hasHtml = true;
          return formatted;
        }
        return escapeHtml(formatted);
      });
      textTasks.push({ node: n, replacement: replaced, hasHtml });
    }
    n = walker.nextNode();
  }
  for (const task of textTasks) {
    if (task.hasHtml) {
      const span = document.createElement("span");
      span.innerHTML = task.replacement;
      task.node.parentNode!.replaceChild(span, task.node);
    } else {
      task.node.nodeValue = task.replacement;
    }
  }

  // 2. data-bind attributes
  document.querySelectorAll("[data-bind]").forEach((el) => {
    const token = el.getAttribute("data-bind");
    if (!token) return;
    const binding = byToken.get(token);
    const value = props[token];
    if (value == null || !binding) return;
    const formatted = formatByType(binding, value);
    if (el.tagName === "IMG") el.setAttribute("src", formatted);
    else el.textContent = formatted;
  });

  // 3. data-bind-style="token:property"
  document.querySelectorAll("[data-bind-style]").forEach((el) => {
    const raw = el.getAttribute("data-bind-style") ?? "";
    const [token, prop] = raw.split(":");
    if (!token || !prop) return;
    const binding = byToken.get(token);
    const value = props[token];
    if (value == null || !binding) return;
    const formatted = formatByType(binding, value);
    const existing = el.getAttribute("style") ?? "";
    el.setAttribute("style", `${existing}${existing && !existing.endsWith(";") ? ";" : ""}${prop}: ${formatted}`.trim());
  });

  // 4. Strip data-bind* attrs (clean output)
  document
    .querySelectorAll(
      "[data-bind],[data-bind-style],[data-bind-type],[data-bind-default],[data-bind-label],[data-bind-required],[data-bind-max]"
    )
    .forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.startsWith("data-bind")) el.removeAttribute(attr.name);
      }
    });

  return document.toString();
}
```

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest lib/admin-share-cards/__tests__/substitute.test.ts`

Expected: all 10 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/admin-share-cards/substitute.ts lib/admin-share-cards/__tests__/substitute.test.ts
git commit -m "feat(share-cards): substitute — text/image/html/color/number token substitution"
```

---

### Task 11: normalizeProp + buildZodSchema

**Files:**
- Create: `lib/admin-share-cards/buildZodSchema.ts`
- Create: `lib/admin-share-cards/__tests__/buildZodSchema.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `lib/admin-share-cards/__tests__/buildZodSchema.test.ts`:

```ts
import { buildZodSchemaFromBindings } from "../buildZodSchema";
import type { Binding } from "../types";

const text: Binding = { token: "guestName", label: "G", type: "text", source: "manual", maxLength: 80 };
const num: Binding = { token: "voteCount", label: "V", type: "number", source: "manual" };
const img: Binding = { token: "img", label: "I", type: "image", source: "manual" };
const color: Binding = { token: "c", label: "C", type: "color", source: "manual" };
const requiredText: Binding = { token: "name", label: "N", type: "text", source: "manual", required: true };

describe("buildZodSchemaFromBindings", () => {
  it("accepts a well-typed props object", () => {
    const schema = buildZodSchemaFromBindings([text, num, img, color]);
    expect(() => schema.parse({
      guestName: "Michael Saylor",
      voteCount: 12847,
      img: "https://e/x.png",
      c: "#FFCC5F",
    })).not.toThrow();
  });

  it("coerces numeric strings to numbers", () => {
    const schema = buildZodSchemaFromBindings([num]);
    expect(schema.parse({ voteCount: "12847" }).voteCount).toBe(12847);
  });

  it("rejects javascript: URLs for image bindings", () => {
    const schema = buildZodSchemaFromBindings([img]);
    expect(() => schema.parse({ img: "javascript:alert(1)" })).toThrow();
  });

  it("rejects extra keys not in bindings", () => {
    const schema = buildZodSchemaFromBindings([text]);
    expect(() => schema.parse({ guestName: "X", surprise: "y" })).toThrow(/unrecognized/i);
  });

  it("enforces required", () => {
    const schema = buildZodSchemaFromBindings([requiredText]);
    expect(() => schema.parse({})).toThrow();
  });

  it("enforces maxLength for text", () => {
    const schema = buildZodSchemaFromBindings([text]);
    expect(() => schema.parse({ guestName: "a".repeat(81) })).toThrow(/too_big|maximum/i);
  });

  it("allows missing optional fields", () => {
    const schema = buildZodSchemaFromBindings([text]);
    expect(() => schema.parse({})).not.toThrow();
  });

  it("validates color format", () => {
    const schema = buildZodSchemaFromBindings([color]);
    expect(() => schema.parse({ c: "#FFCC5F" })).not.toThrow();
    expect(() => schema.parse({ c: "FFCC5F" })).toThrow();
    expect(() => schema.parse({ c: "red" })).toThrow();
  });

  it("optional image bindings accept empty string (for missing fan avatars)", () => {
    const schema = buildZodSchemaFromBindings([img]);
    expect(() => schema.parse({ img: "" })).not.toThrow();
  });

  it("required image bindings reject empty string", () => {
    const schema = buildZodSchemaFromBindings([{ ...img, required: true }]);
    expect(() => schema.parse({ img: "" })).toThrow();
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npx jest lib/admin-share-cards/__tests__/buildZodSchema.test.ts`

Expected: FAIL — `Cannot find module '../buildZodSchema'`.

- [ ] **Step 3: Implement buildZodSchema.ts**

Create `lib/admin-share-cards/buildZodSchema.ts`:

```ts
import { z, ZodTypeAny } from "zod";
import type { Binding } from "./types";
import { ALLOWED_URI_REGEXP } from "./constants";

const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;

function schemaForBinding(b: Binding): ZodTypeAny {
  switch (b.type) {
    case "number": {
      return z.coerce.number();
    }
    case "image": {
      // Required images must match the URL regex.
      // Optional images additionally accept "" (renders as empty src — the
      // template's CSS can hide that with `:where([src=""]) { display: none }`).
      const url = z.string().regex(ALLOWED_URI_REGEXP, "Invalid image URL");
      return b.required ? url : z.union([z.literal(""), url]);
    }
    case "color": {
      return z.string().regex(HEX_COLOR, "Invalid color");
    }
    case "html":
    case "text": {
      let s: z.ZodString = z.string();
      if (b.maxLength != null) s = s.max(b.maxLength);
      return s;
    }
  }
}

export function buildZodSchemaFromBindings(bindings: Binding[]) {
  const shape: Record<string, ZodTypeAny> = {};
  for (const b of bindings) {
    const base = schemaForBinding(b);
    shape[b.token] = b.required ? base : base.optional();
  }
  return z.object(shape).strict();
}
```

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx jest lib/admin-share-cards/__tests__/buildZodSchema.test.ts`

Expected: all 8 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/admin-share-cards/buildZodSchema.ts lib/admin-share-cards/__tests__/buildZodSchema.test.ts
git commit -m "feat(share-cards): buildZodSchemaFromBindings for /render input validation"
```

---

### Task 12: fetchNominationContext

**Files:**
- Create: `lib/admin-share-cards/fetchNominationContext.ts`

- [ ] **Step 1: Skim the existing nomination-data fetchers**

Run:
```bash
grep -n "get_podcast_nomination_votes\|get_enriched_podcast_data" services/ utils/ -r --include="*.ts" | head -10
```

Expected: existing RPC callers; use the same pattern.

- [ ] **Step 2: Implement fetchNominationContext**

Create `lib/admin-share-cards/fetchNominationContext.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatTwitterHandle, extractNameFromXHandle } from "@/utils/utils";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import type { NominationContext } from "./types";

/**
 * Build a NominationContext for the render flow.
 *
 * Takes a Supabase client (either user-scoped or service-role — the rows we
 * read here are all public-readable), a podcast slug, and an x handle, and
 * returns the canonical NominationContext used to auto-fill template fields.
 *
 * Returns null when the podcast or nomination can't be located.
 */
export async function fetchNominationContext(
  supabase: SupabaseClient,
  podcastSlug: string,
  xHandle: string,
): Promise<NominationContext | null> {
  const cleanHandle = extractNameFromXHandle(xHandle);
  const formatted = formatTwitterHandle(xHandle);

  const [{ data: podcast }, { data: profile }, { data: reserved }] = await Promise.all([
    supabase.from("podcasts").select("id, slug, name, image_url").eq("slug", podcastSlug).single(),
    supabase.from("profiles").select("first_name, last_name, image_url").ilike("x_handle", `@${cleanHandle}`).maybeSingle(),
    supabase.from("reserved_profiles").select("first_name, last_name, image_url").ilike("x_handle", `@${cleanHandle}`).maybeSingle(),
  ]);

  if (!podcast) return null;

  const nominee = profile ?? reserved;
  const guestName = [nominee?.first_name, nominee?.last_name].filter(Boolean).join(" ") || cleanHandle;

  // Vote count + top fan avatars via the existing RPC.
  // The RPC returns nominations[].votes[] (each vote has `voter`), NOT a
  // `voters` array — see interfaces/podcast.ts:154-200. We request:
  //   include_votes=true, include_votes_voter=true, limit_votes=5
  // and read the first 5 votes' voter.image_url to seed fan avatars.
  const { data: nominations } = await supabase.rpc("get_podcast_nomination_votes", {
    p_podcast_id: podcast.id,
    p_x_handle: formatted,
    p_group_by_podcast: true,
    p_group_by_x_handle: true,
    p_group_by_voter: false,
    p_nominations_page: 1,
    p_nominations_per_page: 1,
    p_votes_page: 1,
    p_votes_per_page: 5,
    p_include_podcast: false,
    p_include_nominee: false,
    p_include_voter: false,
    p_include_votes: true,
    p_include_votes_podcast: false,
    p_include_votes_nominee: false,
    p_include_votes_voter: true,
    p_sort_votes_desc: true,
  });

  const top = nominations?.[0];
  const voteCount = top?.votes_count ?? 0;

  const fanAvatarUrls: string[] = Array.isArray(top?.votes)
    ? top.votes
        .slice(0, 5)
        .map((v: { voter?: { image_url?: string | null } }) => v.voter?.image_url)
        .filter((u: string | null | undefined): u is string => typeof u === "string")
        .map((u: string) => getProxiedImageUrl(u) ?? u)
    : [];

  return {
    podcastSlug: podcast.slug,
    xHandle: cleanHandle,
    guestName,
    podcastName: podcast.name,
    guestImageUrl: nominee?.image_url ? (getProxiedImageUrl(nominee.image_url) ?? undefined) : undefined,
    podcastImageUrl: podcast.image_url ? (getProxiedImageUrl(podcast.image_url) ?? undefined) : undefined,
    voteCount,
    fanAvatarUrls,
  };
}
```

- [ ] **Step 3: Confirm TypeScript parses it**

Run: `npx tsc --noEmit lib/admin-share-cards/fetchNominationContext.ts`

Expected: no output (success).

- [ ] **Step 4: Commit**

```bash
git add lib/admin-share-cards/fetchNominationContext.ts
git commit -m "feat(share-cards): fetchNominationContext — load NominationContext from Supabase"
```

---

### Task 13: Shared admin gate helper

**Files:**
- Create: `pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts`

- [ ] **Step 1: Read the canonical pattern as the reference**

Run: `sed -n '26,60p' pages/api/v2/admin/seeding-overview.ts`

Expected: see the canonical `withApiSecurity + getDeepAuthUserIds + isDLogosEmail` block.

- [ ] **Step 2: Write the helper**

Create `pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { getDeepAuthUserIds } from "@/utils/auth";
import { isDLogosEmail } from "@/utils/utils";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import type { ApiResponse } from "@/types/api";
import type { SupabaseClient } from "@supabase/supabase-js";

interface AdminGateResult {
  adminEmail: string;
  serviceClient: SupabaseClient;
}

/**
 * Canonical admin gate for all /api/v2/admin/share-cards/* endpoints.
 *
 * Returns { adminEmail, serviceClient } on success, or sends a 401/403/405
 * response and returns null on failure. Callers should bail early when
 * null is returned.
 */
export async function requireAdmin(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>,
  opts: {
    allowedMethods: ("GET" | "POST" | "PATCH" | "DELETE" | "OPTIONS")[];
    rateLimit?: { maxRequests: number; windowMs: number };
  }
): Promise<AdminGateResult | null> {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: [...opts.allowedMethods, "OPTIONS"],
    requireAuth: true,
    rateLimit: opts.rateLimit ?? { maxRequests: 60, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return null;

  if (!opts.allowedMethods.includes(req.method as "GET" | "POST" | "PATCH" | "DELETE")) {
    res.status(405).json(errorResponse("Method not allowed"));
    return null;
  }

  const userClient = createBackendSupabaseClient(req);
  let adminEmail: string | undefined;
  try {
    const { supabaseUserId, email } = await getDeepAuthUserIds(req);
    if (email) {
      adminEmail = email;
    } else if (supabaseUserId) {
      const { data } = await userClient.from("profiles").select("email").eq("supabase_user_id", supabaseUserId).single();
      adminEmail = data?.email ?? undefined;
    }
  } catch {
    res.status(401).json(errorResponse("Authentication required"));
    return null;
  }
  if (!adminEmail || !isDLogosEmail(adminEmail)) {
    res.status(403).json(errorResponse("Admin access required"));
    return null;
  }

  return { adminEmail, serviceClient: createBackendServiceRoleClient() };
}
```

- [ ] **Step 3: Confirm TypeScript parses it**

Run: `npx tsc --noEmit pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts`

Expected: no output (success).

- [ ] **Step 4: Commit**

```bash
git add pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts
git commit -m "feat(share-cards): requireAdmin helper — canonical admin gate for share-cards endpoints"
```

---

## Phase B — Admin API endpoints

### Task 14: POST /parse

**Files:**
- Create: `pages/api/v2/admin/share-cards/templates/parse.ts`

- [ ] **Step 1: Write the endpoint**

Create `pages/api/v2/admin/share-cards/templates/parse.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import fs from "fs/promises";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { sanitizeShareCardHtml } from "@/lib/admin-share-cards/sanitize";
import { normalizeRemoteUrls } from "@/lib/admin-share-cards/normalizeRemoteUrls";
import { parseBindings } from "@/lib/admin-share-cards/parseBindings";
import { MAX_HTML_BYTES } from "@/lib/admin-share-cards/constants";
import type { ParseResult } from "@/lib/admin-share-cards/types";
import { requireAdmin } from "./_shared/adminGate";

export const config = { api: { bodyParser: false } };

function getField(fields: formidable.Fields, name: string): string | undefined {
  const v = fields[name];
  return Array.isArray(v) ? v[0] : v;
}

function getFile(files: formidable.Files, name: string): formidable.File | undefined {
  const v = files[name];
  return Array.isArray(v) ? v[0] : v;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<ParseResult>>
) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const form = formidable({ maxFileSize: MAX_HTML_BYTES });
  let fields: formidable.Fields, files: formidable.Files;
  try {
    [fields, files] = await new Promise<[formidable.Fields, formidable.Files]>((resolve, reject) => {
      form.parse(req, (err, f, fl) => (err ? reject(err) : resolve([f, fl])));
    });
  } catch (err) {
    return res.status(400).json(errorResponse(err instanceof Error ? err.message : "Upload failed"));
  }

  const file = getFile(files, "file");
  if (!file) return res.status(400).json(errorResponse("Missing file"));

  if (file.mimetype && !/text\/html|application\/xhtml/.test(file.mimetype)) {
    return res.status(400).json(errorResponse(`Unsupported MIME type: ${file.mimetype}`));
  }

  let raw: string;
  try {
    raw = await fs.readFile(file.filepath, "utf8");
  } catch {
    return res.status(400).json(errorResponse("Failed to read uploaded file"));
  }

  const warnings: string[] = [];
  const sanitized = sanitizeShareCardHtml(raw);
  if (sanitized.length < raw.length * 0.5) warnings.push("Sanitizer removed a large portion of the input — review carefully.");
  const normalized = normalizeRemoteUrls(sanitized);
  const bindings = parseBindings(normalized);
  if (bindings.length === 0) warnings.push("No {{tokens}} or data-bind attributes found — template will be entirely static.");

  void getField; // referenced to satisfy lint if name/desc are passed for future use

  return res.status(200).json(successResponse({ sanitizedHtml: normalized, bindings, warnings }));
}
```

- [ ] **Step 2: Confirm TypeScript parses it**

Run: `npx tsc --noEmit pages/api/v2/admin/share-cards/templates/parse.ts`

Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add pages/api/v2/admin/share-cards/templates/parse.ts
git commit -m "feat(share-cards): POST /admin/share-cards/templates/parse — sanitize + normalize + parse"
```

---

### Task 15: POST + GET /templates

**Files:**
- Create: `pages/api/v2/admin/share-cards/templates/index.ts`

- [ ] **Step 1: Write the endpoint**

Create `pages/api/v2/admin/share-cards/templates/index.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { rowToTemplate, templateToRow } from "@/lib/admin-share-cards/rowMapper";
import type { ShareCardTemplate, Binding } from "@/lib/admin-share-cards/types";
import { requireAdmin } from "./_shared/adminGate";

const BindingSchema = z.object({
  token: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  label: z.string().min(1).max(120),
  type: z.enum(["text", "number", "image", "html", "color"]),
  default: z.string().max(2000).optional(),
  source: z.enum(["manual", "nomination", "podcast", "computed"]),
  required: z.boolean().optional(),
  maxLength: z.number().int().positive().optional(),
});

const CreateBody = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable().optional(),
  html: z.string().min(1).max(2_000_000),    // post-sanitize — caller is /parse output
  bindings: z.array(BindingSchema).max(64),
  needsPodcast: z.boolean(),
  needsGuest: z.boolean(),
  isPublic: z.boolean().optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<ShareCardTemplate | ShareCardTemplate[]>>
) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET", "POST"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  if (req.method === "GET") {
    const archived = req.query.archived === "1";
    const query = gate.serviceClient
      .from("share_card_templates")
      .select("*")
      .order("updated_at", { ascending: false });
    const filtered = archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
    const { data, error } = await filtered;
    if (error) return res.status(500).json(errorResponse(error.message));
    return res.status(200).json(successResponse((data ?? []).map(rowToTemplate)));
  }

  // POST
  const parsed = CreateBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  }

  const row = templateToRow({
    name: parsed.data.name,
    description: parsed.data.description ?? null,
    html: parsed.data.html,
    bindings: parsed.data.bindings as Binding[],
    needsPodcast: parsed.data.needsPodcast,
    needsGuest: parsed.data.needsGuest,
    isPublic: parsed.data.isPublic ?? false,
  });

  // Look up the admin's profile.id to populate created_by
  const { data: profile } = await gate.serviceClient
    .from("profiles")
    .select("id")
    .eq("email", gate.adminEmail)
    .maybeSingle();

  const { data, error } = await gate.serviceClient
    .from("share_card_templates")
    .insert({ ...row, created_by: profile?.id ?? null })
    .select("*")
    .single();

  if (error || !data) return res.status(500).json(errorResponse(error?.message ?? "Insert failed"));

  return res.status(201).json(successResponse(rowToTemplate(data)));
}
```

- [ ] **Step 2: Confirm TypeScript parses it**

Run: `npx tsc --noEmit pages/api/v2/admin/share-cards/templates/index.ts`

Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add pages/api/v2/admin/share-cards/templates/index.ts
git commit -m "feat(share-cards): admin POST + GET /templates"
```

---

### Task 16: GET / PATCH / DELETE /[id]

**Files:**
- Create: `pages/api/v2/admin/share-cards/templates/[id]/index.ts`

- [ ] **Step 1: Write the endpoint**

Create `pages/api/v2/admin/share-cards/templates/[id]/index.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { rowToTemplate } from "@/lib/admin-share-cards/rowMapper";
import type { ShareCardTemplate, Binding } from "@/lib/admin-share-cards/types";
import { sanitizeShareCardHtml } from "@/lib/admin-share-cards/sanitize";
import { normalizeRemoteUrls } from "@/lib/admin-share-cards/normalizeRemoteUrls";
import { parseBindings } from "@/lib/admin-share-cards/parseBindings";
import { requireAdmin } from "../_shared/adminGate";

const UUID = z.string().uuid();

const BindingSchema = z.object({
  token: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  label: z.string().min(1).max(120),
  type: z.enum(["text", "number", "image", "html", "color"]),
  default: z.string().max(2000).optional(),
  source: z.enum(["manual", "nomination", "podcast", "computed"]),
  required: z.boolean().optional(),
  maxLength: z.number().int().positive().optional(),
});

const PatchBody = z
  .object({
    name: z.string().min(1).max(120).optional(),
    description: z.string().max(500).nullable().optional(),
    html: z.string().min(1).max(2_000_000).optional(),         // when present, server re-sanitizes + re-parses
    bindings: z.array(BindingSchema).max(64).optional(),
    needsPodcast: z.boolean().optional(),
    needsGuest: z.boolean().optional(),
    isPublic: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Empty PATCH body" });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<ShareCardTemplate | null>>
) {
  const idResult = UUID.safeParse(req.query.id);
  if (!idResult.success) return res.status(400).json(errorResponse("Invalid id"));
  const id = idResult.data;

  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET", "PATCH", "DELETE"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  if (req.method === "GET") {
    const { data, error } = await gate.serviceClient
      .from("share_card_templates").select("*").eq("id", id).single();
    if (error || !data) return res.status(404).json(errorResponse("Not found"));
    return res.status(200).json(successResponse(rowToTemplate(data)));
  }

  if (req.method === "PATCH") {
    const parsed = PatchBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));

    const patch: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) patch.name = parsed.data.name;
    if (parsed.data.description !== undefined) patch.description = parsed.data.description;
    if (parsed.data.needsPodcast !== undefined) patch.needs_podcast = parsed.data.needsPodcast;
    if (parsed.data.needsGuest !== undefined) patch.needs_guest = parsed.data.needsGuest;
    if (parsed.data.isPublic !== undefined) patch.is_public = parsed.data.isPublic;

    if (parsed.data.html !== undefined) {
      const sanitized = sanitizeShareCardHtml(parsed.data.html);
      const normalized = normalizeRemoteUrls(sanitized);
      patch.html = normalized;
      // If bindings aren't also provided, re-derive them from the new HTML
      if (parsed.data.bindings === undefined) {
        patch.bindings = parseBindings(normalized);
      }
    }
    if (parsed.data.bindings !== undefined) patch.bindings = parsed.data.bindings as Binding[];

    const { data, error } = await gate.serviceClient
      .from("share_card_templates").update(patch).eq("id", id).select("*").single();
    if (error || !data) return res.status(404).json(errorResponse(error?.message ?? "Not found"));
    return res.status(200).json(successResponse(rowToTemplate(data)));
  }

  if (req.method === "DELETE") {
    const { data: existing } = await gate.serviceClient
      .from("share_card_templates").select("archived_at, thumbnail_path").eq("id", id).single();
    if (!existing) return res.status(404).json(errorResponse("Not found"));
    if (!existing.archived_at) {
      return res.status(409).json(errorResponse("Template must be archived before hard delete"));
    }

    if (existing.thumbnail_path) {
      await gate.serviceClient.storage.from("seo-images").remove([existing.thumbnail_path]).catch(() => {});
    }

    const { error } = await gate.serviceClient.from("share_card_templates").delete().eq("id", id);
    if (error) return res.status(500).json(errorResponse(error.message));
    return res.status(200).json(successResponse(null));
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
```

- [ ] **Step 2: Confirm TypeScript parses it**

Run: `npx tsc --noEmit pages/api/v2/admin/share-cards/templates/[id]/index.ts`

Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add pages/api/v2/admin/share-cards/templates/[id]/index.ts
git commit -m "feat(share-cards): admin GET/PATCH/DELETE /[id]; PATCH HTML re-sanitizes + re-parses; DELETE requires archive"
```

---

### Task 17: POST /[id]/thumbnail

**Files:**
- Create: `pages/api/v2/admin/share-cards/templates/[id]/thumbnail.ts`

- [ ] **Step 1: Write the endpoint**

Create `pages/api/v2/admin/share-cards/templates/[id]/thumbnail.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import formidable from "formidable";
import fs from "fs/promises";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { BUCKET_NAME, THUMB_PATH_PREFIX, MAX_THUMB_BYTES } from "@/lib/admin-share-cards/constants";
import { rowToTemplate } from "@/lib/admin-share-cards/rowMapper";
import type { ShareCardTemplate } from "@/lib/admin-share-cards/types";
import { requireAdmin } from "../_shared/adminGate";

export const config = { api: { bodyParser: false } };

const UUID = z.string().uuid();

function getFile(files: formidable.Files, name: string): formidable.File | undefined {
  const v = files[name];
  return Array.isArray(v) ? v[0] : v;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<ShareCardTemplate>>
) {
  const idResult = UUID.safeParse(req.query.id);
  if (!idResult.success) return res.status(400).json(errorResponse("Invalid id"));
  const id = idResult.data;

  const gate = await requireAdmin(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const form = formidable({ maxFileSize: MAX_THUMB_BYTES });
  let files: formidable.Files;
  try {
    [, files] = await new Promise<[formidable.Fields, formidable.Files]>((resolve, reject) => {
      form.parse(req, (err, f, fl) => (err ? reject(err) : resolve([f, fl])));
    });
  } catch (err) {
    return res.status(400).json(errorResponse(err instanceof Error ? err.message : "Upload failed"));
  }

  const file = getFile(files, "file");
  if (!file) return res.status(400).json(errorResponse("Missing file"));
  if (file.mimetype && !/image\/png/.test(file.mimetype)) {
    return res.status(400).json(errorResponse(`Unsupported thumbnail MIME: ${file.mimetype}`));
  }

  const buffer = await fs.readFile(file.filepath);
  const path = `${THUMB_PATH_PREFIX}/${id}.png`;

  const { error: uploadErr } = await gate.serviceClient.storage
    .from(BUCKET_NAME)
    .upload(path, buffer, { contentType: "image/png", upsert: true });
  if (uploadErr) return res.status(500).json(errorResponse(uploadErr.message));

  const { data, error } = await gate.serviceClient
    .from("share_card_templates")
    .update({ thumbnail_path: path })
    .eq("id", id)
    .select("*")
    .single();
  if (error || !data) return res.status(404).json(errorResponse(error?.message ?? "Not found"));

  return res.status(200).json(successResponse(rowToTemplate(data)));
}
```

- [ ] **Step 2: Commit**

```bash
git add pages/api/v2/admin/share-cards/templates/[id]/thumbnail.ts
git commit -m "feat(share-cards): admin POST /[id]/thumbnail — store PNG in seo-images bucket"
```

---

### Task 18: POST /[id]/archive + /[id]/restore

**Files:**
- Create: `pages/api/v2/admin/share-cards/templates/[id]/archive.ts`
- Create: `pages/api/v2/admin/share-cards/templates/[id]/restore.ts`

- [ ] **Step 1: Write archive.ts**

Create `pages/api/v2/admin/share-cards/templates/[id]/archive.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { rowToTemplate } from "@/lib/admin-share-cards/rowMapper";
import type { ShareCardTemplate } from "@/lib/admin-share-cards/types";
import { requireAdmin } from "../_shared/adminGate";

const UUID = z.string().uuid();

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<ShareCardTemplate>>
) {
  const idResult = UUID.safeParse(req.query.id);
  if (!idResult.success) return res.status(400).json(errorResponse("Invalid id"));

  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const { data, error } = await gate.serviceClient
    .from("share_card_templates")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", idResult.data)
    .select("*").single();
  if (error || !data) return res.status(404).json(errorResponse(error?.message ?? "Not found"));
  return res.status(200).json(successResponse(rowToTemplate(data)));
}
```

- [ ] **Step 2: Write restore.ts**

Create `pages/api/v2/admin/share-cards/templates/[id]/restore.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { rowToTemplate } from "@/lib/admin-share-cards/rowMapper";
import type { ShareCardTemplate } from "@/lib/admin-share-cards/types";
import { requireAdmin } from "../_shared/adminGate";

const UUID = z.string().uuid();

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<ShareCardTemplate>>
) {
  const idResult = UUID.safeParse(req.query.id);
  if (!idResult.success) return res.status(400).json(errorResponse("Invalid id"));

  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const { data, error } = await gate.serviceClient
    .from("share_card_templates")
    .update({ archived_at: null })
    .eq("id", idResult.data)
    .select("*").single();
  if (error || !data) return res.status(404).json(errorResponse(error?.message ?? "Not found"));
  return res.status(200).json(successResponse(rowToTemplate(data)));
}
```

- [ ] **Step 3: Commit**

```bash
git add pages/api/v2/admin/share-cards/templates/[id]/archive.ts pages/api/v2/admin/share-cards/templates/[id]/restore.ts
git commit -m "feat(share-cards): admin POST /[id]/archive + /[id]/restore"
```

---

## Phase C — Public API endpoints

### Task 19: Public GET /share-cards/templates + /[id]

**Files:**
- Create: `pages/api/v2/share-cards/templates/index.ts`
- Create: `pages/api/v2/share-cards/templates/[id]/index.ts`

- [ ] **Step 1: Identify the public-read pattern**

Run: `grep -n "withApiSecurity" pages/api/v2/podcasts/index.ts | head -5; sed -n '1,40p' pages/api/v2/podcasts/index.ts`

Expected: confirm the `withApiSecurity({ allowPublicRead: true, requireAuth: false })` shape used for public reads. Mirror it.

- [ ] **Step 2: Write the list endpoint**

Create `pages/api/v2/share-cards/templates/index.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { rowToTemplate } from "@/lib/admin-share-cards/rowMapper";
import type { PublicShareCardTemplate } from "@/lib/admin-share-cards/types";

function publicShape(template: ReturnType<typeof rowToTemplate>): PublicShareCardTemplate {
  const { createdBy, archivedAt, ...rest } = template;
  void createdBy; void archivedAt;
  return rest;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PublicShareCardTemplate[]>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: false,
    allowPublicRead: true,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  if (req.method !== "GET") return res.status(405).json(errorResponse("Method not allowed"));

  const supabase = createBackendSupabaseClient(req);
  const { data, error } = await supabase
    .from("share_card_templates")
    .select("*")
    .eq("is_public", true)
    .is("archived_at", null)
    .order("updated_at", { ascending: false });
  if (error) return res.status(500).json(errorResponse(error.message));

  return res.status(200).json(successResponse((data ?? []).map(rowToTemplate).map(publicShape)));
}
```

- [ ] **Step 3: Write the single-fetch endpoint**

Create `pages/api/v2/share-cards/templates/[id]/index.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { rowToTemplate } from "@/lib/admin-share-cards/rowMapper";
import type { PublicShareCardTemplate } from "@/lib/admin-share-cards/types";

const UUID = z.string().uuid();

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PublicShareCardTemplate>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    requireAuth: false,
    allowPublicRead: true,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  if (req.method !== "GET") return res.status(405).json(errorResponse("Method not allowed"));

  const idResult = UUID.safeParse(req.query.id);
  if (!idResult.success) return res.status(400).json(errorResponse("Invalid id"));

  const supabase = createBackendSupabaseClient(req);
  const { data, error } = await supabase
    .from("share_card_templates")
    .select("*")
    .eq("id", idResult.data)
    .eq("is_public", true)
    .is("archived_at", null)
    .single();
  if (error || !data) return res.status(404).json(errorResponse("Not found"));

  const t = rowToTemplate(data);
  const { createdBy, archivedAt, ...publicView } = t;
  void createdBy; void archivedAt;
  return res.status(200).json(successResponse(publicView));
}
```

- [ ] **Step 4: Commit**

```bash
git add pages/api/v2/share-cards/templates/index.ts pages/api/v2/share-cards/templates/[id]/index.ts
git commit -m "feat(share-cards): public GET /share-cards/templates + /[id]"
```

---

### Task 20: Public POST /[id]/render

**Files:**
- Create: `pages/api/v2/share-cards/templates/[id]/render.ts`

- [ ] **Step 1: Write the endpoint**

Create `pages/api/v2/share-cards/templates/[id]/render.ts`:

```ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withApiSecurity } from "@/utils/apiSecurity";
import { errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { substitute } from "@/lib/admin-share-cards/substitute";
import { buildZodSchemaFromBindings } from "@/lib/admin-share-cards/buildZodSchema";
import type { Binding } from "@/lib/admin-share-cards/types";

const UUID = z.string().uuid();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: false,
    allowPublicRead: true,
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;
  if (req.method !== "POST") return res.status(405).json(errorResponse("Method not allowed"));

  const idResult = UUID.safeParse(req.query.id);
  if (!idResult.success) return res.status(400).json(errorResponse("Invalid id"));

  const supabase = createBackendSupabaseClient(req);
  const { data, error } = await supabase
    .from("share_card_templates")
    .select("html, bindings")
    .eq("id", idResult.data)
    .eq("is_public", true)
    .is("archived_at", null)
    .single();
  if (error || !data) return res.status(404).json(errorResponse("Not found"));

  const bindings = data.bindings as Binding[];
  const propsSchema = buildZodSchemaFromBindings(bindings);

  const body = (req.body ?? {}) as { props?: unknown };
  const propsResult = propsSchema.safeParse(body.props ?? {});
  if (!propsResult.success) {
    return res.status(400).json(errorResponse(`Invalid props: ${propsResult.error.message}`));
  }

  const html = substitute(data.html, bindings, propsResult.data as Record<string, unknown>);
  res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").send(html);
}
```

- [ ] **Step 2: Commit**

```bash
git add pages/api/v2/share-cards/templates/[id]/render.ts
git commit -m "feat(share-cards): public POST /share-cards/templates/[id]/render"
```

---

## Phase D — Client capture primitive

### Task 21: capture.ts

**Files:**
- Create: `lib/admin-share-cards/capture.ts`

- [ ] **Step 1: Write the wrapper**

Create `lib/admin-share-cards/capture.ts`:

```ts
/**
 * Client-only capture utilities for share card templates.
 *
 * `html-to-image` is imported dynamically so this module can be imported in
 * shared code without breaking SSR.
 */

export type CaptureFormat = "png" | "jpeg";

export interface CaptureOptions {
  format?: CaptureFormat;
  pixelRatio?: 1 | 2;
  jpegQuality?: number;
}

export interface CaptureResult {
  blob: Blob;
  dataUrl: string;
  format: CaptureFormat;
  pixelRatio: number;
  width: number;
  height: number;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, b64] = dataUrl.split(",");
  const mime = /:([^;]+);/.exec(meta)?.[1] ?? "application/octet-stream";
  const binary = atob(b64);
  const len = binary.length;
  const buf = new Uint8Array(len);
  for (let i = 0; i < len; i++) buf[i] = binary.charCodeAt(i);
  return new Blob([buf], { type: mime });
}

export async function captureIframe(
  iframe: HTMLIFrameElement,
  opts: CaptureOptions = {}
): Promise<CaptureResult> {
  if (typeof window === "undefined") {
    throw new Error("captureIframe is client-only");
  }
  const doc = iframe.contentDocument;
  if (!doc) throw new Error("iframe contentDocument unavailable");
  const root = doc.documentElement;
  Object.assign(root.style, { width: "1200px", height: "630px" });

  const format: CaptureFormat = opts.format ?? "png";
  const pixelRatio = opts.pixelRatio ?? 1;

  const { toPng, toJpeg } = await import("html-to-image");
  const dataUrl =
    format === "jpeg"
      ? await toJpeg(root, {
          width: 1200,
          height: 630,
          pixelRatio,
          quality: opts.jpegQuality ?? 0.92,
          cacheBust: true,
        })
      : await toPng(root, { width: 1200, height: 630, pixelRatio, cacheBust: true });

  return {
    blob: dataUrlToBlob(dataUrl),
    dataUrl,
    format,
    pixelRatio,
    width: 1200 * pixelRatio,
    height: 630 * pixelRatio,
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/admin-share-cards/capture.ts
git commit -m "feat(share-cards): captureIframe + downloadBlob client utilities"
```

---

### Task 22: ShareCardLivePreview component

**Files:**
- Create: `components/admin/shareCards/ShareCardLivePreview.tsx`

- [ ] **Step 1: Write the component**

Create `components/admin/shareCards/ShareCardLivePreview.tsx`:

```tsx
"use client";

import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { substitute } from "@/lib/admin-share-cards/substitute";
import { captureIframe, type CaptureOptions, type CaptureResult } from "@/lib/admin-share-cards/capture";
import type { Binding, ShareCardTemplate } from "@/lib/admin-share-cards/types";

export interface ShareCardLivePreviewHandle {
  capture: (opts?: CaptureOptions) => Promise<CaptureResult>;
}

interface Props {
  template: Pick<ShareCardTemplate, "html" | "bindings">;
  props: Record<string, unknown>;
  /** Called when fonts + images settle inside the iframe. */
  onReady?: () => void;
  /** Optional className for the wrapping aspect-ratio container. */
  className?: string;
}

const IMAGE_LOAD_TIMEOUT_MS = 4000;
const FONT_LOAD_TIMEOUT_MS = 2000;

function waitForFonts(doc: Document): Promise<void> {
  if (!doc.fonts) return Promise.resolve();
  return Promise.race([
    doc.fonts.ready.then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, FONT_LOAD_TIMEOUT_MS)),
  ]);
}

function waitForImages(doc: Document): Promise<void> {
  const imgs = Array.from(doc.images).filter((img) => !img.complete);
  if (imgs.length === 0) return Promise.resolve();
  const tasks = imgs.map(
    (img) =>
      new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
        setTimeout(done, IMAGE_LOAD_TIMEOUT_MS);
      })
  );
  return Promise.all(tasks).then(() => undefined);
}

export const ShareCardLivePreview = forwardRef<ShareCardLivePreviewHandle, Props>(function ShareCardLivePreview(
  { template, props, onReady, className },
  ref
) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [substitutedHtml, setSubstitutedHtml] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const bindings = template.bindings as Binding[];

  useMemo(() => {
    try {
      setSubstitutedHtml(substitute(template.html, bindings, props));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    // we *do* want substitution to recompute when props or html change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template.html, bindings, JSON.stringify(props)]);

  useImperativeHandle(ref, () => ({
    capture: (opts) => {
      const iframe = iframeRef.current;
      if (!iframe) throw new Error("Preview not yet mounted");
      return captureIframe(iframe, opts);
    },
  }));

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const handler = async () => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      await waitForFonts(doc);
      await waitForImages(doc);
      onReady?.();
    };
    iframe.addEventListener("load", handler);
    return () => iframe.removeEventListener("load", handler);
  }, [substitutedHtml, onReady]);

  if (error) {
    return (
      <div className={className} style={{ aspectRatio: "1200 / 630", background: "#fff5f5", color: "#b00", padding: 16, fontFamily: "monospace", fontSize: 12 }}>
        Preview error: {error}
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      title="Share card preview"
      srcDoc={substitutedHtml}
      width={1200}
      height={630}
      scrolling="no"
      sandbox="allow-same-origin"
      className={className}
      style={{ width: "100%", aspectRatio: "1200 / 630", border: 0, background: "transparent" }}
    />
  );
});
```

- [ ] **Step 2: Commit**

```bash
git add components/admin/shareCards/ShareCardLivePreview.tsx
git commit -m "feat(share-cards): ShareCardLivePreview — iframe-srcdoc preview with imperative capture()"
```

---

## Phase E — Admin UI components

### Task 23: SWR hooks (data layer for the UI)

**Files:**
- Create: `components/admin/shareCards/useShareCardTemplates.ts`

- [ ] **Step 1: Write the hooks**

Create `components/admin/shareCards/useShareCardTemplates.ts`:

```ts
"use client";

import useSWR, { mutate } from "swr";
import type { ShareCardTemplate, Binding, ParseResult } from "@/lib/admin-share-cards/types";

const ADMIN_LIST_KEY = (archived: boolean) => `/api/v2/admin/share-cards/templates?archived=${archived ? "1" : "0"}`;
const ADMIN_ITEM_KEY = (id: string) => `/api/v2/admin/share-cards/templates/${id}`;

async function jsonFetcher<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const body = await r.json();
  if (!body.success) throw new Error(body.error ?? `Request failed (${r.status})`);
  return body.data as T;
}

export function useShareCardTemplates(archived = false) {
  return useSWR<ShareCardTemplate[]>(ADMIN_LIST_KEY(archived), jsonFetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
  });
}

export function useShareCardTemplate(id: string | null) {
  return useSWR<ShareCardTemplate>(id ? ADMIN_ITEM_KEY(id) : null, jsonFetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
  });
}

export async function parseHtml(file: File): Promise<ParseResult> {
  const fd = new FormData();
  fd.append("file", file, file.name);
  const r = await fetch("/api/v2/admin/share-cards/templates/parse", { method: "POST", body: fd });
  const body = await r.json();
  if (!body.success) throw new Error(body.error ?? "Parse failed");
  return body.data as ParseResult;
}

export interface CreateTemplateBody {
  name: string;
  description?: string | null;
  html: string;
  bindings: Binding[];
  needsPodcast: boolean;
  needsGuest: boolean;
  isPublic?: boolean;
}

export async function createTemplate(input: CreateTemplateBody): Promise<ShareCardTemplate> {
  const r = await fetch("/api/v2/admin/share-cards/templates", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = await r.json();
  if (!body.success) throw new Error(body.error ?? "Create failed");
  await mutate(ADMIN_LIST_KEY(false));
  return body.data as ShareCardTemplate;
}

export async function patchTemplate(id: string, patch: Partial<CreateTemplateBody>): Promise<ShareCardTemplate> {
  const r = await fetch(`/api/v2/admin/share-cards/templates/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  const body = await r.json();
  if (!body.success) throw new Error(body.error ?? "Update failed");
  await mutate(ADMIN_LIST_KEY(false));
  await mutate(ADMIN_ITEM_KEY(id));
  return body.data as ShareCardTemplate;
}

export async function archiveTemplate(id: string): Promise<void> {
  const r = await fetch(`/api/v2/admin/share-cards/templates/${id}/archive`, { method: "POST" });
  const body = await r.json();
  if (!body.success) throw new Error(body.error ?? "Archive failed");
  await mutate(ADMIN_LIST_KEY(false));
  await mutate(ADMIN_LIST_KEY(true));
}

export async function restoreTemplate(id: string): Promise<void> {
  const r = await fetch(`/api/v2/admin/share-cards/templates/${id}/restore`, { method: "POST" });
  const body = await r.json();
  if (!body.success) throw new Error(body.error ?? "Restore failed");
  await mutate(ADMIN_LIST_KEY(false));
  await mutate(ADMIN_LIST_KEY(true));
}

export async function deleteTemplate(id: string): Promise<void> {
  const r = await fetch(`/api/v2/admin/share-cards/templates/${id}`, { method: "DELETE" });
  const body = await r.json();
  if (!body.success) throw new Error(body.error ?? "Delete failed");
  await mutate(ADMIN_LIST_KEY(true));
}

export async function uploadThumbnail(id: string, blob: Blob): Promise<ShareCardTemplate> {
  const fd = new FormData();
  fd.append("file", blob, `${id}.png`);
  const r = await fetch(`/api/v2/admin/share-cards/templates/${id}/thumbnail`, { method: "POST", body: fd });
  const body = await r.json();
  if (!body.success) throw new Error(body.error ?? "Thumbnail upload failed");
  await mutate(ADMIN_LIST_KEY(false));
  await mutate(ADMIN_ITEM_KEY(id));
  return body.data as ShareCardTemplate;
}
```

- [ ] **Step 2: Commit**

```bash
git add components/admin/shareCards/useShareCardTemplates.ts
git commit -m "feat(share-cards): SWR hooks + mutation helpers for admin templates"
```

---

### Task 24: TemplateFieldsEditor + BindingEditor

**Files:**
- Create: `components/admin/shareCards/TemplateFieldsEditor.tsx`
- Create: `components/admin/shareCards/BindingEditor.tsx`

- [ ] **Step 1: Write TemplateFieldsEditor**

Create `components/admin/shareCards/TemplateFieldsEditor.tsx`:

```tsx
"use client";

import React from "react";
import type { Binding } from "@/lib/admin-share-cards/types";

interface Props {
  bindings: Binding[];
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  /** Renders auto-filled (source!=="manual") fields in a separate group. */
  showAutoFilledSeparately?: boolean;
}

function Field({ binding, value, onChange }: { binding: Binding; value: unknown; onChange: (v: unknown) => void }) {
  const id = `bind-${binding.token}`;
  if (binding.type === "image") {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-xs font-medium">{binding.label}</label>
        <input id={id} type="url" className="border rounded px-2 py-1 text-sm" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} placeholder="https://..." />
      </div>
    );
  }
  if (binding.type === "color") {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-xs font-medium">{binding.label}</label>
        <div className="flex items-center gap-2">
          <input id={id} type="color" className="h-8 w-12 border rounded" value={String(value ?? "#000000")} onChange={(e) => onChange(e.target.value)} />
          <input type="text" className="flex-1 border rounded px-2 py-1 text-sm" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} placeholder="#FFCC5F" />
        </div>
      </div>
    );
  }
  if (binding.type === "number") {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-xs font-medium">{binding.label}</label>
        <input id={id} type="number" inputMode="numeric" className="border rounded px-2 py-1 text-sm" value={value == null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} />
      </div>
    );
  }
  if (binding.type === "html") {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-xs font-medium">{binding.label} (HTML)</label>
        <textarea id={id} className="border rounded px-2 py-1 text-sm font-mono" rows={3} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      </div>
    );
  }
  // text
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium">{binding.label}</label>
      <input id={id} type="text" maxLength={binding.maxLength} className="border rounded px-2 py-1 text-sm" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function TemplateFieldsEditor({ bindings, values, onChange, showAutoFilledSeparately = true }: Props) {
  const setOne = (token: string, v: unknown) => onChange({ ...values, [token]: v });
  const auto = showAutoFilledSeparately ? bindings.filter((b) => b.source !== "manual") : [];
  const manual = showAutoFilledSeparately ? bindings.filter((b) => b.source === "manual") : bindings;

  return (
    <div className="flex flex-col gap-4">
      {auto.length > 0 && (
        <fieldset className="border rounded p-3">
          <legend className="text-xs font-semibold px-1">Auto-filled from nomination</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {auto.map((b) => (
              <Field key={b.token} binding={b} value={values[b.token]} onChange={(v) => setOne(b.token, v)} />
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className="border rounded p-3">
        <legend className="text-xs font-semibold px-1">Manual</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {manual.map((b) => (
            <Field key={b.token} binding={b} value={values[b.token]} onChange={(v) => setOne(b.token, v)} />
          ))}
          {manual.length === 0 && <p className="text-xs text-muted-foreground">No manual fields.</p>}
        </div>
      </fieldset>
    </div>
  );
}
```

- [ ] **Step 2: Write BindingEditor**

Create `components/admin/shareCards/BindingEditor.tsx`:

```tsx
"use client";

import React from "react";
import type { Binding, BindingSource, BindingType } from "@/lib/admin-share-cards/types";

interface Props {
  bindings: Binding[];
  onChange: (next: Binding[]) => void;
  readOnly?: boolean;
}

const TYPE_OPTS: BindingType[] = ["text", "number", "image", "html", "color"];
const SOURCE_OPTS: BindingSource[] = ["manual", "nomination", "podcast", "computed"];

export function BindingEditor({ bindings, onChange, readOnly = false }: Props) {
  const updateRow = (i: number, patch: Partial<Binding>) => {
    const next = [...bindings];
    next[i] = { ...next[i], ...patch };
    onChange(next);
  };
  const removeRow = (i: number) => onChange(bindings.filter((_, idx) => idx !== i));
  const addRow = () =>
    onChange([
      ...bindings,
      { token: "", label: "", type: "text", source: "manual" } as Binding,
    ]);

  return (
    <div className="border rounded">
      <table className="w-full text-sm">
        <thead className="bg-muted">
          <tr>
            <th className="text-left p-2">Token</th>
            <th className="text-left p-2">Label</th>
            <th className="text-left p-2">Type</th>
            <th className="text-left p-2">Source</th>
            <th className="text-left p-2">Default</th>
            <th className="text-left p-2">Required</th>
            <th className="p-2 w-8"></th>
          </tr>
        </thead>
        <tbody>
          {bindings.map((b, i) => (
            <tr key={i} className="border-t">
              <td className="p-2"><input className="w-full border rounded px-1 py-0.5" value={b.token} disabled={readOnly} onChange={(e) => updateRow(i, { token: e.target.value })} /></td>
              <td className="p-2"><input className="w-full border rounded px-1 py-0.5" value={b.label} disabled={readOnly} onChange={(e) => updateRow(i, { label: e.target.value })} /></td>
              <td className="p-2">
                <select className="border rounded px-1 py-0.5" value={b.type} disabled={readOnly} onChange={(e) => updateRow(i, { type: e.target.value as BindingType })}>
                  {TYPE_OPTS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </td>
              <td className="p-2">
                <select className="border rounded px-1 py-0.5" value={b.source} disabled={readOnly} onChange={(e) => updateRow(i, { source: e.target.value as BindingSource })}>
                  {SOURCE_OPTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </td>
              <td className="p-2"><input className="w-full border rounded px-1 py-0.5" value={b.default ?? ""} disabled={readOnly} onChange={(e) => updateRow(i, { default: e.target.value || undefined })} /></td>
              <td className="p-2 text-center"><input type="checkbox" checked={!!b.required} disabled={readOnly} onChange={(e) => updateRow(i, { required: e.target.checked })} /></td>
              <td className="p-2 text-right">{!readOnly && <button type="button" className="text-red-600" onClick={() => removeRow(i)} aria-label="Remove">×</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!readOnly && (
        <div className="p-2 border-t">
          <button type="button" className="text-sm underline" onClick={addRow}>+ Add binding</button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add components/admin/shareCards/TemplateFieldsEditor.tsx components/admin/shareCards/BindingEditor.tsx
git commit -m "feat(share-cards): TemplateFieldsEditor + BindingEditor"
```

---

### Task 25: NominationPicker

**Files:**
- Create: `components/admin/shareCards/NominationPicker.tsx`

This component mirrors the existing two-input picker in `components/admin/PodcastNominationsTool.tsx:80-198`:
- Podcast search → `/api/v2/podcasts?search=<q>&limit=10` (debounced 300ms, minimum 2 chars)
- Speaker search → `/api/v2/profiles/search?name=<q>` (or `?x_handle=@<handle>` when the query starts with `@`)
Both endpoints already exist and are admin-callable.

- [ ] **Step 1: Read the existing picker as the reference**

Run: `sed -n '80,200p' components/admin/PodcastNominationsTool.tsx`

Expected: read the two debounced-fetch + popover-state blocks. Reuse the shape; we don't need the Radix popover wrapping (a simple list dropdown is fine for v1).

- [ ] **Step 2: Write the picker**

Create `components/admin/shareCards/NominationPicker.tsx`:

```tsx
"use client";

import React, { useEffect, useState } from "react";

export interface NominationOption {
  /** Podcast UUID — needed by /api/v2/podcast-nomination-votes/nominations and other v2 endpoints. */
  podcastId: string;
  podcastSlug: string;
  xHandle: string;
  guestName: string;
  podcastName: string;
  guestImageUrl?: string;
  podcastImageUrl?: string;
}

interface PodcastSuggestion { id: string; slug: string; name: string; image_url: string | null }
interface SpeakerSuggestion { id: string; first_name: string | null; last_name: string | null; x_handle: string; image_url: string | null }

interface Props {
  needsGuest: boolean;
  needsPodcast: boolean;
  onPick: (opt: NominationOption | null) => void;
  initial?: NominationOption | null;
}

function useDebouncedFetch<T>(query: string, fetcher: (q: string) => Promise<T[]>): { results: T[]; loading: boolean } {
  const [results, setResults] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!query || query.length < 2) { setResults([]); return; }
    const timer = setTimeout(async () => {
      setLoading(true);
      try { setResults(await fetcher(query)); } finally { setLoading(false); }
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  return { results, loading };
}

async function fetchPodcasts(q: string): Promise<PodcastSuggestion[]> {
  const r = await fetch(`/api/v2/podcasts?search=${encodeURIComponent(q)}&limit=10`);
  const body = await r.json();
  return (body?.data?.podcasts ?? []) as PodcastSuggestion[];
}

async function fetchSpeakers(q: string): Promise<SpeakerSuggestion[]> {
  const params = new URLSearchParams();
  if (q.startsWith("@")) params.append("x_handle", q);
  else params.append("name", q);
  const r = await fetch(`/api/v2/profiles/search?${params.toString()}`);
  const body = await r.json();
  return (body?.data ?? []).filter((p: SpeakerSuggestion) => !!p.x_handle);
}

export function NominationPicker({ needsGuest, needsPodcast, onPick, initial }: Props) {
  const [podcast, setPodcast] = useState<PodcastSuggestion | null>(initial ? { id: initial.podcastId, slug: initial.podcastSlug, name: initial.podcastName, image_url: initial.podcastImageUrl ?? null } : null);
  const [speaker, setSpeaker] = useState<SpeakerSuggestion | null>(initial && needsGuest ? { id: "", first_name: initial.guestName.split(" ")[0], last_name: initial.guestName.split(" ").slice(1).join(" "), x_handle: `@${initial.xHandle}`, image_url: initial.guestImageUrl ?? null } : null);
  const [podQ, setPodQ] = useState("");
  const [spkQ, setSpkQ] = useState("");
  const { results: podResults } = useDebouncedFetch<PodcastSuggestion>(podQ, fetchPodcasts);
  const { results: spkResults } = useDebouncedFetch<SpeakerSuggestion>(spkQ, fetchSpeakers);

  useEffect(() => {
    if (needsPodcast && !podcast) return onPick(null);
    if (needsGuest && !speaker) return onPick(null);
    const guestName = speaker ? [speaker.first_name, speaker.last_name].filter(Boolean).join(" ") : "";
    onPick({
      podcastId: podcast?.id ?? "",
      podcastSlug: podcast?.slug ?? "",
      xHandle: speaker ? speaker.x_handle.replace(/^@/, "").toLowerCase() : "",
      guestName,
      podcastName: podcast?.name ?? "",
      guestImageUrl: speaker?.image_url ?? undefined,
      podcastImageUrl: podcast?.image_url ?? undefined,
    });
  }, [podcast?.slug, speaker?.x_handle, needsPodcast, needsGuest]);

  if (!needsGuest && !needsPodcast) {
    return <p className="text-xs text-muted-foreground">This template needs no nomination data.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {needsPodcast && (
        <div>
          <label className="text-xs font-medium">Podcast</label>
          {podcast ? (
            <div className="flex items-center gap-2 mt-1 border rounded p-2">
              {podcast.image_url && <img src={podcast.image_url} alt="" className="h-8 w-8 rounded" />}
              <span className="text-sm flex-1">{podcast.name}</span>
              <button type="button" className="text-xs underline" onClick={() => { setPodcast(null); setPodQ(""); }}>change</button>
            </div>
          ) : (
            <>
              <input type="text" className="block w-full border rounded px-2 py-1 mt-1 text-sm" placeholder="Type to search podcasts…" value={podQ} onChange={(e) => setPodQ(e.target.value)} />
              {podResults.length > 0 && (
                <ul className="border rounded mt-1 max-h-64 overflow-auto">
                  {podResults.map((p) => (
                    <li key={p.id}><button type="button" className="w-full text-left px-2 py-1 text-sm hover:bg-muted" onClick={() => { setPodcast(p); setPodQ(""); }}>{p.name}</button></li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      {needsGuest && (
        <div>
          <label className="text-xs font-medium">Speaker</label>
          {speaker ? (
            <div className="flex items-center gap-2 mt-1 border rounded p-2">
              {speaker.image_url && <img src={speaker.image_url} alt="" className="h-8 w-8 rounded-full" />}
              <span className="text-sm flex-1">{[speaker.first_name, speaker.last_name].filter(Boolean).join(" ")} <span className="text-muted-foreground">{speaker.x_handle}</span></span>
              <button type="button" className="text-xs underline" onClick={() => { setSpeaker(null); setSpkQ(""); }}>change</button>
            </div>
          ) : (
            <>
              <input type="text" className="block w-full border rounded px-2 py-1 mt-1 text-sm" placeholder="Type @handle or name…" value={spkQ} onChange={(e) => setSpkQ(e.target.value)} />
              {spkResults.length > 0 && (
                <ul className="border rounded mt-1 max-h-64 overflow-auto">
                  {spkResults.map((s) => (
                    <li key={s.id}><button type="button" className="w-full text-left px-2 py-1 text-sm hover:bg-muted" onClick={() => { setSpeaker(s); setSpkQ(""); }}>{[s.first_name, s.last_name].filter(Boolean).join(" ")} <span className="text-muted-foreground">{s.x_handle}</span></button></li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add components/admin/shareCards/NominationPicker.tsx
git commit -m "feat(share-cards): NominationPicker — reuses /podcasts + /profiles/search per PodcastNominationsTool"
```

---

### Task 26: UploadTemplateModal

**Files:**
- Create: `components/admin/shareCards/UploadTemplateModal.tsx`

- [ ] **Step 1: Write the modal**

Create `components/admin/shareCards/UploadTemplateModal.tsx`:

```tsx
"use client";

import React, { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BindingEditor } from "./BindingEditor";
import { ShareCardLivePreview, type ShareCardLivePreviewHandle } from "./ShareCardLivePreview";
import type { Binding, ParseResult, ShareCardTemplate } from "@/lib/admin-share-cards/types";
import { parseHtml, createTemplate, uploadThumbnail } from "./useShareCardTemplates";

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (t: ShareCardTemplate) => void;
}

type Step = "file" | "review" | "generating-thumbnail";

export function UploadTemplateModal({ open, onClose, onCreated }: Props) {
  const [step, setStep] = useState<Step>("file");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [needsGuest, setNeedsGuest] = useState(true);
  const [needsPodcast, setNeedsPodcast] = useState(true);
  const [isPublic, setIsPublic] = useState(false);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [bindings, setBindings] = useState<Binding[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTemplate, setCreatedTemplate] = useState<ShareCardTemplate | null>(null);
  const previewRef = useRef<ShareCardLivePreviewHandle>(null);

  const reset = () => {
    setStep("file"); setName(""); setDescription("");
    setNeedsGuest(true); setNeedsPodcast(true); setIsPublic(false);
    setParseResult(null); setBindings([]); setError(null);
    setCreatedTemplate(null);
  };

  const handleFile = async (file: File) => {
    setBusy(true); setError(null);
    try {
      const result = await parseHtml(file);
      setParseResult(result);
      setBindings(result.bindings);
      setStep("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    if (!parseResult) return;
    setBusy(true); setError(null);
    try {
      const created = await createTemplate({
        name,
        description: description || null,
        html: parseResult.sanitizedHtml,
        bindings,
        needsPodcast,
        needsGuest,
        isPublic,
      });
      // Hand the row to the parent now; close happens after thumbnail completes.
      onCreated(created);
      setCreatedTemplate(created);
      setStep("generating-thumbnail");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  // Default props used to render the thumbnail — binding defaults, with
  // sensible placeholders when no default was provided.
  const thumbnailProps: Record<string, unknown> = {};
  if (createdTemplate) {
    for (const b of createdTemplate.bindings) {
      if (b.default != null) thumbnailProps[b.token] = b.default;
      else if (b.type === "number") thumbnailProps[b.token] = 0;
      else thumbnailProps[b.token] = "";
    }
  }

  const handlePreviewReady = async () => {
    if (!createdTemplate) return;
    try {
      const result = await previewRef.current?.capture({ format: "png", pixelRatio: 1 });
      if (result) await uploadThumbnail(createdTemplate.id, result.blob);
    } catch (e) {
      // Non-fatal — the template exists, the thumbnail can be regenerated from the detail page.
      console.warn("[share-cards] Thumbnail generation failed:", e);
    } finally {
      reset();
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle>Upload share card template</DialogTitle></DialogHeader>
        {step === "file" && (
          <div className="flex flex-col gap-3">
            <label className="text-sm">Template name <input className="block w-full border rounded px-2 py-1 mt-1" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="text-sm">Description <textarea className="block w-full border rounded px-2 py-1 mt-1" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
            <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={needsGuest} onChange={(e) => setNeedsGuest(e.target.checked)} /> Needs a guest</label>
            <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={needsPodcast} onChange={(e) => setNeedsPodcast(e.target.checked)} /> Needs a podcast</label>
            <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> Make public on web</label>
            <input type="file" accept=".html" onChange={(e) => { const f = e.target.files?.[0]; if (f && name.trim()) handleFile(f); }} disabled={busy || !name.trim()} />
            {!name.trim() && <p className="text-xs text-muted-foreground">Enter a name before picking a file.</p>}
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        )}
        {step === "review" && parseResult && (
          <div className="flex flex-col gap-3">
            {parseResult.warnings.map((w, i) => <p key={i} className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">{w}</p>)}
            <p className="text-sm">Detected {bindings.length} binding{bindings.length === 1 ? "" : "s"}. Review and adjust before saving.</p>
            <BindingEditor bindings={bindings} onChange={setBindings} />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-between mt-2">
              <Button variant="outline" onClick={() => setStep("file")}>← Back</Button>
              <Button onClick={handleCreate} disabled={busy}>{busy ? "Saving…" : "Save template →"}</Button>
            </div>
          </div>
        )}
        {step === "generating-thumbnail" && createdTemplate && (
          <div className="flex flex-col gap-2">
            <p className="text-sm">Generating thumbnail…</p>
            {/* Hidden offscreen preview drives the capture pipeline. */}
            <div style={{ position: "absolute", left: -10000, top: 0, width: 1200, height: 630, pointerEvents: "none" }}>
              <ShareCardLivePreview ref={previewRef} template={createdTemplate} props={thumbnailProps} onReady={handlePreviewReady} />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/admin/shareCards/UploadTemplateModal.tsx
git commit -m "feat(share-cards): UploadTemplateModal — two-step parse → review → create"
```

---

### Task 27: Gallery, Template detail, Render pages (components)

**Files:**
- Create: `components/admin/shareCards/ShareCardGalleryPage.tsx`
- Create: `components/admin/shareCards/ShareCardTemplatePage.tsx`
- Create: `components/admin/shareCards/ShareCardRenderPage.tsx`
- Create: `components/admin/shareCards/ShareCardPanel.tsx`

- [ ] **Step 1: Write ShareCardGalleryPage**

Create `components/admin/shareCards/ShareCardGalleryPage.tsx`:

```tsx
"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useShareCardTemplates, archiveTemplate, restoreTemplate, deleteTemplate } from "./useShareCardTemplates";
import { UploadTemplateModal } from "./UploadTemplateModal";
import type { ShareCardTemplate } from "@/lib/admin-share-cards/types";

function TemplateCard({ t, onArchive, onRestore, onDelete, isArchivedView }: { t: ShareCardTemplate; onArchive: (id: string) => void; onRestore: (id: string) => void; onDelete: (id: string) => void; isArchivedView: boolean }) {
  return (
    <div className="border rounded overflow-hidden bg-card">
      <div style={{ aspectRatio: "1200 / 630", background: "#0b0a10" }} className="relative">
        {t.thumbnailUrl ? <img src={t.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">No thumbnail yet</div>}
      </div>
      <div className="p-3 flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <strong className="text-sm">{t.name}</strong>
          {t.isPublic && <span className="text-[10px] uppercase bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">Public</span>}
          <span className="text-[10px] uppercase bg-muted px-1.5 py-0.5 rounded">{t.needsGuest && t.needsPodcast ? "Guest+Podcast" : t.needsPodcast ? "Podcast" : "Guest"}</span>
        </div>
        <div className="flex gap-2 mt-1">
          {!isArchivedView && <Link href={`/admin/share-cards/${t.id}/render`}><Button size="sm">Use</Button></Link>}
          <Link href={`/admin/share-cards/${t.id}`}><Button size="sm" variant="outline">Details</Button></Link>
          {!isArchivedView && <Button size="sm" variant="ghost" onClick={() => onArchive(t.id)}>Archive</Button>}
          {isArchivedView && (
            <>
              <Button size="sm" variant="outline" onClick={() => onRestore(t.id)}>Restore</Button>
              <Button size="sm" variant="destructive" onClick={() => { const sure = prompt(`Type "${t.name}" to permanently delete this template.`); if (sure === t.name) onDelete(t.id); }}>Delete</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function ShareCardGalleryPage() {
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [search, setSearch] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const { data: templates = [], mutate: refresh } = useShareCardTemplates(tab === "archived");

  const filtered = search ? templates.filter((t) => `${t.name} ${t.description ?? ""}`.toLowerCase().includes(search.toLowerCase())) : templates;

  return (
    <div className="p-6 max-w-6xl mx-auto flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Share cards</h1>
        <Button onClick={() => setUploadOpen(true)}>+ Upload template</Button>
      </div>
      <div className="flex items-center gap-2">
        <button className={`text-sm px-3 py-1 rounded ${tab === "active" ? "bg-foreground text-background" : "border"}`} onClick={() => setTab("active")}>Active</button>
        <button className={`text-sm px-3 py-1 rounded ${tab === "archived" ? "bg-foreground text-background" : "border"}`} onClick={() => setTab("archived")}>Archived</button>
        <input className="ml-auto border rounded px-2 py-1 text-sm" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {filtered.length === 0 ? (
        <div className="border rounded p-8 text-center text-muted-foreground">
          {tab === "active" ? "No templates yet — upload your first." : "No archived templates."}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((t) => (
            <TemplateCard
              key={t.id}
              t={t}
              isArchivedView={tab === "archived"}
              onArchive={async (id) => { await archiveTemplate(id); refresh(); }}
              onRestore={async (id) => { await restoreTemplate(id); refresh(); }}
              onDelete={async (id) => { await deleteTemplate(id); refresh(); }}
            />
          ))}
        </div>
      )}
      <UploadTemplateModal open={uploadOpen} onClose={() => setUploadOpen(false)} onCreated={() => refresh()} />
    </div>
  );
}
```

- [ ] **Step 2: Write ShareCardTemplatePage**

Create `components/admin/shareCards/ShareCardTemplatePage.tsx`:

```tsx
"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ShareCardLivePreview, type ShareCardLivePreviewHandle } from "./ShareCardLivePreview";
import { BindingEditor } from "./BindingEditor";
import { useShareCardTemplate, patchTemplate, uploadThumbnail } from "./useShareCardTemplates";
import type { Binding } from "@/lib/admin-share-cards/types";

interface Props { id: string }

export function ShareCardTemplatePage({ id }: Props) {
  const { data: template, mutate } = useShareCardTemplate(id);
  const [editingBindings, setEditingBindings] = useState<Binding[] | null>(null);
  const [busy, setBusy] = useState(false);
  const previewRef = useRef<ShareCardLivePreviewHandle>(null);

  const defaultProps = useMemo(() => {
    if (!template) return {};
    const out: Record<string, unknown> = {};
    for (const b of template.bindings) if (b.default != null) out[b.token] = b.default;
    return out;
  }, [template]);

  if (!template) return <div className="p-6">Loading…</div>;

  const bindings = editingBindings ?? template.bindings;

  const saveBindings = async () => {
    if (!editingBindings) return;
    setBusy(true);
    try {
      await patchTemplate(id, { bindings: editingBindings });
      setEditingBindings(null);
      await mutate();
    } finally { setBusy(false); }
  };

  const regenThumb = async () => {
    setBusy(true);
    try {
      const result = await previewRef.current?.capture({ format: "png", pixelRatio: 1 });
      if (result) await uploadThumbnail(id, result.blob);
      await mutate();
    } finally { setBusy(false); }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Link href="/admin/share-cards" className="text-sm underline">← Back to gallery</Link>
      </div>
      <h1 className="text-xl font-semibold">{template.name}</h1>
      <p className="text-xs text-muted-foreground">
        {template.isPublic ? "Public · " : ""}{template.needsGuest && template.needsPodcast ? "Needs guest + podcast" : template.needsPodcast ? "Podcast only" : "Guest only"} · {template.bindings.length} bindings · Updated {new Date(template.updatedAt).toLocaleString()}
      </p>
      <div className="border rounded overflow-hidden">
        <ShareCardLivePreview ref={previewRef} template={template} props={defaultProps} />
      </div>
      <div className="flex gap-2">
        <Link href={`/admin/share-cards/${id}/render`}><Button>Use this template →</Button></Link>
        <Button variant="outline" onClick={regenThumb} disabled={busy}>{busy ? "Working…" : "Regenerate thumbnail"}</Button>
      </div>
      <section>
        <h2 className="font-semibold text-sm mb-2">Bindings</h2>
        <BindingEditor bindings={bindings} readOnly={editingBindings == null} onChange={setEditingBindings} />
        <div className="mt-2 flex gap-2">
          {editingBindings == null ? (
            <Button size="sm" variant="outline" onClick={() => setEditingBindings(template.bindings)}>Edit bindings</Button>
          ) : (
            <>
              <Button size="sm" onClick={saveBindings} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditingBindings(null)}>Cancel</Button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
```

- [ ] **Step 3: Write ShareCardRenderPage**

Create `components/admin/shareCards/ShareCardRenderPage.tsx`:

```tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ShareCardLivePreview, type ShareCardLivePreviewHandle } from "./ShareCardLivePreview";
import { TemplateFieldsEditor } from "./TemplateFieldsEditor";
import { NominationPicker, type NominationOption } from "./NominationPicker";
import { useShareCardTemplate } from "./useShareCardTemplates";
import { downloadBlob } from "@/lib/admin-share-cards/capture";

interface Props { id: string }

/**
 * Load the nomination context (votes, fan avatars) from the existing v2 endpoint
 * used by PodcastNominationsTool. Identifiers/names/images come from the picker;
 * this call only fills in the *aggregate* fields.
 *
 * The RPC shape: nominations[].votes[].voter (per interfaces/podcast.ts:154-200).
 * We ask for include_votes + include_votes_voter + limit_votes=5 to pull the
 * top 5 voter avatars in one round trip.
 */
async function fetchContextFromApi(podcastId: string, formattedHandle: string): Promise<{ voteCount: number; fanAvatarUrls: string[] }> {
  const params = new URLSearchParams({
    podcast_id: podcastId,
    x_handle: formattedHandle,
    group_by_podcast: "true",
    group_by_x_handle: "true",
    group_by_voter: "false",
    limit_nominations: "1",
    limit_votes: "5",
    include_podcast: "false",
    include_nominee: "false",
    include_voter: "false",
    include_votes: "true",
    include_votes_voter: "true",
    include_votes_podcast: "false",
    include_votes_nominee: "false",
  });
  const r = await fetch(`/api/v2/podcast-nomination-votes/nominations?${params.toString()}`);
  const body = await r.json();
  const nom = body?.data?.nominations?.[0];
  if (!nom) return { voteCount: 0, fanAvatarUrls: [] };
  const fans = (nom.votes ?? [])
    .slice(0, 5)
    .map((v: { voter?: { image_url?: string | null } }) => v.voter?.image_url)
    .filter((u: string | null | undefined): u is string => typeof u === "string");
  return { voteCount: nom.votes_count ?? 0, fanAvatarUrls: fans };
}

export function ShareCardRenderPage({ id }: Props) {
  const { data: template } = useShareCardTemplate(id);
  const [nom, setNom] = useState<NominationOption | null>(null);
  const [props, setProps] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const previewRef = useRef<ShareCardLivePreviewHandle>(null);

  // Seed defaults whenever the template changes
  const defaultProps = useMemo(() => {
    if (!template) return {};
    const out: Record<string, unknown> = {};
    for (const b of template.bindings) if (b.default != null) out[b.token] = b.default;
    return out;
  }, [template]);

  useEffect(() => setProps(defaultProps), [defaultProps]);

  // When a nomination is picked, autofill nomination-sourced fields
  useEffect(() => {
    if (!template || !nom || !nom.podcastId) return;
    (async () => {
      const next: Record<string, unknown> = { ...props };
      // Direct fields from the picker selection
      next.guestName = nom.guestName;
      next.podcastName = nom.podcastName;
      next.podcastSlug = nom.podcastSlug;
      next.xHandle = nom.xHandle;
      if (nom.guestImageUrl) next.guestImageUrl = nom.guestImageUrl;
      if (nom.podcastImageUrl) next.podcastImageUrl = nom.podcastImageUrl;
      // Aggregate fields (votes + fan avatars) — only fetch when the template uses them
      if (nom.xHandle && template.bindings.some((b) => b.source === "nomination" && (b.token === "voteCount" || b.token.startsWith("fanAvatar")))) {
        const ctx = await fetchContextFromApi(nom.podcastId, `@${nom.xHandle}`);
        next.voteCount = ctx.voteCount;
        for (let i = 0; i < 5; i++) next[`fanAvatar${i}`] = ctx.fanAvatarUrls[i] ?? "";
      }
      setProps(next);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nom?.podcastId, nom?.xHandle, template?.id]);

  if (!template) return <div className="p-6">Loading…</div>;

  const download = async (pixelRatio: 1 | 2, format: "png" | "jpeg") => {
    setBusy(true);
    try {
      const result = await previewRef.current?.capture({ format, pixelRatio });
      if (result) {
        const ext = format === "jpeg" ? "jpg" : "png";
        const handlePart = (props.xHandle as string | undefined) ?? "preview";
        const slugPart = (props.podcastSlug as string | undefined) ?? template.id;
        downloadBlob(result.blob, `${template.name.replace(/[^a-z0-9]+/gi, "-")}-${slugPart}-${handlePart}@${pixelRatio}x.${ext}`);
      }
    } finally { setBusy(false); }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto flex flex-col gap-4">
      <Link href={`/admin/share-cards/${id}`} className="text-sm underline">← Back to template</Link>
      <h1 className="text-xl font-semibold">{template.name}</h1>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">1. Pick nomination</h2>
        <NominationPicker needsGuest={template.needsGuest} needsPodcast={template.needsPodcast} onPick={setNom} initial={nom} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">2. Tweak fields</h2>
        <TemplateFieldsEditor bindings={template.bindings} values={props} onChange={setProps} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">3. Preview + download</h2>
        <div className="border rounded overflow-hidden">
          <ShareCardLivePreview ref={previewRef} template={template} props={props} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => download(1, "png")} disabled={busy}>{busy ? "Working…" : "PNG 1200×630"}</Button>
          <Button variant="outline" onClick={() => download(2, "png")} disabled={busy}>PNG 2400×1260 (retina)</Button>
          <Button variant="outline" onClick={() => download(1, "jpeg")} disabled={busy}>JPEG</Button>
          <Button variant="ghost" onClick={() => setProps(defaultProps)}>Reset to defaults</Button>
          <Button variant="ghost" onClick={() => { navigator.clipboard.writeText(JSON.stringify(props, null, 2)); }}>Copy props as JSON</Button>
        </div>
      </section>
    </div>
  );
}
```

- [ ] **Step 4: Write the ShareCardPanel drop-in skeleton**

Create `components/admin/shareCards/ShareCardPanel.tsx`:

```tsx
"use client";

import React from "react";
import Link from "next/link";
import { useShareCardTemplates } from "./useShareCardTemplates";
import type { ShareCardTemplate } from "@/lib/admin-share-cards/types";

interface Props {
  /** Pre-filled nomination identifiers, used to launch render flow without picker. */
  context?: { podcastSlug?: string; xHandle?: string };
  /** Filter templates shown in the panel. */
  filter?: (t: ShareCardTemplate) => boolean;
  /** Max thumbnails in the panel row. */
  limit?: number;
}

export function ShareCardPanel({ context, filter, limit = 4 }: Props) {
  const { data: templates = [] } = useShareCardTemplates(false);
  const list = (filter ? templates.filter(filter) : templates).slice(0, limit);

  const linkFor = (t: ShareCardTemplate) => {
    const params = new URLSearchParams();
    if (context?.podcastSlug) params.set("podcastSlug", context.podcastSlug);
    if (context?.xHandle) params.set("xHandle", context.xHandle);
    const qs = params.toString();
    return `/admin/share-cards/${t.id}/render${qs ? `?${qs}` : ""}`;
  };

  if (list.length === 0) {
    return <div className="border rounded p-3 text-xs text-muted-foreground">No share card templates available.</div>;
  }

  return (
    <div className="border rounded p-3 flex flex-col gap-2">
      <strong className="text-xs uppercase tracking-wide">Share cards</strong>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {list.map((t) => (
          <Link key={t.id} href={linkFor(t)} className="block group">
            <div style={{ aspectRatio: "1200 / 630", background: "#0b0a10" }} className="rounded overflow-hidden">
              {t.thumbnailUrl && <img src={t.thumbnailUrl} alt="" className="w-full h-full object-cover" />}
            </div>
            <div className="text-xs mt-1 group-hover:underline">{t.name}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Commit**

```bash
git add components/admin/shareCards/ShareCardGalleryPage.tsx components/admin/shareCards/ShareCardTemplatePage.tsx components/admin/shareCards/ShareCardRenderPage.tsx components/admin/shareCards/ShareCardPanel.tsx
git commit -m "feat(share-cards): gallery + template detail + render/download + Panel drop-in"
```

---

## Phase F — Pages

### Task 28: Routes

**Files:**
- Create: `pages/admin/share-cards/index.tsx`
- Create: `pages/admin/share-cards/[id]/index.tsx`
- Create: `pages/admin/share-cards/[id]/render.tsx`

- [ ] **Step 1: Create the three thin route wrappers**

Create `pages/admin/share-cards/index.tsx`:

```tsx
import AdminProtectedPage from "@/components/auth/AdminProtectedPage";
import { ShareCardGalleryPage } from "@/components/admin/shareCards/ShareCardGalleryPage";

export default function Page() {
  return (
    <AdminProtectedPage>
      <ShareCardGalleryPage />
    </AdminProtectedPage>
  );
}
```

Create `pages/admin/share-cards/[id]/index.tsx`:

```tsx
import { useRouter } from "next/router";
import AdminProtectedPage from "@/components/auth/AdminProtectedPage";
import { ShareCardTemplatePage } from "@/components/admin/shareCards/ShareCardTemplatePage";

export default function Page() {
  const { query } = useRouter();
  const id = typeof query.id === "string" ? query.id : null;
  return (
    <AdminProtectedPage>
      {id ? <ShareCardTemplatePage id={id} /> : null}
    </AdminProtectedPage>
  );
}
```

Create `pages/admin/share-cards/[id]/render.tsx`:

```tsx
import { useRouter } from "next/router";
import AdminProtectedPage from "@/components/auth/AdminProtectedPage";
import { ShareCardRenderPage } from "@/components/admin/shareCards/ShareCardRenderPage";

export default function Page() {
  const { query } = useRouter();
  const id = typeof query.id === "string" ? query.id : null;
  return (
    <AdminProtectedPage>
      {id ? <ShareCardRenderPage id={id} /> : null}
    </AdminProtectedPage>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add pages/admin/share-cards/index.tsx pages/admin/share-cards/[id]/index.tsx pages/admin/share-cards/[id]/render.tsx
git commit -m "feat(share-cards): pages — /admin/share-cards index / [id] / render"
```

---

## Phase G — Docs + scripts

### Task 29: Designer authoring guide

**Files:**
- Create: `docs/features/share-cards/template-authoring.md`

- [ ] **Step 1: Write the guide**

Create `docs/features/share-cards/template-authoring.md`:

```markdown
# Authoring share card templates for dLogos

Drop-in HTML cards rendered at exactly 1200×630px. Admin uploads via /admin/share-cards.

## Rules

1. **Canvas:** 1200×630px exactly. No scrollbars, no overflow.
2. **Self-contained:** one `.html` file. Inline `<style>` is fine; no `<script>`; no external stylesheets.
3. **Images:** absolute `https://` URLs or `data:` URIs. The system rewrites remote URLs through the image proxy at upload time.
4. **Fonts:** absolute `https://dlogos.xyz/fonts/...` URLs, or inline as `data:` URIs in `@font-face`.

## Tokens

Anywhere data should swap in:

| Syntax | Use |
|---|---|
| `{{guestName}}` | Escaped text in any text node. |
| `{{{customTitleHtml}}}` | Raw HTML — rare, opt-in via `data-bind-type="html"`. |
| `<img data-bind="podcastImageUrl" src="placeholder.png" />` | `src` swapped at render. |
| `<div data-bind-style="accentColor:background-color" />` | CSS property swapped. |

## Designer hints (optional)

Encode binding metadata inside your HTML so the admin reviews instead of authoring:

| Attribute | Example |
|---|---|
| `data-bind-type` | `<span data-bind-type="number">{{voteCount}}</span>` |
| `data-bind-default` | `<span data-bind-default="Michael Saylor">{{guestName}}</span>` |
| `data-bind-label` | `<span data-bind-label="Topic">{{topic}}</span>` |
| `data-bind-required` | `<img data-bind="guestImageUrl" data-bind-required="true">` |
| `data-bind-max` | `<span data-bind-max="80">{{tagline}}</span>` |

## Reserved auto-fill tokens

The following token names auto-fill from a picked nomination — use these names where they fit:

```
guestName, guestImageUrl, podcastName, podcastImageUrl,
voteCount, podcastSlug, xHandle,
fanAvatar0, fanAvatar1, fanAvatar2, fanAvatar3, fanAvatar4
```

A 5-up fan avatar cluster: declare five `<img data-bind="fanAvatar0" />` ... `<img data-bind="fanAvatar4" />` elements. Missing indices substitute to empty string — hide via `:where([src=""]) { display: none }` if you prefer.

## Test locally

Open your `.html` file directly in a browser sized to exactly 1200×630 (use devtools device toolbar). Confirm fonts load and layout doesn't overflow. We capture what you see.

## What gets stripped at upload

- `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, `<input>`, `<textarea>`
- All `on*` event handlers
- `javascript:` URLs
- CSS `position: fixed`, `expression(...)`, `-moz-binding`, `behavior:`, `@import` to non-http(s)

If your card uses any of these intentionally, it won't survive upload.
```

- [ ] **Step 2: Commit**

```bash
git add docs/features/share-cards/template-authoring.md
git commit -m "docs(share-cards): designer authoring guide"
```

---

### Task 30: Unpack-bundle script

**Files:**
- Create: `scripts/share-cards/unpack-bundle.mjs`

- [ ] **Step 1: Write the script**

Create `scripts/share-cards/unpack-bundle.mjs`:

```js
#!/usr/bin/env node
/**
 * Unpack a Hyperframes-bundled gallery HTML (with __bundler/manifest +
 * __bundler/template script tags) into individual standalone HTML files,
 * one per top-level <section data-card>.
 *
 * Usage:
 *   node scripts/share-cards/unpack-bundle.mjs path/to/gallery.html
 *
 * Output: scripts/share-cards/out/<slug>.html — each fully standalone
 * (base64 assets inlined as data: URIs, no bundler runtime).
 */
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { parseHTML } from "linkedom";

if (process.argv.length < 3) {
  console.error("Usage: unpack-bundle.mjs <bundle.html>");
  process.exit(2);
}

const src = path.resolve(process.argv[2]);
const outDir = path.resolve("scripts/share-cards/out");
await fs.mkdir(outDir, { recursive: true });

const raw = await fs.readFile(src, "utf8");
const { document } = parseHTML(raw);

const manifestEl = document.querySelector('script[type="__bundler/manifest"]');
const templateEl = document.querySelector('script[type="__bundler/template"]');
if (!manifestEl || !templateEl) {
  console.error("Not a Hyperframes bundle — missing manifest/template tags.");
  process.exit(1);
}

const manifest = JSON.parse(manifestEl.textContent || "{}");
const templateJson = JSON.parse(templateEl.textContent || "{}");

const blobByUuid = new Map();
for (const [uuid, entry] of Object.entries(manifest)) {
  let bytes = Buffer.from(entry.data, "base64");
  if (entry.compressed) bytes = zlib.gunzipSync(bytes);
  const mime = entry.mime || "application/octet-stream";
  blobByUuid.set(uuid, `data:${mime};base64,${bytes.toString("base64")}`);
}

const templateHtml = typeof templateJson === "string" ? templateJson : templateJson.html;
const { document: tdoc } = parseHTML(templateHtml);

// Replace any reference to a uuid in src/href/url() with the data URI.
function rewrite(node) {
  if (node.nodeType !== 1) return;
  for (const attr of ["src", "href"]) {
    const v = node.getAttribute?.(attr);
    if (v && blobByUuid.has(v)) node.setAttribute(attr, blobByUuid.get(v));
  }
  // style="background:url(uuid)"
  const style = node.getAttribute?.("style");
  if (style) {
    const replaced = style.replace(/url\(['"]?([^'")]+)['"]?\)/g, (_m, u) => blobByUuid.has(u) ? `url(${blobByUuid.get(u)})` : `url(${u})`);
    if (replaced !== style) node.setAttribute("style", replaced);
  }
  for (const child of node.children ?? []) rewrite(child);
}
rewrite(tdoc.documentElement);

// Inline <style> blocks: substitute url(uuid) inside CSS text as well
tdoc.querySelectorAll("style").forEach((el) => {
  el.textContent = (el.textContent ?? "").replace(/url\(['"]?([^'")]+)['"]?\)/g, (_m, u) => blobByUuid.has(u) ? `url(${blobByUuid.get(u)})` : `url(${u})`);
});

// Split by top-level <section data-card>
const cards = tdoc.querySelectorAll("section[data-card], section[data-share-card]");
if (cards.length === 0) {
  // Fallback — emit one file with the whole template
  await fs.writeFile(path.join(outDir, "gallery.html"), tdoc.toString());
  console.log(`Wrote 1 file (no <section data-card> markers found): ${outDir}/gallery.html`);
  process.exit(0);
}

let count = 0;
for (const section of cards) {
  const slug = (section.getAttribute("data-card") || section.getAttribute("data-share-card") || `card-${++count}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const styles = Array.from(tdoc.querySelectorAll("style")).map((s) => s.outerHTML).join("\n");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${slug}</title>${styles}</head><body>${section.outerHTML}</body></html>`;
  await fs.writeFile(path.join(outDir, `${slug}.html`), html);
}
console.log(`Wrote ${cards.length} files to ${outDir}`);
```

- [ ] **Step 2: Make it executable**

Run: `chmod +x scripts/share-cards/unpack-bundle.mjs`

- [ ] **Step 3: Commit**

```bash
git add scripts/share-cards/unpack-bundle.mjs
git commit -m "feat(share-cards): unpack-bundle script — Hyperframes bundle → standalone HTMLs"
```

---

## Phase H — Smoke test

### Task 31: Manual smoke verification via Playwright

**Files:**
- (No new files — execution-time smoke verification)

- [ ] **Step 1: Start the dev server**

Run: `npm run dev` (or use the existing `dev-preview` launch config on port 3210 if convenient)

Expected: dev server reachable on `http://localhost:3100` (or 3210, depending on which config you use).

- [ ] **Step 2: Apply the migration locally**

Run: `npx supabase db push` against your local dev project (or apply the file manually via Supabase Studio if working against staging).

Expected: `share_card_templates` table exists.

- [ ] **Step 3: Run the unpack script against the gallery HTML**

Run:
```bash
node scripts/share-cards/unpack-bundle.mjs "$HOME/My Drive/Life/Organization/Inbox/Share Cards Gallery (1).html"
ls scripts/share-cards/out
```

Expected: one or more standalone HTML files in `scripts/share-cards/out/`. (If no `data-card` markers are present in the source, you'll get a single `gallery.html` — that's fine, you can still upload it to confirm the flow works.)

- [ ] **Step 4: Visit `/admin/share-cards`, sign in as an admin**

Confirm the gallery renders with empty state and "+ Upload template" enabled.

- [ ] **Step 5: Upload one of the unpacked HTMLs**

Click "+ Upload template" → fill name "Classic dark (smoke test)" → select the file → click Save in step 2.

Expected: gallery refreshes with the new card; thumbnail generates within a few seconds.

- [ ] **Step 6: Open the template detail page**

Confirm bindings list matches what's in the HTML; preview renders.

- [ ] **Step 7: Click "Use" → render flow**

Pick a nomination, edit a field, click "Download PNG 1200×630".

Expected: a 1200×630 PNG file downloads to your machine. Open it and confirm it visually matches the live preview.

- [ ] **Step 8: Archive then permanently delete the smoke-test template**

Confirm the archived tab shows it; delete (typed-name confirmation) removes it from both tabs and the thumbnail from Supabase Storage.

- [ ] **Step 9: Commit any incidental fixes uncovered during the smoke pass**

Use a single follow-up commit if needed:

```bash
git commit -m "fix(share-cards): smoke-test follow-ups"
```

(Skip this step if nothing needed fixing.)

---

## Notes for the executor

- **Skip per-task `tsc --noEmit`** per the repo convention (`feedback_skip_type_compile`). CI handles type-checking; one pass at the end is enough.
- **Sessions work in a worktree off latest develop** per the repo convention (`feedback_worktree_off_develop`). Set up via the `superpowers:using-git-worktrees` skill before starting Task 1.
- **No auto-push.** Each task commits locally; do not push to origin until the user asks.
- **Migrations apply via CI/CD on push to main** (`feedback_migrations_via_cicd`). Do not run `supabase db push` against the prod project manually.
- **NominationPicker reuses existing admin endpoints** (`/api/v2/podcasts?search`, `/api/v2/profiles/search`, `/api/v2/podcast-nomination-votes/nominations`) per the pattern in `components/admin/PodcastNominationsTool.tsx:80-260`. `NominationOption.podcastId` is carried through from the picker selection so the render page never needs a slug→id round trip.
- **What's not in this plan** (intentionally — separate PRs per the spec):
  - Seeding the 7 gallery templates as committed fixtures (PR 2)
  - Embedding `<ShareCardPanel>` into nomination/podcast admin detail pages (PR 3+)
  - Wiring `pages/og.tsx?templateId=<uuid>` for crawler-served OG images
  - Adding the Rally / Engage in-app template picker
  - Visual regression baselines
