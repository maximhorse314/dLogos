# Nomination Page Host Overlay + Admin Host Management

**Date:** 2026-05-06
**Branch:** hotfix/urgent-prod-updates
**Status:** Spec — pending user review before implementation plan

## Problem

The nomination page hero (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`) shows a podcast cover on the right with a small rounded avatar overlaid in the bottom-right corner. Today that overlay shows the **guest's** Twitter avatar (`components/nomination/HeroSection.tsx:207-221`), which duplicates the large guest avatar already shown on the left of the same row. There's no way to surface the podcast's host(s) on this page.

We want the overlay to show the podcast's host(s) instead, with admin tooling to manage up to 2 hosts and their images. While we're in the admin controls, the standalone "Customize layout" button on the same page should fold into the existing admin dropdown.

## Goals

1. Replace the guest-avatar overlay on the nomination page hero with a host avatar stack (1 or 2 hosts).
2. When the overlay is visible per the existing `hero_speaker_overlay` flag but no host is configured, show admins an "add host" placeholder; show non-admins nothing.
3. Let admins manage up to 2 hosts (name, handle, image) for the podcast from inside the nomination page's admin dropdown.
4. Reuse the existing speaker photo upload endpoint (`POST /api/v2/admin/speakers/{handle}/photo`) for host images.
5. Fold the standalone "Customize layout" button on the nomination page into the same admin dropdown.

## Non-goals

- Host management UI elsewhere (V2/V3 podcast page editors stay as-is).
- Schema changes — reuse existing `podcasts.host`, `podcasts.host_x_handle`, `page_config.additional_hosts`.
- New API endpoints — the PATCH `/api/v2/podcasts?id=…` body shape used by V3 already covers what we need.
- Supporting more than 2 hosts.
- Migrating other parts of the app to a unified `hosts: []` model.

## Decisions (brainstorming Q&A summary)

- **Q1 overlay content:** podcast host(s), avatar stack of up to 2.
- **Q2 editor location:** nomination page, surfaced via `AdminEditButton` dropdown.
- **Q3 handle requirement:** every host must have an X handle (image upload endpoint is keyed by handle).
- **Q4 data model:** keep existing fields. Slot 1 = `podcasts.host` / `host_x_handle`; slot 2 = `page_config.additional_hosts[0]`. Editor and renderer normalize into a `hosts: [host1, host2?]` array.
- **Q5 empty state:** overlay hidden when no host is configured, except admins see an "add" placeholder.
- **Q6 link target:** each host avatar links to its dLogos profile (`/{handle}` — same as the big speaker avatar at `HeroSection.tsx:176`).

## Architecture

### Data flow — read

```
podcasts row + page_config
        │
        ├── host, host_x_handle ──────────┐
        ├── page_config.additional_hosts ─┤
                                          ▼
                          handles: string[] (length 0–2)
                                          │
                                          ▼
                  useHostProfiles(handles) → SWR per handle
                                          │
                                          ▼
                hosts: Array<{ handle, name, image_url? }>
                                          │
                                          ▼
                              <HostsAvatarStack />
```

`useHostProfiles` issues one `useSWR("/api/v2/profiles/search?x_handle=…")` request per non-empty handle, mirroring the V3 podcast hero pattern at `components/podcast/v3/V3PodcastPage.tsx:391-396`. Returns one entry per input handle, in order.

### Data flow — write

The admin save flow is the same shape used by V3 host editing at `components/podcast/v3/V3PodcastPage.tsx:611-621`:

```
ManageHostsModal.save({ slot1, slot2? })
        │
        ▼
PATCH /api/v2/podcasts?id={podcastId}
  body: {
    host: slot1.name,
    host_x_handle: slot1.handle,
    page_config: {
      ...existingPageConfig,
      additional_hosts: slot2 ? [{ name: slot2.name, handle: slot2.handle }] : undefined,
    },
  }
        │
        ▼
Local SWR mutate:
  - profiles/search?x_handle=… (one or two)
  - podcast SWR key (so host/host_x_handle/page_config refresh)
```

Image upload is independent and uses the existing `ReplaceSpeakerPhotoModal` keyed by the slot's handle:

```
ReplaceSpeakerPhotoModal({ xHandle: slot.handle })
        │
        ▼
POST /api/v2/admin/speakers/{handle}/photo (existing, with one server change — see below)
        │
        ▼
On success: mutate profiles/search?x_handle={handle}
```

## Components

### `HostsAvatarStack` (new — `components/nomination/HostsAvatarStack.tsx`)

**Props**
```ts
interface HostsAvatarStackProps {
  hosts: Array<{ handle: string; name: string; image_url?: string | null }>;
  isAdmin: boolean;
  onAddClick?: () => void;
}
```

**Behavior**
- 0 hosts + admin: single circle slot, dashed gold ring, `Plus` icon centered, `aria-label="Add host"`. Clicking calls `onAddClick`.
- 0 hosts + non-admin: renders `null`.
- 1 host: single circle in the existing slot dimensions (`w-12 h-12 md:w-14 md:h-14`), gold gradient ring per CLAUDE.md `GoldRingAvatar` convention. `<Image>` from `image_url` or initials fallback (`bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-gold2`). Wrapped in `<NextLink href={'/' + handle.replace(/^@/, '')}>`.
- 2 hosts: two overlapping circles. Host 2 offset to the left via `-ml-4` so both faces are visible. Each circle has its own `<NextLink>`.

**Rendered position**
Sibling of the podcast cover `<NextLink>`, absolutely positioned over the parent `<div>` at `-bottom-2 -right-2`. This is a structural change from today: today the overlay is *inside* the cover's `<NextLink>` (lines 207-221) which would create nested `<a>` tags once the overlay also has links. Refactor: in `HeroSection.tsx`, the `<NextLink>` to `/podcasts/{slug}` wraps only the cover image; the overlay is a sibling absolutely positioned over the same wrapper.

### `ManageHostsModal` (new — `components/nomination/ManageHostsModal.tsx`)

**Props**
```ts
interface ManageHostsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  pageConfig: PodcastPageConfig | null;
  initialPrimary: { name: string; handle: string } | null;
  initialSecondary: { name: string; handle: string } | null;
  onSaved?: (updated: {
    host: string;
    host_x_handle: string | null;
    page_config: PodcastPageConfig;
  }) => void;
}
```

**Layout**
Two slot panels stacked vertically:

- **Slot 1 (Primary host)** — always present. Fields: name, handle. Avatar preview on the side. "Replace photo" button below avatar (disabled until handle is set).
- **Slot 2 (Second host)** — collapsed "+ Add second host" button until populated. Once expanded: same fields as slot 1, plus a "Remove host 2" button.

Bottom row: Save (primary), Cancel.

**Validation**
- Slot 1 with both fields empty: clears host (`host = ""`, `host_x_handle = null`).
- Slot 1 with name but no handle, or vice versa: error toast on save.
- Slot 2 collapsed (or both fields empty): `additional_hosts: undefined`.
- Slot 2 with name but no handle, or vice versa: error toast on save.
- Handle field accepts `@handle`, `handle`, `x.com/handle`, `https://x.com/handle`, `dlogos.xyz/handle`. Normalized via shared `normalizeHostHandle`.

