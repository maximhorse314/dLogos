# Admin Share Cards — Design

**Status:** Draft (pending user review)
**Linear:** [BLD-2023 — Create new share templates](https://linear.app/dlogos/issue/BLD-2023/create-new-share-templates)
**Author:** Ankit + Claude
**Date:** 2026-05-21

## Revisions

- **2026-05-21 v2** — Code review pass (6 findings, all valid, all applied):
  1. Admin auth pattern corrected — `withApiSecurity` has no `requireAdmin`; spec now documents the canonical `requireAuth: true` + `isDLogosEmail` + `createBackendServiceRoleClient()` pattern from `pages/api/v2/admin/seeding-overview.ts`.
  2. `fanAvatarUrls` (array) replaced with individual `fanAvatar0`–`fanAvatar4` scalar tokens to fit the binding model; `html` binding documented as the escape hatch for variable-length collections.
  3. Remote-URL normalization step added (`normalizeRemoteUrls`) — static `<img src>`, `srcset`, and CSS `url()` get routed through `getProxiedImageUrl()` at write time, avoiding `html-to-image` canvas-taint failures.
  4. Template shape unified to flat camelCase (`template.needsPodcast`, `template.needsGuest`) — was inconsistent across sections.
  5. Upload flow inverted — Step 1 calls `/parse` (no DB write), Step 2 calls `/templates` (creates row). Closing the modal at any point leaves no orphan rows.
  6. Test runner corrected — repo uses Jest, not Vitest.

## Goal

Let admins upload HTML share-card templates, preview them with real nomination data dynamically swapped in, and download 1200×630 PNGs for distribution (X, decks, campaigns). Architected so the same templates can later expose to the public web, OG crawlers, and the in-app Rally / Engage share flow with no rework.

Replaces the v1 plan of porting cards by hand. Admin uploads HTML; the system parses tokens, generates bindings, sanitizes, stores, and renders.

## Out of scope (explicit)

- OG/crawler exposure (`pages/og.tsx` integration) — supported by the design via the `is_public` flag, not wired in v1.
- Rally / Engage in-app share picker integration — supported via `<ShareCardPanel>`, not wired in v1.
- Visual regression baselines.
- Audit log table — `created_by` + `updated_at` are sufficient.
- WYSIWYG point-and-click binding editor — list editor is sufficient.
- Multi-language / RTL templates.

## Context

The existing share-image system (`lib/share-templates`, `lib/canvas-share`, `pages/og.tsx`, `components/share/templates/GuestShareTemplate.tsx`) is built for end-user OG images cached in Supabase Storage. Templates are hard-coded React components, four fixed tones each, served through a chromedp Go service for crawlers and client canvas drawers for the Rally step.

The new system is a different shape: admins drop in new HTML cards on demand, the gallery grows over time, and the assets are downloaded rather than served. We build a parallel subsystem rather than overloading the existing one. Both systems share the same nomination data sources (RPCs, Supabase queries) but nothing else.

The Linear ticket attached 7 reference cards in a Hyperframes-bundled HTML gallery (`Share Cards Gallery.html`):

| # | Name | Distinct data |
|---|------|---------------|
| 1 | Classic dark — Speaker → Podcast | votes |
| 2 | Civic poster — ivory + gold | headline |
| 3 | Question card — editorial serif | question text, asker, upvotes |
| 4 | Stadium — milestone moment | day counter, pledged, signatures |
| 5 | Pledge counter — fund the episode | pledge total, goal, backer count, fan avatars |
| 6 | Submit a question — invitational | host, signatures, questions submitted |
| 7 | Vote counter — votes only | votes/goal, fan avatars |

Different data shapes per template confirm these are new *templates*, not new *tones*.

## Decisions made during brainstorming

| Question | Decision |
|---|---|
| Render target | Admin tool — preview + PNG download. No public OG, no Rally picker in v1. |
| Authoring approach | Runtime HTML upload → live DB-backed template (option A). |
| Data source | Pick nomination → auto-fill from `NominationContext`; per-template manual overrides. |
| Entry point | Both — `/admin/share-cards` standalone page **and** `<ShareCardPanel />` drop-in for admin detail views. |
| v1 scope | Infrastructure + 2–3 seed templates; remaining 4 ship iteratively. |
| Reusability for OG / Rally later | Keep templates pure, gate exposure via `is_public` flag. `pages/og.tsx` extension + Rally adapter are one-PR follow-ups. |
| Public web access | Same DB; public `GET` endpoints filter `is_public=true`; admin endpoints under `/api/v2/admin/share-cards/*`. |

## Architecture overview

```
lib/admin-share-cards/
  types.ts              Binding, Template, NominationContext, BindingType, BindingSource
  sanitize.ts           DOMPurify config + stripDangerousCss (CSS hardening)
  normalizeRemoteUrls.ts route remote img/CSS-url() through getProxiedImageUrl
  parseBindings.ts      DOM walk → infer bindings + read designer hints
  substitute.ts         html + bindings + props → substituted html (used client + server)
  buildZodSchema.ts     bindings[] → zod schema for prop validation
  fetchNominationContext.ts
                        slug + xHandle → NominationContext
  capture.ts            html-to-image wrapper, png/jpeg, 1× / 2× pixel ratio
components/admin/shareCards/
  ShareCardGalleryPage.tsx
  ShareCardLivePreview.tsx     reusable iframe-srcdoc renderer
  ShareCardTemplatePage.tsx    /admin/share-cards/[id]
  ShareCardRenderPage.tsx      /admin/share-cards/[id]/render
  ShareCardPanel.tsx           drop-in for nomination/podcast admin views
  UploadTemplateModal.tsx
  TemplateFieldsEditor.tsx     schema-driven form
  NominationPicker.tsx
pages/admin/share-cards/
  index.tsx
  [id]/index.tsx
  [id]/render.tsx
pages/api/v2/admin/share-cards/templates/
  index.ts              POST + GET (admin-scope, includes archived)
  [id]/index.ts         GET / PATCH / DELETE (DELETE requires archived)
  [id]/thumbnail.ts     POST PNG, store in Supabase Storage, PATCH thumbnail_path
  [id]/archive.ts       POST (soft delete)
  [id]/restore.ts       POST
pages/api/v2/share-cards/templates/
  index.ts              GET (public, is_public + non-archived only)
  [id]/index.ts         GET (public)
  [id]/render.ts        POST (public; validates props, returns substituted HTML)
supabase/migrations/
  <ts>_share_card_templates.sql
docs/
  share-card-template-authoring.md
scripts/share-cards/
  unpack-bundle.mjs     unpack Hyperframes-bundled gallery → individual standalone HTMLs
```

## Storage & binding model

### Table

```sql
create table share_card_templates (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  description     text,
  html            text not null,                 -- sanitized at write
  bindings        jsonb not null default '[]',
  thumbnail_path  text,                          -- seo-images/admin-share-cards/thumbs/<id>.png
  needs_podcast   boolean not null default true,
  needs_guest     boolean not null default true,
  is_public       boolean not null default false,
  created_by      uuid references profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz
);

create index share_card_templates_active_idx
  on share_card_templates(archived_at) where archived_at is null;
```

### Bindings

```ts
type BindingType = "text" | "number" | "image" | "html" | "color";
type BindingSource = "manual" | "nomination" | "podcast" | "computed";

interface Binding {
  token: string;
  label: string;
  type: BindingType;
  default?: string;
  source?: BindingSource;
  required?: boolean;
  maxLength?: number;
}
```

### Token convention (the designer-facing contract)

- `{{token}}` in any text node — escaped text substitution.
- `{{{token}}}` (triple-brace) — raw HTML, only honored when binding `type === "html"`. Value re-sanitized before insertion.
- `<img data-bind="token" src="placeholder" />` — `src` swapped at render.
- `<el data-bind-style="token:property" />` — sets `el.style[property]` to the bound value.
- Designer hints (optional, parser pre-fills the binding editor):
  - `data-bind-type="number|text|image|color|html"`
  - `data-bind-default="…"`
  - `data-bind-label="…"`
  - `data-bind-required="true"`
  - `data-bind-max="200"`

### Reserved auto-fill tokens

When the parser sees these token names, it sets `source: "nomination"` automatically — they auto-fill from a picked nomination, admin can still override per-render:

```
guestName, guestImageUrl, podcastName, podcastImageUrl,
voteCount, podcastSlug, xHandle,
fanAvatar0, fanAvatar1, fanAvatar2, fanAvatar3, fanAvatar4
```

Any other token name defaults to `source: "manual"`.

**Why individual `fanAvatarN` tokens, not a single `fanAvatarUrls` array?** The substitution model is intentionally scalar — every binding produces one string. A template that wants a 5-up avatar cluster declares five separate `<img data-bind="fanAvatar0" />` ... `<img data-bind="fanAvatar4" />` elements; each auto-fills from `NominationContext.fanAvatarUrls[N]`. Missing indices (nomination has only 3 voters) substitute to `""`, which the template can hide via CSS `:where([src=""]) { display: none }` or by absent-element styling. Templates with variable-length collections that don't fit this pattern can use a single `{{{collectionHtml}}}` (raw-HTML) binding where the system pre-renders the HTML block; the `html` binding type is the escape hatch.

### Soft delete

`archived_at` non-null hides the template from the active gallery. Admin can restore from the Archived tab. Hard `DELETE` requires `archived_at IS NOT NULL` (must archive first) + a typed-name confirmation in the UI.

### API shape vs DB shape

DB columns are snake_case (`needs_guest`, `needs_podcast`, `is_public`, `thumbnail_path`, `archived_at`, `created_at`). API endpoints return camelCase (`needsGuest`, `needsPodcast`, `isPublic`, `thumbnailUrl` resolved from `thumbnail_path`, etc.) — same pattern as the rest of the v2 API surface. A single mapper in `lib/admin-share-cards/types.ts` handles the conversion both directions.

## Upload + parse + sanitize pipeline

### Admin auth pattern (canonical)

Every admin endpoint follows the existing repo pattern (see `pages/api/v2/admin/seeding-overview.ts`):

```ts
const securityCheck = await withApiSecurity(req, res, {
  allowedMethods: [...],
  requireAuth: true,
  rateLimit: { maxRequests: 20, windowMs: 60_000 },
});
if (!securityCheck?.success) return;

// Manual admin gate — withApiSecurity has no requireAdmin flag
const userClient = createBackendSupabaseClient(req);
let adminEmail: string | undefined;
try {
  const { supabaseUserId, email } = await getDeepAuthUserIds(req);
  if (email) adminEmail = email;
  else if (supabaseUserId) {
    const { data } = await userClient.from("profiles")
      .select("email").eq("supabase_user_id", supabaseUserId).single();
    adminEmail = data?.email;
  }
} catch {
  return res.status(401).json(errorResponse("Authentication required"));
}
if (!adminEmail || !isDLogosEmail(adminEmail)) {
  return res.status(403).json(errorResponse("Admin access required"));
}

// Service-role client for the actual DB writes (bypasses RLS, safe because admin gate above)
const supabase = createBackendServiceRoleClient();
```

`createBackendSupabaseClient(req)` is user-scoped (anon-key + Bearer header). `createBackendServiceRoleClient()` uses the service-role key — admin-only writes use this.

### Server endpoints

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `/api/v2/admin/share-cards/templates/parse` | `POST` | admin pattern, multipart ≤1MB, rate-limit 30/min | Sanitize + parse only. Returns `{ sanitizedHtml, bindings, warnings }`. **No DB write.** Powers the upload modal's review step. |
| `/api/v2/admin/share-cards/templates` | `POST` | admin pattern, rate-limit 20/min | Creates a template from already-sanitized HTML + reviewed bindings (output of `/parse`). |
| `/api/v2/admin/share-cards/templates` | `GET` | admin pattern, `?archived=1` opt-in | List (service-role read; RLS would hide archived) |
| `/api/v2/admin/share-cards/templates/[id]` | `GET` | admin pattern | Fetch one |
| `/api/v2/admin/share-cards/templates/[id]` | `PATCH` | admin pattern | Edit name / description / bindings / flags / replace HTML (re-sanitize + re-parse if HTML present) |
| `/api/v2/admin/share-cards/templates/[id]/thumbnail` | `POST` | admin pattern | Receives PNG, uploads to `seo-images/admin-share-cards/thumbs/<id>.png`, PATCHes `thumbnail_path` |
| `/api/v2/admin/share-cards/templates/[id]/archive` | `POST` | admin pattern | Set `archived_at = now()` |
| `/api/v2/admin/share-cards/templates/[id]/restore` | `POST` | admin pattern | Clear `archived_at` |
| `/api/v2/admin/share-cards/templates/[id]` | `DELETE` | admin pattern, `archived_at IS NOT NULL` required | Hard delete + storage cleanup |
| `/api/v2/share-cards/templates` | `GET` | `withApiSecurity({ requireAuth: false, allowPublicRead: true })` + rate-limit 60/min | Public list — `is_public=true AND archived_at IS NULL` (enforced both in query and by RLS) |
| `/api/v2/share-cards/templates/[id]` | `GET` | same public config | Public fetch, same filter |
| `/api/v2/share-cards/templates/[id]/render` | `POST` | same public config + rate-limit 30/min | Validates props against bindings, returns substituted HTML |

### Sanitization

`isomorphic-dompurify` with:

```ts
{
  WHOLE_DOCUMENT: true,
  ALLOW_DATA_ATTR: true,
  ADD_TAGS: ["style"],
  FORBID_TAGS: ["script", "iframe", "object", "embed", "form",
                "input", "textarea", "select", "link", "meta"],
  ALLOWED_URI_REGEXP: /^(?:https?:|data:image\/[a-z]+;base64,|#)/i,
}
```

Plus `uponSanitizeAttribute` hook strips any `on*` attribute. After DOMPurify, `stripDangerousCss` parses inline `style` attributes and `<style>` blocks with `postcss-safe-parser` and removes `position:fixed`, `expression(...)`, `-moz-binding`, `behavior:`, and `@import` to non-`http(s)` protocols.

### Remote-URL normalization

After sanitization, `normalizeRemoteUrls(html)` walks every URL reference and routes cross-origin URLs through our existing `getProxiedImageUrl()` so capture stays same-origin (avoids canvas-taint in `html-to-image`):

- `<img src>`, `<img srcset>`, `<source srcset>` — each URL parsed; if remote, swap to proxied version.
- `<image href>` / `<image xlink:href>` (SVG) — same.
- Inline `style="background-image: url(...)"` and any `<style>` block — parsed via `postcss-safe-parser`; every `url(...)` token rewritten.
- Skipped: `data:` URIs (already inline), same-origin URLs, anchor `#` refs, and `@font-face url()` (font URLs proxy badly; designer guide requires either inlining fonts as data: URIs or using already-CORS-friendly hosts like `dlogos.xyz`).

This runs once at write time (in `/parse` and on HTML replace via PATCH) — the stored HTML is already normalized, so render-time substitution doesn't need to worry about URLs.

### Parser

Walks the sanitized DOM (`linkedom` server-side) and surfaces:

1. `{{token}}` / `{{{token}}}` in text nodes → `text` (or `html` if triple-brace, or `number` if name matches `/count|total|goal|backers|pledged|day\b/i`).
2. `[data-bind]` attributes → `image` (on `<img>`) or `text`.
3. `[data-bind-style="token:prop"]` → `color`.
4. Designer hints (`data-bind-type`, `data-bind-default`, `data-bind-label`, `data-bind-required`, `data-bind-max`) override inference.
5. Reserved-autofill match → `source = "nomination"`.

Output: `Binding[]` ready to insert into the row.

### Thumbnail generation

Client-side, immediately after upload:

1. Mount offscreen `<iframe srcdoc>` with sanitized HTML + tokens substituted by their `default` (or sensible placeholders).
2. Wait for `iframe.contentDocument.fonts.ready` + all images (`complete && naturalHeight > 0`), 4s timeout.
3. `html-to-image` `toPng` at `pixelRatio: 1`, downscaled to 600×315 for the thumbnail.
4. POST PNG to `/[id]/thumbnail`. Server stores in `seo-images` bucket, PATCHes `thumbnail_path`.

Fallback: if thumbnail generation fails, template still renders correctly; gallery shows a placeholder + "Regenerate thumbnail" action.

## Admin UI flow

### `/admin/share-cards` (gallery)

- Thumbnail grid, 1200×630 aspect ratio cards.
- Tabs: `Active` | `Archived`.
- Per-card chips: `Public` (when `is_public`), `Guest+Podcast` / `Podcast-only`.
- Primary action: `Use` → render/download page.
- Overflow menu: `Preview`, `Rename`, `Edit bindings`, `Replace HTML`, `Toggle public`, `Regenerate thumbnail`, `Archive`.
- Empty state: `+ Upload your first template` and `Import from gallery bundle` (calls the unpack flow).
- Client-side search on `name` + `description`.

### Upload modal

Two steps, **no row created until the admin confirms**:

1. **File** — name, optional description, file picker (`.html`, ≤1MB), `needsGuest` / `needsPodcast` toggles, `isPublic` toggle (defaults off). Submit calls `POST /api/v2/admin/share-cards/templates/parse`, which sanitizes + normalizes + parses and returns `{ sanitizedHtml, bindings, warnings }`. No DB write.
2. **Review bindings** — shows parser output; admin can edit each row's `label`, `type`, `default`, `source`, `required`. `Save` calls `POST /api/v2/admin/share-cards/templates` with the sanitized HTML + reviewed bindings + step-1 metadata. **Only this final submit creates the row.**

Closing the modal at step 2 leaves no DB state. After Save, the modal closes and the page kicks off thumbnail generation.

### Template detail (`/admin/share-cards/[id]`)

Three sections:

1. Header — name, chips, last-updated, overflow menu.
2. Live preview (`<ShareCardLivePreview>`) with default-token values + `[Use this template →]` + `[Regenerate thumbnail]`.
3. Bindings table — inline-editable; `[+ Add binding]` for tokens added to the HTML after the initial parse.
4. HTML source — read-only by default, `Edit HTML` toggles a writable Monaco-style editor; saving re-runs sanitize + parse + thumbnail regen.

### Render / download (`/admin/share-cards/[id]/render`)

Three steps stacked:

1. **Pick nomination** — typeahead combobox gated by `template.needsPodcast` / `template.needsGuest`. Selection populates `NominationContext` → auto-bound fields prefill.
2. **Tweak fields** — schema-driven form (from `bindings[]`). Auto-filled fields in one group, manual in another. Number fields locale-format on display, post raw. Image fields have URL input + "Pick from nomination" quick-buttons.
3. **Preview + download** — live preview re-renders on field change (debounced 150ms). `[Download PNG ▼]` menu: PNG 1200×630, PNG 2400×1260 (retina), JPEG, plus `[Reset to defaults]` and `[Copy props as JSON]`.

### `<ShareCardPanel />` drop-in

For embedding in nomination/podcast admin views. Props:

```ts
<ShareCardPanel
  context={{ podcastSlug, xHandle }}    // pre-fills picker
  filter={(t) => t.needsGuest}          // optional template filter
/>
```

Shows a 4-up thumbnail strip of applicable templates. Clicking opens the render flow in a side drawer with nomination locked in. Same underlying components as the standalone page.

## Render pipeline

### Token substitution

Pure function `substitute(html, bindings, props)`, used identically client + server:

1. Replace `{{token}}` text-node placeholders (escaped) and `{{{token}}}` placeholders (raw HTML, only when `type==="html"`, re-sanitized).
2. For each `[data-bind]` element: swap `src` (img) or `textContent` (else).
3. For each `[data-bind-style="token:prop"]`: set `el.style[prop]`.
4. Strip all `data-bind*` attributes from output for clean markup.
5. Missing tokens render as empty string (safe default).

`normalizeProp(binding, value)` per type: number → locale-formatted string; image URL → re-validated against `ALLOWED_URI_REGEXP`; color → hex/rgb validation; html → DOMPurify roundtrip; text → string coercion + `maxLength` truncation.

### Client render isolation

Same-origin iframe with `srcdoc`:

```tsx
<iframe
  srcDoc={substitutedHtml}
  width={1200}
  height={630}
  scrolling="no"
  sandbox="allow-same-origin"
  style={{ width: "100%", aspectRatio: "1200 / 630", border: 0 }}
  onLoad={onIframeLoad}
/>
```

`onIframeLoad` waits for `document.fonts.ready` + all images (4s timeout) before firing `onReady`. Scripts disabled by `sandbox="allow-same-origin"` (defense-in-depth on top of sanitization). CSS isolation provided by the iframe boundary; `WHOLE_DOCUMENT: true` sanitized HTML can live as a complete `<html>` document.

### Capture

`html-to-image`'s `toPng` / `toJpeg` against the iframe document root. Width/height set explicitly to 1200/630 to avoid the iOS-Safari `aspect-ratio` parent-feedback bug (recently fixed in `components/share/ShareImagePreview.tsx`). Retina downloads use `pixelRatio: 2`. External images routed through `getProxiedImageUrl()` so capture stays same-origin.

### Server render (`POST /render`)

Same `substitute()` function, validates props via `buildZodSchemaFromBindings(bindings)`, returns substituted HTML string. No headless browser server-side — that stays client. Endpoint exists for the future `pages/og.tsx?templateId=<uuid>` + chromedp path and any external integrations.

### `<ShareCardLivePreview>`

Single render primitive used by gallery thumbnails, template detail page, and render/download page. Imperative ref exposes `capture(opts)` so callers don't touch iframe APIs directly.

## Security checklist

| Threat | Mitigation |
|---|---|
| XSS via `<script>` | DOMPurify FORBID_TAGS |
| XSS via `on*` handlers | DOMPurify `uponSanitizeAttribute` hook |
| `javascript:` URLs | `ALLOWED_URI_REGEXP` |
| Embedded JS reaching parent | `sandbox="allow-same-origin"` (no scripts), iframe is the boundary |
| `position:fixed` CSS escape | iframe isolation + `stripDangerousCss` |
| XSS via raw-HTML token (`{{{x}}}`) | Triple-brace requires `type === "html"` AND value DOMPurify-roundtripped |
| `/render` endpoint props injection | Zod schema from `bindings[]`, strict mode, per-type coercion |
| Image binding `javascript:` URL | `normalizeProp` re-validates image URLs |
| Stored XSS on public-flip | HTML stored sanitized; re-sanitized on PATCH HTML replace |
| Upload abuse | 1MB cap, `text/html` only, 20/min rate-limit per admin |
| RLS bypass | `select` policy filters `is_public AND archived_at IS NULL`; writes via service-role only |
| Admin auth bypass | [admin gate] + `AuthProtectedPage` |
| Accidental hard delete | DELETE requires `archived_at NOT NULL` + UI typed-name confirmation |
| SSRF | No server-side fetch of arbitrary URLs in the render path |

**Accepted risk:** admins are trusted; once `is_public` is flipped on a template, that template's HTML reaches the public web. Same trust level as admins seeding nomination content today.

## Testing

| Layer | What | How |
|---|---|---|
| Unit | `sanitize`, `parseBindings`, `substitute`, `buildZodSchemaFromBindings`, `normalizeProp`, `stripDangerousCss`, `normalizeRemoteUrls` | Jest fixtures (repo uses `jest ^30.2.0` per `package.json`) |
| Component | `<ShareCardLivePreview>`, `<TemplateFieldsEditor>`, `<NominationPicker>`, gallery page | Storybook (existing convention) |
| Integration | Upload → parse → save → thumbnail → list | Playwright against `localhost:3100` |
| Integration | Render → edit fields → download | Playwright; assert PNG bytes + dimensions |
| Integration | Public read filtering | Hit public endpoint without auth; assert only `is_public=true` returned |
| Smoke | Visual confirmation on staging via the dlogos2 Playwright convention | Mandatory before merge |

No per-task `tsc --noEmit` — CI handles it; one pass at end (per repo convention).

## Rollout

### Migration

One file: `supabase/migrations/<ts>_share_card_templates.sql`:

1. Table + indexes (see Storage & binding model).
2. RLS policies:
   - `SELECT` for `anon` / `authenticated` roles: filter `is_public = true AND archived_at IS NULL`.
   - `INSERT` / `UPDATE` / `DELETE`: not granted to any role. All writes go through admin API endpoints, which use `createBackendServiceRoleClient()` and bypass RLS.
   - Admin read access (including archived templates) also goes through the service-role client, since the public select policy doesn't expose archived rows.
3. Reuses existing `seo-images` bucket with `admin-share-cards/thumbs/` prefix — no new bucket.
4. No seed data in the migration. Templates seeded post-deploy via the upload flow + a fixtures script.

Per repo memory: commit + push triggers Supabase CLI; never apply prod DDL manually.

### Dependencies

New:
- `isomorphic-dompurify`
- `linkedom`
- `html-to-image`
- `postcss-safe-parser`

No new env vars.

### Phased ship

1. **PR 1 — Infrastructure**: migration, libs (`lib/admin-share-cards/*` with unit tests), all API endpoints, `<ShareCardLivePreview>` + capture, empty gallery + upload + detail + render pages, `<ShareCardPanel />` skeleton, designer authoring guide, unpack-bundle script.
2. **PR 2 — Seed 3 templates**: run unpacker on the gallery HTML; upload Classic Dark / Vote Counter / Question Card via admin UI in staging; commit fixtures + an idempotent seeding script that re-uploads them per environment.
3. **PR 3-N — Remaining 4 templates + nomination/podcast detail panel embed**: thin per-template PRs.

### Feature flag

None — admin-only route, public reads filter on `is_public` (defaults off per template).

## Open questions

None blocking. Documented assumptions:
- The dLogos brand fonts (Author, Inter) are reachable via absolute `https://dlogos.xyz/fonts/...` URLs from a sandboxed iframe context. Confirmed by inspection of `public/fonts/` + existing `public/endorsement-card.html` using the same pattern.
- The `admin-share-cards/thumbs/` prefix on `seo-images` bucket has the same public-read RLS as the rest of the bucket. To be confirmed in PR 1.

## Migration from the existing gallery HTML

One-time path for the 7 cards the user attached:

1. Run `scripts/share-cards/unpack-bundle.mjs path/to/gallery.html` → emits 7 standalone HTMLs into `scripts/share-cards/seeds/`.
2. For each, add `{{tokenName}}` / `data-bind` placeholders to the parts that should be dynamic (this is the one-time porting cost; ~30 min per card given the cards aren't actually that dynamic-content-rich today).
3. Upload via the admin UI in staging, verify visually, export fixtures.
4. PR 2 commits the seeded fixtures + the re-upload script.

Going forward, designers produce one self-contained `.html` per card following `docs/features/share-cards/template-authoring.md`; the admin uploads, no porting step required.
