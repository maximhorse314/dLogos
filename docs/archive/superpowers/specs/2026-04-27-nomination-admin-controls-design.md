# Nomination Page Admin Controls — Design Spec

**Date:** 2026-04-27
**Branch:** `feature/bld-1952`
**Status:** Approved for plan

## 1. Goal

Add a bundle of admin-only customization features to the nomination page (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`):

1. Per-nomination toggles to show/hide the rotating **topics carousel** (hero) and the **stats card** (`NominationPulseCard`).
2. Replace the standalone "Deep dive" section's default visibility with **OFF**, while introducing an **"Others" tab** inside the "What People Are Saying" section that surfaces deep-dive links whenever any exist (independent of the page-config toggle).
3. Faceted tabs in the "What People Are Saying" section (`All`, dynamic platform tabs, `Others`) with lazy fetching of links.
4. **Replace speaker photo** — admin uploads a new image, raw photo lands in a new `speaker-profile-images` Supabase bucket, `reserved_profiles.image_url` updates, and stale canvas-rendered share images are deleted from `seo-images` so they re-render on next visit.
5. Safeguards on embedded-media ordering: visible order badges, an **Auto-order** button, and renormalization on save.
6. **Paste from Claude** flow for "Why This Matters" — admin runs Claude themselves, pastes JSON output, the modal parses and saves. Existing "Seed with AI" (OpenAI) path stays untouched.

Out of scope: bulk endpoints for embedded media, list virtualization, server-rendered OG image regeneration on speaker-photo change (the trigger-driven `podcast_nomination.image_url` path keeps its own schedule), per-tenant editable Claude prompt templates, global default toggles.

## 2. Architecture overview

Five independent feature areas, no shared abstraction. Each is small enough to live inside an existing component or a new sibling file. No new tables; one new bucket; no new server endpoints except the speaker photo upload route.

```
pages/podcasts/[slug]/guests/[xHandle]/index.tsx
  ├─ page_config.sections gains "topics_carousel" and "stats" entries           (Feature 1)
  ├─ deep_dive default flips to visible:false                                   (Feature 2)
  ├─ <case "deep_dive"> standalone block stays — gated by config                (Feature 2)
  └─ NominationEmbeddedMediaSection wraps faceted tabs                          (Feature 3)
                                                                                (Feature 4 ordering safeguards
components/nomination/                                                           are admin-modal-only)
  ├─ EditNominationLayoutModal.tsx       — add 2 ids; deep_dive label stays
  ├─ NominationEmbeddedMediaSection.tsx  — tab strip + pagination
  ├─ NominationEmbeddedMediaManager.tsx  — order badges + Auto-order button
  ├─ ReplaceSpeakerPhotoModal.tsx        — NEW
  └─ PasteFromClaudeModal.tsx            — NEW

pages/api/v2/admin/speakers/[xHandle]/photo.ts  — NEW upload endpoint
supabase/migrations/<ts>_create_speaker_profile_images_bucket.sql  — NEW
```

## 3. Feature 1 — Section visibility toggles

### 3.1 Data model

Reuse the existing `podcast_nomination_metadata.page_config` JSONB column (shape `{ sections: [{ id, visible, order }] }`). Two new section ids; one default flip on an existing id.

### 3.2 Code changes — `components/nomination/EditNominationLayoutModal.tsx`

```ts
export type NominationSectionId =
  | "context" | "voices" | "catalysts" | "updates"
  | "shape" | "supporters" | "deep_dive" | "related" | "saying"
  | "topics_carousel"   // NEW
  | "stats";            // NEW

const SECTION_LABELS: Record<NominationSectionId, string> = {
  ...existing,
  deep_dive: "Deep dive",          // unchanged label
  topics_carousel: "Topics carousel",
  stats: "Stats card",
};

export const DEFAULT_NOMINATION_SECTIONS: NominationPageSection[] = [
  { id: "context",         visible: true,  order: 1 },
  { id: "voices",          visible: true,  order: 2 },
  { id: "catalysts",       visible: true,  order: 3 },
  { id: "updates",         visible: true,  order: 4 },
  { id: "shape",           visible: true,  order: 5 },
  { id: "saying",          visible: true,  order: 6 },
  { id: "supporters",      visible: true,  order: 7 },
  { id: "deep_dive",       visible: false, order: 8 },   // FLIPPED to false
  { id: "related",         visible: true,  order: 9 },
  { id: "topics_carousel", visible: true,  order: 10 },  // NEW (hero element)
  { id: "stats",           visible: true,  order: 11 },  // NEW (hero-adjacent)
];
```

`topics_carousel` and `stats` are listed in the modal for toggle control; their `order` field has no effect on the public page (they don't render through the section-render switch — see 3.3). The order field there is a no-op artifact of reusing the existing data shape.

### 3.3 Rendering changes — `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`

Add a new helper (no equivalent exists today — `index.tsx` reads `page_config.sections` inline in the section-render switch):

```ts
function isSectionVisible(
  sections: NominationPageSection[] | undefined,
  id: NominationSectionId,
  defaultVisible: boolean,
): boolean {
  if (!sections?.length) return defaultVisible;
  const found = sections.find(s => s.id === id);
  return found ? found.visible : defaultVisible;
}
```

Wrap two existing renders with this helper:

- The rotating topics carousel block in the hero (around line 2782 — `rotatingTopics={realRotatingTopics}` is passed to `HeroSection`). Conditionally pass `undefined` when not visible, OR conditionally render the carousel inside `HeroSection`. Cleanest: gate at the call site.
- `<NominationPulseCard ... />` (around lines 2793–2802). Wrap in `{isSectionVisible(pageConfig?.sections, "stats", true) && <NominationPulseCard … />}`.

The `case "deep_dive"` switch arm (around lines 3088–3099) already runs through `isSectionVisible` via the existing config-driven section render; no code change needed beyond the default flip in `DEFAULT_NOMINATION_SECTIONS`.

### 3.4 Backwards compatibility

Existing `page_config` rows that explicitly set `deep_dive: visible:true` are honored — they were opted in. Rows without `deep_dive` listed (or with no `page_config` at all) fall back to the new default of `false`. The "missing sections appended" code in `EditNominationLayoutModal` already handles new ids on existing rows.

No data migration. No DB schema change.

## 4. Feature 2 + 3 — Faceted tabs in the saying section

### 4.1 Tab rules

Tabs are dynamic, content-driven, derived inside `NominationEmbeddedMediaSection`:

| Tab | Appears when | Contents |
|---|---|---|
| **All** | Always (default) | Media first, then links. Pagination flows through media; once exhausted, continues into links. |
| **YouTube / X / Reddit / TikTok / Instagram** | ≥1 media card with that platform (via `detectPlatformFromUrl`) | Filtered media, paginated. |
| **Others** | `links.length > 0` (purely data-driven, NOT gated by `page_config.deep_dive`) | Links only (`asset_type: "link"`), paginated. |

If only "All" would appear (no platforms with content, no Others), the tab strip hides entirely and the section behaves identically to today.

Platform tabs render in canonical order: **YouTube, X, Reddit, TikTok, Instagram**. Order is fixed in code; tabs only render when their list is non-empty.

### 4.2 Lazy link fetching

Two SWR calls. Links are gated until needed:

```ts
const { media: mediaItems } = useEmbeddedMedia({
  podcastId, xHandle, assetType: "media",
  fallbackData: initialNominationMedia,
});

const PAGE_SIZE = 6;
const [activeTab, setActiveTab] = useState<TabId>("all");
const [allTabPage, setAllTabPage] = useState(0);

// Trigger link fetch when:
//  - user is on Others tab, OR
//  - user is on All tab AND has paginated past the last media page.
const shouldFetchLinks =
  activeTab === "others" ||
  (activeTab === "all" && allTabPage * PAGE_SIZE >= mediaItems.length);

const { media: linkItems } = useEmbeddedMedia({
  podcastId: shouldFetchLinks ? podcastId : undefined,
  xHandle:   shouldFetchLinks ? xHandle   : undefined,
  assetType: "link",
  fallbackData: shouldFetchLinks ? initialNominationLinks : undefined,
});
```

The `useEmbeddedMedia` hook already short-circuits when `podcastId` and `xHandle` are both undefined (`shouldFetch` becomes false, `apiUrl` becomes null) — no fetch fires.

### 4.3 Pagination

Per-tab page state held in component-local `useState`. Default page size **6** (2x3 grid). Bottom-of-section numbered control: `‹ 1 2 3 … ›`.

Per tab:
- **All** — virtual list `[...sortedMedia, ...sortedLinks]`. Page slice from this combined array.
- **{Platform}** — list filtered from media by `detectPlatformFromUrl(asset_url) === platform`.
- **Others** — links only.

Sort within each list is `order ASC` (existing convention).

### 4.4 Component prop changes

`NominationEmbeddedMediaSection` props:

```ts
interface Props {
  podcastId: string;
  xHandle: string;
  initialMedia: PodcastEmbeddedMedia[];   // SSR fallback
  initialLinks: PodcastEmbeddedMedia[];   // SSR fallback (NEW)
  // ...existing props
}
```

Page-level (`index.tsx`) passes both `initialNominationMedia` and `initialNominationLinks` (already in scope, lines 1195–1211) to this section.

### 4.5 Standalone deep_dive section

Stays. Renders only when `isSectionVisible(sections, "deep_dive", false) === true`. Default false → standalone block hidden by default. Admin can flip on per-nomination via `EditNominationLayoutModal`. When both surfaces show (admin enables standalone + links exist), the same deep-dive items appear in both places. Acknowledged and acceptable per user direction.

## 5. Feature 4 — Replace speaker photo

### 5.1 New Supabase bucket

Migration `<timestamp>_create_speaker_profile_images_bucket.sql`:

```sql
INSERT INTO storage.buckets (id, name, public)
VALUES ('speaker-profile-images', 'speaker-profile-images', true)
ON CONFLICT (id) DO NOTHING;

-- Public read, service-role-only write
CREATE POLICY "Public read speaker-profile-images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'speaker-profile-images');

-- Writes happen via service-role client in the API; no anon write policy.
```

Storage path: `{handle_lower}.{ext}` — e.g. `elonmusk.jpg`. One file per speaker. Uploads use `upsert: true` to overwrite the previous file.

### 5.2 New API endpoint — `pages/api/v2/admin/speakers/[xHandle]/photo.ts`

Pattern mirrors `pages/api/v2/podcasts/upload-image.ts`. `POST` only.

```ts
// 1. withApiSecurity + isDLogosEmail check
// 2. Parse multipart with formidable (maxFileSize ~5 MB)
// 3. Validate MIME ∈ { image/jpeg, image/png, image/webp }
// 4. handle = req.query.xHandle, normalize: strip "@", lowercase
// 5. Read file buffer, derive extension from MIME
// 6. supabase.storage.from('speaker-profile-images')
//      .upload(`${handle}.${ext}`, buffer, { contentType, upsert: true })
// 7. publicUrl = supabase.storage.from('speaker-profile-images')
//      .getPublicUrl(`${handle}.${ext}`).data.publicUrl
// 8. UPDATE reserved_profiles SET image_url = $1
//    WHERE LOWER(reserved_x_handle) = LOWER($2)
// 9. UPDATE profiles SET image_url = $1
//    WHERE LOWER(x_handle) = LOWER($2)        -- also update profiles if present
// 10. Invalidate stale canvas-rendered share images (5.3)
// 11. Return { success: true, data: { image_url, invalidated_count } }
```

### 5.3 Cache invalidation for canvas-rendered share images

The canvas-share library (`lib/canvas-share/`) uses HEAD-checks to skip render if the rendered JPEG already exists. To force regeneration, the upload handler deletes the stale rendered files from `seo-images`:

- Speaker default: `share/speaker/{handle}/sd.jpg`.
- For every `podcast_nomination` row with `x_handle = $1`, look up `podcasts.slug`, then delete `share/guest/{slug}/{handle}/{paramCode}.jpg` for every tone (`gd`, `gc`, `gt`, `gh`, `gr`).

```ts
const tones = ["gd", "gc", "gt", "gh", "gr"];
const paths: string[] = [`share/speaker/${handle}/sd.jpg`];

const noms = await query(
  `SELECT p.slug FROM podcast_nomination n
     JOIN podcasts p ON p.id = n.podcast_id
   WHERE LOWER(n.x_handle) = LOWER($1)`,
  [handle],
);
for (const { slug } of noms.rows) {
  for (const tone of tones) {
    paths.push(`share/guest/${slug}/${handle}/${tone}.jpg`);
  }
}
await supabase.storage.from('seo-images').remove(paths);
```

`storage.remove` is a single batched call. Missing files are not errors. Return `invalidated_count = paths.length` so the UI can show "N share images will regenerate on next visit."

### 5.4 Client-side regeneration

After API success, the client:

1. Calls `mutate()` on the SWR key for `nominationMetadata` so `nominee.image_url` reflects the new URL.
2. The existing `useEnsureShareImages` hook re-runs on its own — its `guestKey` includes `guestImageUrl`, so a URL change retriggers the `useEffect`. It HEAD-checks (now misses, because we deleted the files), runs `renderShareTemplate` with the new photo, uploads via the existing `/api/v2/share-image/upload` endpoint.

Other nominations regenerate lazily — next visit to any other `/podcasts/{slug}/guests/{handle}` for this speaker triggers the same hook, finds the JPEG missing, re-renders.

### 5.5 Admin UI — `ReplaceSpeakerPhotoModal.tsx`

New menu entry in the nomination page's `AdminEditButton` dropdown: **"Replace speaker photo"**. Opens a small dialog:

- File input (single, accept=`image/*`).
- Preview thumbnail.
- "Upload" button.
- After success: toast + closes. Toast text: `"Updated. {invalidated_count} share images will regenerate on next visit."`.

### 5.6 Out-of-scope: server-side OG card regeneration

The trigger-driven `podcast_nomination.image_url` flow (server-side image generator service writing back to that column) is separate and untouched. If that path also needs to refresh on speaker-photo change later, it's a follow-up.

## 6. Feature 5 — Embedded media ordering safeguards

### 6.1 Visible order badges

In `NominationEmbeddedMediaManager.tsx`, replace the index-based pill `#{idx + 1}` with the actual stored order:

```tsx
<Badge variant="outline" className="text-xs">#{item.order}</Badge>
```

Order drift becomes visible — duplicate order values both render the same badge.

### 6.2 Auto-order button

New button in the modal footer, between Cancel and Save Changes:

```
[ Auto-order ] [ Cancel ] [ Save Changes ]
```

Click handler — pure local-state operation, no API call:

```ts
const handleAutoOrder = () => {
  const active = media.filter(m => !m.isDeleted)
    .sort((a, b) => a.order - b.order)
    .map((m, i) => ({ ...m, order: i }));
  const deleted = media.filter(m => m.isDeleted);
  setMedia([...active, ...deleted]);
};
```

Admin reviews the result and clicks Save when ready.

### 6.3 Always-renormalize on save

`handleSave` runs the same renormalization as its first step, before splitting into `toCreate` / `toUpdate` / `toDelete`. Guarantees no two items submit with the same `order`.

### 6.4 Concurrent saves

Last-write-wins. Two admins editing simultaneously could both submit a `0..N-1` sequence; whichever lands second overwrites. Acceptable for this admin-only low-traffic surface. No locking, no ETags.

### 6.5 No DB constraint, no bulk endpoint

Per-item POST/PUT/DELETE loop in the existing `handleSave` stays. No partial unique constraint (would block intermediate reorder states). Bulk endpoint deferred until real bottleneck appears.

## 7. Feature 6 — Paste from Claude (Why This Matters)

### 7.1 Two entry points

1. New menu item in the Why-This-Matters section's `AdminSectionControls` popover: **"Paste from Claude"** (alongside existing "Edit Manually" and "Seed with AI").
2. New button in the section's empty state, alongside the existing "Seed with AI" and "Add context" buttons: **"Paste from Claude"**.

Both open the same `PasteFromClaudeModal`.

### 7.2 Modal — `components/nomination/PasteFromClaudeModal.tsx`

Two-step flow in a single dialog:

```
─── Step 1: Copy & Paste ────────────────────────
1. Copy this prompt and run it in Claude:
[ readonly textarea, prefilled, scrollable ]
                                       [ Copy 📋 ]

2. Paste Claude's response below:
[ editable textarea ]

[ Cancel ]                       [ Parse → Preview ]
─────────────────────────────────────────────────
```

After `Parse → Preview`, the dialog swaps to a preview pane with `[ Back ]` and `[ Save ]`.

### 7.3 Hardcoded prompt template

Stored as a constant in the modal file. Filled at copy time from `nominee.name`, `x_handle`, `podcastName`.

```
STRICT OUTPUT CONTRACT — read carefully.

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
appearing on this podcast matters RIGHT NOW. Be specific with facts.
```

### 7.4 Parser — pure function

`parseClaudePaste(input: string): { whyThisMatters: string; sources: { title: string; url: string }[]; error?: string }`

```ts
export function parseClaudePaste(input: string) {
  let s = input.trim();
  // Defensive: strip optional code-fence wrapper despite prompt instruction.
  s = s.replace(/^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/, "$1").trim();
  // Slice from first "{" to last "}" to handle stray preamble.
  const first = s.indexOf("{");
  const last  = s.lastIndexOf("}");
  if (first < 0 || last < first) {
    return { whyThisMatters: "", sources: [], error: "Couldn't find a JSON object in the paste." };
  }
  s = s.slice(first, last + 1);
  let parsed: unknown;
  try {
    parsed = JSON.parse(s);
  } catch (e) {
    return { whyThisMatters: "", sources: [], error: `Invalid JSON: ${(e as Error).message}` };
  }
  const obj = parsed as { why_this_matters?: unknown; sources?: unknown };
  const wtm = typeof obj.why_this_matters === "string" ? obj.why_this_matters.trim() : "";
  if (!wtm) {
    return { whyThisMatters: "", sources: [], error: "JSON missing non-empty `why_this_matters` string." };
  }
  const rawSources = Array.isArray(obj.sources) ? obj.sources : [];
  const sources = rawSources
    .map(s => s as { title?: unknown; url?: unknown })
    .filter(s => typeof s.title === "string" && typeof s.url === "string" && /^https?:\/\//.test(s.url as string))
    .map(s => ({ title: (s.title as string).trim(), url: (s.url as string).trim() }));
  return { whyThisMatters: wtm, sources };
}
```

### 7.5 Preview pane

Renders parsed content for confirmation:

- `whyThisMatters` as a paragraph (preserve `\n\n` blank lines).
- `sources` as a bullet list of `<a href={url}>{title}</a>`.

Buttons: `Back` (returns to step 1, paste preserved) and `Save`.

### 7.6 Save

Calls existing `PUT /api/v2/podcasts/{id}/nominations/{xHandle}/metadata` with `{ why_this_matters, sources }` body — the same endpoint `NominationContextEditModal` already uses. The page's existing `onSaved` callback (around lines 1295–1305 of `index.tsx`) syncs `localWhyThisMatters` and `localSources` so the section re-renders immediately.

### 7.7 No DB or server changes

No new endpoints. No new columns. No new SWR keys. The existing OpenAI-backed "Seed with AI" path is untouched.

## 8. Risks and edge cases

- **Tab strip with empty content** — when only "All" would render and nothing else, the tab strip hides entirely. Section looks identical to today. Verified by visibility logic in 4.1.
- **Speaker photo cache invalidation racing with in-flight canvas renders** — if a user's browser is mid-render when admin uploads, the in-flight render uploads with the OLD photo. Mitigation: HEAD-check + render is fast (sub-second typically) and the window is small; admins re-uploading repeatedly would still converge to the latest. Not worth a lock.
- **JSON paste with stray preamble** — parser handles by slicing `{...}`. If Claude returns nothing JSON-shaped, the parse error surfaces clearly to the admin who can re-prompt or re-paste.
- **Auto-order with deleted items** — handled: deleted items are excluded from renormalization but preserved in state for the eventual DELETE call. Verified by the snippet in 6.2.
- **Existing rows with no `page_config`** — fall back to `DEFAULT_NOMINATION_SECTIONS`. The new `deep_dive: visible:false` default applies. Old rows with explicit `deep_dive: visible:true` continue to render the standalone section. No surprises.
- **Existing legacy `deep_dive` rows with the standalone section visible** — they keep working. The new "Others" tab also appears whenever links exist. Same items show in two places. User-confirmed acceptable.

## 9. Files touched (summary)

**New:**
- `supabase/migrations/<ts>_create_speaker_profile_images_bucket.sql`
- `pages/api/v2/admin/speakers/[xHandle]/photo.ts`
- `components/nomination/ReplaceSpeakerPhotoModal.tsx`
- `components/nomination/PasteFromClaudeModal.tsx`

**Modified:**
- `components/nomination/EditNominationLayoutModal.tsx` — add 2 ids, flip default
- `components/nomination/NominationEmbeddedMediaSection.tsx` — tab strip, pagination, lazy link fetch
- `components/nomination/NominationEmbeddedMediaManager.tsx` — order badges, Auto-order, renormalize-on-save
- `components/admin/AdminEditButton.tsx` — add "Replace speaker photo" menu entry
- `components/admin/AdminSectionControls.tsx` — accept third optional menu entry (or render the "Paste from Claude" inline in the consumer)
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — wrap topics carousel and stats in `isSectionVisible`, pass links to saying section, wire up `Paste from Claude` modal entry points

**Unchanged (explicitly):**
- OpenAI "Seed with AI" path (`pages/api/v2/admin/why-this-matters/...`).
- Server-side `podcast_nomination.image_url` trigger flow.
- `/api/v2/embedded-media/...` per-item endpoints (no bulk endpoint).
