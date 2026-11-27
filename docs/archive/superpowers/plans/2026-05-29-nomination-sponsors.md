# BLD-2162: Nomination Page Sponsors Prototype

## Summary
Add sponsor branding to nomination pages and share cards. Admin-curated, one sponsor per nomination, frontend-only prototype (no billing/self-serve).

## Pieces (build order, test each before moving on)

### Piece 1: Migration + Table
Create `nomination_sponsors` table.

**File:** `supabase/migrations/YYYYMMDDHHMMSS_nomination_sponsors.sql`

```sql
CREATE TABLE nomination_sponsors (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  podcast_id  uuid NOT NULL REFERENCES podcasts(id) ON DELETE CASCADE,
  x_handle    text NOT NULL,
  name        text NOT NULL,
  logo_url    text NOT NULL,
  link        text,
  accent_color text,        -- hex like #FF5500
  tagline     text,
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
```

- Unique index on `(podcast_id, lower(x_handle))` -- one sponsor per nomination
- updated_at trigger (same pattern as nomination_custom_share_templates)
- RLS: public read (anon + authenticated SELECT), service_role writes
- **Test:** migration applies clean on Supabase preview branch

### Piece 2: Admin API Endpoint
CRUD for attaching/updating/removing a sponsor.

**File:** `pages/api/v2/admin/podcasts/[id]/guests/[xHandle]/sponsor.ts`

- Reuse `_shared/adminGate.ts` pattern (requireAdmin, isDLogosEmail)
- **GET:** return sponsor row for (podcast_id, x_handle) or null
- **PUT:** upsert sponsor (name, logo_url, link, accent_color, tagline). Logo upload to seo-images bucket via formidable (same as share-templates [slot].ts). Or accept logo_url directly if already hosted.
- **DELETE:** remove sponsor row + optionally clean storage
- **Test:** curl against local dev -- create, read, update, delete

### Piece 3: Public Sponsor Data in Nomination Page
Surface sponsor data to the nomination page via existing metadata endpoint or a lightweight SWR hook.

**Option A (simpler):** Piggyback on the existing nomination metadata fetch. Add sponsor to getServerSideProps data.
**Option B:** Separate SWR hook `useNominationSponsor(podcastId, xHandle)` calling GET `/api/v2/podcasts/[id]/guests/[xHandle]/sponsor` (public read endpoint, not admin).

Going with **Option B** -- cleaner separation, no blast radius on existing metadata endpoint.

**File:** `pages/api/v2/podcasts/[id]/guests/[xHandle]/sponsor.ts` (public GET only)
**File:** `hooks/useNominationSponsor.ts`

- Public GET endpoint: withPublicReadApi, select from nomination_sponsors
- SWR hook: returns { sponsor, isLoading }
- **Test:** hit endpoint, verify SWR hook returns data

### Piece 4: Sponsor Section Component + Page Integration
Add "sponsor" as a new nomination section.

**Changes:**
1. `components/nomination/EditNominationLayoutModal.tsx`
   - Add `"sponsor"` to `NominationSectionId` union
   - Add to `SECTION_LABELS`: `sponsor: "Sponsor"`

2. `lib/nomination/defaults.ts`
   - Add `{ id: "sponsor", visible: false, order: 16 }` to DEFAULT_NOMINATION_SECTIONS

3. `components/nomination/NominationSponsorSection.tsx` (new)
   - Props: sponsor data (name, logo_url, link, accent_color, tagline), section title handlers
   - Renders: logo (via getProxiedImageUrl) + "Sponsored by {name}" + tagline
   - Link: target="_blank" rel="sponsored noopener noreferrer"
   - Optional accent_color border/highlight

4. `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`
   - Import useNominationSponsor hook
   - Add `case "sponsor":` to section switch (after "share")
   - Wire sponsor data to NominationSponsorSection

- **Test:** toggle sponsor section visible in admin layout modal, verify renders correctly with and without sponsor data

### Piece 5: Seeding Tracker Integration
Show sponsor status in admin seeding tracker.

**Changes:**
1. `components/admin/seedingTracker/sections.ts`
   - Add `{ key: "sponsor", label: "Sponsor" }` to nomination array

2. Migration: update `get_admin_seeding_overview` RPC
   - New CTE `nom_sponsor_ts` querying nomination_sponsors
   - New flag `'sponsor'` in nomination section_flags
   - Append to GREATEST(...) for last_seeded_at
   - LEFT JOIN in nomination_rows
   - sections_total 7 -> 8