**Save**
Single `PATCH /api/v2/podcasts?id={podcastId}` with the body shape shown in the data-flow diagram above. On success calls `onSaved(...)` and revalidates the SWR keys for any affected handles.

**Photo replace**
Each slot's "Replace photo" opens the existing `ReplaceSpeakerPhotoModal` with `xHandle={slot.handle}` and a new optional `hostName={slot.name}` prop (see "ReplaceSpeakerPhotoModal extension" below). On success the modal `mutate`s `/api/v2/profiles/search?x_handle={handle}` so the in-modal preview and the page overlay both refresh.

### `ReplaceSpeakerPhotoModal` extension (`components/nomination/ReplaceSpeakerPhotoModal.tsx`)

Add an optional `hostName?: string` prop. When set, the modal appends a `name` multipart field to the upload `FormData`. The server uses it as the fallback `first_name` for the `reserved_profiles` upsert path (see "Server change" below). Existing call sites that don't set `hostName` continue to work — the server just falls back to the bare handle.

### `AdminEditButton` extension (`components/admin/AdminEditButton.tsx`)

Today the dropdown's nomination-context items are bulk nominations / add voter / etc. We add two items at the top of the nomination context group:

- **"Manage hosts"** — opens `ManageHostsModal`. Shown only when `context === "nomination"` and `podcast` is provided.
- **"Customize layout"** — opens `EditNominationLayoutModal`. Shown only when `context === "nomination"`. The page-level `<button>` at `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:3266-3274` is removed.