- **Test:** seeding tracker shows sponsor column, reflects actual sponsor attachment state

### Piece 6: Share Card Sponsor Support
Add optional sponsor context to canvas-rendered share cards.

**Changes:**
1. `lib/canvas-share/types.ts`
   - Add to CanvasShareData:
     ```
     sponsorName?: string;
     sponsorLogoUrl?: string;
     sponsorAccentColor?: string;
     ```

2. `lib/canvas-share/images.ts`
   - Add sponsor logo to LoadedImages, load when sponsorLogoUrl present

3. `lib/canvas-share/draw-utils.ts`
   - New `drawSponsorFooter(ctx, images, sponsorName, accentColor)` helper
   - Slim bottom strip: "Sponsored by [logo] {name}"
   - Accent color drives the strip background or border

4. All 5 tone draw functions + draw-default:
   - Accept sponsor context from CanvasShareData
   - Call drawSponsorFooter when sponsor data present
   - Degrade cleanly when absent (no visual change)

5. `lib/canvas-share/generate.ts`
   - Pass sponsor context through to ensureGuestShareImages
   - GuestShareGenerationOpts gets sponsor fields

6. `lib/canvas-share/useEnsureShareImages.ts`
   - Thread sponsor data from hook caller

7. Nomination page: pass sponsor data to share image generation

- **Test:** generate share cards with and without sponsor -- verify footer appears/disappears, all 5 tones render correctly

### Piece 7: Custom Slot Images (c1-c9)
Already works via nomination_custom_share_templates. Brand-designed 1200x630 images uploaded to slots c1-c9, deep-linked via ?t=c{n}. No new code needed -- just document that sponsors can use existing slots for full brand takeover cards.

### Piece 8: Sponsor Tokens in HTML Templates
Add reserved tokens for custom HTML share card templates.

**Changes in** share template rendering/resolution:
- `{{sponsorName}}` -> sponsor.name
- `<img data-bind="sponsorLogoUrl">` -> sponsor.logo_url
- `data-bind-style="sponsorAccentColor:background-color"` -> sponsor.accent_color

- **Test:** create HTML template with sponsor tokens, verify they resolve

### Piece 9: OG Meta + Social Previews
Ensure sponsored share cards appear in social previews.

- OG image resolution already uses the canvas share system
- When sponsor is attached, share images get regenerated with sponsor footer
- Existing `?t=` param code and slot resolution unchanged
- Share page prewarm picks up new images automatically

- **Test:** share a sponsored nomination URL, verify OG preview shows sponsor branding

## File Change Summary
New files:
- `supabase/migrations/XXXXXX_nomination_sponsors.sql`
- `supabase/migrations/XXXXXX_seeding_overview_sponsors.sql`
- `pages/api/v2/admin/podcasts/[id]/guests/[xHandle]/sponsor.ts`
- `pages/api/v2/podcasts/[id]/guests/[xHandle]/sponsor.ts`
- `hooks/useNominationSponsor.ts`
- `components/nomination/NominationSponsorSection.tsx`

Modified files:
- `components/nomination/EditNominationLayoutModal.tsx` (union type + label)
- `lib/nomination/defaults.ts` (new default section)
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (new case + hook)
- `components/admin/seedingTracker/sections.ts` (new section meta)
- `lib/canvas-share/types.ts` (sponsor fields)
- `lib/canvas-share/images.ts` (sponsor logo loading)
- `lib/canvas-share/draw-utils.ts` (sponsor footer helper)
- `lib/canvas-share/draw-casual.ts` (sponsor footer call)
- `lib/canvas-share/draw-thoughtful.ts` (sponsor footer call)
- `lib/canvas-share/draw-rally.ts` (sponsor footer call)
- `lib/canvas-share/draw-hype.ts` (sponsor footer call)
- `lib/canvas-share/draw-default.ts` (sponsor footer call)
- `lib/canvas-share/generate.ts` (sponsor opts threading)
- `lib/canvas-share/useEnsureShareImages.ts` (sponsor opts threading)

## Out of Scope
- Billing/revenue share
- Sponsor self-serve login
- Multiple/rotating sponsors per nomination
- Podcast-level or platform-wide sponsors
- FTC disclosure (can add later with a simple label)