**Reused / new props**

`pageConfig` and `onPageConfigChange` already exist on `AdminEditButton` for the podcast context (`AdminEditButton.tsx:67-78`). The nomination call site starts passing them through too. New nomination-context-only callbacks:

```ts
onLayoutEditOpen?: () => void;        // Page owns the modal state, dropdown calls this.
onManageHostsOpen?: () => void;       // Same — page owns the modal state.
```

The dropdown items dispatch via `onLayoutEditOpen` / `onManageHostsOpen` callbacks rather than mounting the modals inside `AdminEditButton`. The modals stay mounted at the page root (alongside `EditNominationLayoutModal` at `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:4305-4309`).

### `HeroSection` modifications (`components/nomination/HeroSection.tsx`)

**New props**
```ts
hostProfiles?: Array<{ handle: string; name: string; image_url?: string | null }>;
onAddHostsClick?: () => void;
```

**Structural change** to lines 193-224 (the podcast cover block):
- Today: the entire block including the overlay is wrapped in one `<NextLink>` to `/podcasts/{slug}`.
- After: an outer `<div className="relative …">` wraps two siblings — (a) the cover wrapped in its own `<NextLink>`, (b) the `<HostsAvatarStack>` absolutely positioned in the same place the overlay used today.

**Overlay block replaced** with:
```tsx
{showSpeakerOverlay && (
  <HostsAvatarStack
    hosts={hostProfiles ?? []}
    isAdmin={!!isAdmin}
    onAddClick={onAddHostsClick}
  />
)}
```

`showSpeakerOverlay` keeps its existing meaning (gated by `hero_speaker_overlay` page-config flag). The prop name stays for now to avoid churn elsewhere; renaming to `showHostOverlay` is left out of scope.

### `useHostProfiles` (new — `hooks/useHostProfiles.ts`)

```ts
export function useHostProfiles(
  handles: Array<string | null | undefined>,
): Array<{ handle: string; name: string; image_url: string | null } | null>;
```

For each non-empty handle, runs a `useSWR("/api/v2/profiles/search?x_handle=…", fetcher, { revalidateOnFocus: false })` (matching the V3 hero options at `V3PodcastPage.tsx:391-395`). Returns the first match's `{ name, image_url }` plus the original handle, or `null` for empty/missing input.

Called with at most 2 handles, so the fixed two-hook layout (one slot per index) keeps Rules of Hooks happy without dynamic lengths.

### `normalizeHostHandle` (lifted — `utils/hostHandle.ts`)

The function currently inlined at `components/podcast/v3/V3PodcastPage.tsx:573-586` is moved to a shared util. V3 imports from there. No behavior change.

### Nomination page (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`)

- Add `manageHostsOpen` state alongside `showLayoutModal` (line 1615).
- Build `hostHandles: [host_x_handle, additional_hosts?.[0]?.handle]`, pass through `useHostProfiles`, pass result to `HeroSection` as `hostProfiles`.
- Pass `onAddHostsClick={() => setManageHostsOpen(true)}` to `HeroSection`.
- Mount `<ManageHostsModal>` next to `<EditNominationLayoutModal>` at line 4305-4309.
- Pass `pageConfig`, `onPageConfigChange`, `onLayoutEditOpen`, `onManageHostsOpen` to `AdminEditButton`.
- Remove the standalone `<button>` at lines 3266-3274.

## Server change

**Single change** in `pages/api/v2/admin/speakers/[xHandle]/photo.ts`.

Today (lines 129-143) the handler runs `UPDATE reserved_profiles … WHERE x_handle ilike @handle` and `UPDATE profiles … WHERE x_handle ilike @handle`. If neither table has a row for that handle (a brand-new host with no dLogos presence yet), both updates silently no-op while the file is uploaded — leaving the public URL orphaned from the read path.

After both updates, query whether `reserved_profiles` has any row for `handleWithAt`. If not, upsert a minimal row:

```ts
const { data: existing } = await service
  .from("reserved_profiles")
  .select("id")
  .ilike("x_handle", handleWithAt)
  .maybeSingle();

if (!existing) {
  // Optional name field on the form; falls back to bare handle.
  const formNameField = Array.isArray(fields.name) ? fields.name[0] : fields.name;
  const fallbackName = (formNameField || handle).trim() || handle;
  await service.from("reserved_profiles").upsert(
    { x_handle: handleWithAt, image_url: publicUrl, first_name: fallbackName },
    { onConflict: "x_handle" },
  );
}
```

The exact column set (`first_name` vs `name`, presence of `source`) will be confirmed against the table at implementation time and adjusted to whatever columns exist. The principle — ensure a row exists so the read path resolves — is the load-bearing part.

The optional `name` form field consumed here is sent by the new `hostName` prop on `ReplaceSpeakerPhotoModal` (described under Components above). Existing call sites that don't pass `hostName` keep working — the upsert path simply falls back to the bare handle.

## Empty state and error handling

| Condition | Behavior |
|-----------|----------|
| Overlay flag OFF | Nothing rendered (existing) |
| Overlay flag ON, 0 hosts, non-admin | Nothing rendered |
| Overlay flag ON, 0 hosts, admin | Dashed-ring placeholder with `Plus` icon, opens modal on click |
| Overlay flag ON, 1 host with image | Single avatar, links to `/{handle}` |
| Overlay flag ON, 1 host, no image | Single avatar with initials fallback |
| Overlay flag ON, 2 hosts | Stack of two; each links to its own `/{handle}` |
| `useHostProfiles` SWR error | Treated as no image — falls back to initials. Console-logs but does not toast. |
| `PATCH /api/v2/podcasts` save error | Toast, modal stays open, retry possible |
| Image upload error | Toast, slot's `image_url` unchanged, host text save is independent |
| Invalid handle on save | Toast, save aborted, modal stays open |

## Scope

This spec covers only the nomination page. The V2 and V3 podcast page hero components keep their existing host editors — they're not migrated to share the new modal in this change, since they have different layout/UX constraints (inline editing, additional fields surrounding the host).

## Tests (non-negotiables only)

Per the user's saved test-scoping policy and explicit instruction for this work:

1. **`normalizeHostHandle` unit test** — covers the four supported input shapes (X handle, X URL, dLogos URL, garbage). Load-bearing because the same util is now used by the V3 hero and the new nomination modal; a regression here breaks both.
2. **Speaker photo handler upsert test** — when no `reserved_profiles` row exists for the handle, a row is created with the uploaded `image_url`. Load-bearing because without it, host images upload but never appear in the overlay.

No tests for `HostsAvatarStack` (presentational), `ManageHostsModal` (UI glue), `useHostProfiles` (thin SWR wrapper), or the `AdminEditButton` dropdown wiring (existing-pattern integration).

## Out of scope / follow-ups

- Renaming `showSpeakerOverlay` → `showHostOverlay` and the underlying `hero_speaker_overlay` config flag.
- Updating share image generators (`ensureGuestShareImageDefault`, etc. at `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:3296-3306`) to feature host(s) instead of/in addition to the guest. Today they take guest data only; revisiting that is a separate spec.
- Admin Seeding Tracker entries — host management is an admin tool, not a seeded section, so no entry in `components/admin/seedingTracker/sections.ts` is needed (per CLAUDE.md "Admin Seeding Tracker" rules, which scope to seedable page sections).
- Reusing `ManageHostsModal` from the V2/V3 podcast pages.
