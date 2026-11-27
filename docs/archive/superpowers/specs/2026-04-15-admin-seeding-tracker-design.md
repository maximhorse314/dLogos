# Admin Seeding Tracker — Design

**Status:** Approved for implementation planning
**Date:** 2026-04-15
**Owner:** @ankit

## Summary

Add a new **Seeding** tab to the admin dashboard (`pages/admin/index.tsx`) that shows a searchable, compact table of pages admins have seeded — podcasts, nominations/guest pages, and speaker profiles. Each row shows a dot-grid checklist of which seedable sections have content and when the page was last touched, sorted by recency. Everything is derived from existing data via one Postgres RPC — no new tables.

The goal is giving admins a single page-centric view to answer "what did we seed recently, and how complete is each touched page?" As new seedable sections ship, the checklist is extended in one TS constant and one RPC migration.

## Motivation

Admins currently seed content across many different tools (podcast page sections, nomination AI seeding, embedded media, deep dive links, topics, catalysts, updates, etc.) but have no unified view of:

- What pages have been seeded recently
- Which sections on each page have content and which are missing
- Where to find past seeding work

This creates blind spots — admins can't easily audit completeness or resume work on a page they started days ago. The tracker gives them a single searchable rollup, ordered by most recent seeding activity.

## Scope

### In scope

- New **Seeding** admin tab with compact dot-grid table
- Rows for podcasts, nominations, and speakers that have **≥1 seeded section**
- Per-page checklist of seedable sections (5 for podcasts, 5 for nominations, 2 for speakers)
- Search by name, handle, parent podcast name
- Type filter: All / Podcasts / Nominations / Speakers
- Sort by most recent seeded timestamp
- Click-through to the actual page

### Out of scope (v1)

- "Show unseeded pages" toggle / missing-section filter (could be added in v2)
- Per-admin attribution ("what did @user seed this week")
- Bulk "seed all" actions from the tracker
- CSV export / real-time updates

## Key Decisions

| Decision | Choice | Why |
|---|---|---|
| Data source | Derive from existing tables | Avoid new table drifting out of sync with actual content |
| Seeded definition | Has content (AI or manual) | Tracker measures coverage, not tool attribution |
| Row inclusion | Only pages with ≥1 seeded section | Recency sort is meaningless for unseeded pages; keeps it an audit view |
| Layout | Compact dot grid | Dense and scannable; fraction count gives at-a-glance completeness |
| Recency source | Single Postgres RPC aggregating `max(created_at / seeded_at)` across seedable tables | One query, DB does heavy lifting, consistent with existing `get_*` RPC pattern |
| Section metadata | Single TS constant as source of truth | One place to update when new sections ship |

## The Section Checklist

Single TS constant at `components/admin/seedingTracker/sections.ts`:

```ts
export const SEEDING_SECTIONS = {
  podcast: [
    { key: "categories",     label: "Categories",       icon: Tag },
    { key: "social_links",   label: "Social Links",     icon: Link2 },
    { key: "similar_pods",   label: "Similar Podcasts", icon: Podcast },
    { key: "clips",          label: "Clips",            icon: FileText },
    { key: "deep_dives",     label: "Deep Dives",       icon: BookOpen },
  ],
  nomination: [
    { key: "why_this_matters", label: "Why This Matters",  icon: Sparkles },
    { key: "topics",           label: "Topics & Questions", icon: MessageSquarePlus },
    { key: "comments",         label: "Comments",          icon: MessageSquare },
    { key: "updates",          label: "Updates",           icon: Newspaper },
    { key: "catalysts",        label: "Key Catalysts",     icon: Users },
  ],
  speaker: [
    { key: "bio",            label: "Bio",              icon: FileText },
    { key: "embedded_media", label: "Embedded Media",   icon: FileText },
  ],
} as const;
```

Frontend merges this with `section_flags` returned from the RPC to render dots. Adding a new section = add one entry here **and** one check in the RPC (enforced by the CLAUDE.md rule below).

## Data Layer — Single Postgres RPC

One new RPC in a new migration file. Uses three CTEs (one per page type), unioned, ordered by `last_seeded_at DESC`, filtered to rows with `sections_seeded > 0`, with a window-function total count for pagination.

```sql
CREATE OR REPLACE FUNCTION get_admin_seeding_overview(
  p_type   TEXT DEFAULT 'all',    -- 'all' | 'podcast' | 'nomination' | 'speaker'
  p_search TEXT DEFAULT NULL,     -- matches name, handle, parent podcast name (ILIKE)
  p_limit  INT  DEFAULT 50,
  p_offset INT  DEFAULT 0
)
RETURNS TABLE (
  page_id          UUID,
  page_type        TEXT,
  name             TEXT,
  subtitle         TEXT,           -- e.g. "@elonmusk" or "Lex Fridman Podcast"
  image_url        TEXT,
  href             TEXT,           -- "/podcasts/lex-fridman/guests/elonmusk" etc.
  section_flags    JSONB,          -- { categories: true, social_links: false, ... }
  sections_seeded  INT,
  sections_total   INT,
  last_seeded_at   TIMESTAMPTZ,
  total_count      BIGINT          -- COUNT(*) OVER () for pagination
);
```

### Per-section signals

| Page / Section | SQL signal |
|---|---|
| `podcast.categories` | `array_length(p.categories, 1) > 0` |
| `podcast.social_links` | `jsonb_array_length(p.social_links) > 0` |
| `podcast.similar_pods` | `jsonb_array_length(p.similar_podcasts) > 0` |
| `podcast.clips` | `EXISTS(podcast_embedded_media WHERE podcast_id=p.id AND asset_type='media' AND show_on_podcast=true)` |
| `podcast.deep_dives` | `EXISTS(podcast_embedded_media WHERE podcast_id=p.id AND asset_type='link' AND show_on_podcast=true)` |
| `nomination.why_this_matters` | `podcast_nomination_metadata.why_this_matters IS NOT NULL AND length(...)>0` |
| `nomination.topics` | `EXISTS(topics WHERE nomination's podcast_id+x_handle match)` |
| `nomination.comments` | `EXISTS(topic_comments joined to the nomination's topics)` |
| `nomination.updates` | `EXISTS(nomination_updates WHERE podcast_id+x_handle match)` |
| `nomination.catalysts` | `EXISTS(nomination_catalysts WHERE podcast_id+x_handle match)` |
| `speaker.bio` | `profiles.bio IS NOT NULL AND length(bio) > 0` |
| `speaker.embedded_media` | `EXISTS(podcast_embedded_media WHERE x_handle match AND show_on_speaker=true)` |

### Recency aggregation

`last_seeded_at` = `GREATEST(...)` over all seeded-section timestamps per page (using each source table's `created_at` or `seeded_at` where it exists — the most recent row per section). NULLs are ignored. Pages where all sections are unseeded have `last_seeded_at IS NULL` and are filtered out.

### Filtering & pagination

- `p_type = 'all'` returns all three CTEs unioned; otherwise returns only the matching type
- `p_search` applies `ILIKE '%q%'` to name and subtitle/handle columns; for nominations it also matches the parent podcast name
- Ordering: `last_seeded_at DESC NULLS LAST, page_type, name`
- `total_count` uses `COUNT(*) OVER ()` so pagination doesn't need a second round-trip

### Security

- Drop-and-recreate pattern in one new migration: `supabase/migrations/YYYYMMDDHHMMSS_admin_seeding_overview_rpc.sql`
- `GRANT EXECUTE` to `service_role` only
- Called exclusively from the admin API route, which gates on `isDLogosEmail`

## API Layer

One new admin-gated route.

### `GET /api/v2/admin/seeding-overview`

- Wrapped in `withApiSecurity` with admin-only check (`isDLogosEmail`)
- Query params: `type` (default `all`), `search` (optional), `limit` (default 50, max 100), `offset` (default 0)
- Calls the RPC via the service-role Supabase client
- Returns the standard envelope:

```json
{
  "success": true,
  "error": null,
  "data": {
    "rows": [ /* SeedingOverviewRow[] */ ],
    "total": 1234
  }
}
```

- Rate limit: `{ maxRequests: 60, windowMs: 60000 }`

### Shared type

Co-located with the component (or in `interfaces/admin.ts` if that pattern is already in use):

```ts
export interface SeedingOverviewRow {
  page_id: string;
  page_type: "podcast" | "nomination" | "speaker";
  name: string;
  subtitle: string;
  image_url: string | null;
  href: string;
  section_flags: Record<string, boolean>;
  sections_seeded: number;
  sections_total: number;
  last_seeded_at: string | null;
}
```

## Frontend — New Tab & Component

### Tab placement

`pages/admin/index.tsx` — add a new **"Seeding"** tab between **AI** and **Graphics** in both the mobile horizontal-scroll tabs and the desktop flex-wrap tabs. Use a `ClipboardCheck` (or `ListChecks`) lucide icon. Mirror the existing tab markup patterns exactly.

### Component: `components/admin/SeedingTrackerSection.tsx`

Structure:

```
<Card>
  <CardHeader>
    <CardTitle>Seeding Tracker</CardTitle>
    <CardDescription>Pages admins have seeded, newest first</CardDescription>
  </CardHeader>
  <CardContent>
    <SearchBar />                 <!-- debounced 300ms, matches SearchOverlay UX -->
    <TypeTabs />                  <!-- All | Podcasts | Nominations | Speakers -->
    <Table>
      <Row>                       <!-- compact dot-grid per the approved mockup -->
        <PageIdentity />          <!-- image + name + subtitle -->
        <TypeBadge />             <!-- "Podcast" | "Nomination" | "Speaker" -->
        <SectionDots />           <!-- green ✓ = seeded, gray — = empty; tooltip per dot -->
        <SectionsFraction />      <!-- "3/5" — green at 100%, amber otherwise -->
        <LastSeededRelative />    <!-- "2h ago" -->
      </Row>
      ...
    </Table>
    <LoadMoreButton />            <!-- 50 rows per page; offset pagination -->
  </CardContent>
</Card>
```

### Data fetching

SWR with the project-standard options (per CLAUDE.md):

```ts
const { data, error, isLoading } = useSWR(
  `/api/v2/admin/seeding-overview?type=${type}&search=${search}&limit=50&offset=${offset}`,
  fetcher,
  {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
  }
);
```

### Search

Debounced 300ms input (same pattern as `components/SearchOverlay.tsx`). Query is passed as the RPC's `p_search` param. No client-side filtering — the RPC handles it so pagination remains accurate.

### Row click

`next/router` push to the actual page, same conventions as `SearchOverlay`:

- Podcast → `/podcasts/{slug}`
- Nomination → `/podcasts/{slug}/guests/{handle}`
- Speaker → `/{username ?? x_handle_without_@}` (matches `SearchOverlay`'s fallback)

### Visual details

- **Dots**: 20px round, green `#22c55e` with white ✓ for seeded, gray `#374151` with `—` for empty
- **Tooltip**: shows section label on hover (from the TS constant)
- **Fraction badge**: `{sections_seeded}/{sections_total}` — green when full, amber otherwise
- **Last seeded**: relative time ("2h ago", "3d ago") via a lightweight formatter
- **Type badge**: color-coded (purple for nomination, blue for podcast, teal for speaker)

### States

- **Loading**: skeleton rows matching the existing `MetricsSection` skeleton pattern
- **Empty**: "No seeded pages yet" with subtle hint copy
- **Error**: red inline message with a retry button
- **No search results**: "No pages match '{query}'"

## CLAUDE.md Rule

Add a new subsection to `CLAUDE.md` under **Key Patterns** so future contributors keep the tracker in sync:

```markdown
### Admin Seeding Tracker

The admin dashboard has a **Seeding** tab (`components/admin/SeedingTrackerSection.tsx`) that shows which pages have which sections seeded. When adding a new seedable field/section to a podcast, nomination, or speaker page, you MUST also:

1. Add the section to `components/admin/seedingTracker/sections.ts` under the appropriate page type (`podcast` | `nomination` | `speaker`).
2. Add a matching flag computation to the `get_admin_seeding_overview` RPC in a new migration (drop-and-recreate pattern).
3. Include the section's `created_at` / `seeded_at` in the `GREATEST(...)` aggregate for `last_seeded_at`.

This keeps the admin tracker in sync with what's actually seedable.
```

## Error Handling & Edge Cases

- **RPC failures** → API returns `errorResponse(500, "Failed to load seeding overview")`, frontend renders retry UI
- **Orphaned references** (e.g., nomination's podcast deleted) → RPC uses `INNER JOIN` on `podcasts`, which naturally excludes rows with a missing parent
- **Long names** → `truncate` CSS class keeps rows single-line
- **Soft-deleted pages** → out of scope for v1; revisit if soft-delete ships

## Testing

- **RPC**: SQL test in the project's existing migration-test convention (or inline fixture test) seeding all three page types and asserting section flags + `last_seeded_at` ordering
- **API route**: integration test asserting admin-gating (non-admin → 403), envelope shape, `type`/`search` filter correctness
- **Component**: Storybook story with mocked data covering loading / empty / populated / error / no-search-results states
- **End-to-end**: Playwright smoke test against `localhost:3100` verifying the tab renders, search filters rows, and clicking a row navigates to the expected page

## Rollout

1. Migration → CI/CD pushes RPC to Supabase (per the project's migration rule — never apply DDL manually)
2. API route ships with the migration in the same PR
3. Frontend ships in the same PR — admin-gated so no feature-flag needed
4. CLAUDE.md update in the same PR so the maintenance rule is in effect from day one

## Future work (not this PR)

- "Show unseeded" toggle — flip the `HAVING sections_seeded > 0` filter off and surface incomplete pages
- "Missing section" filter — e.g., "nominations missing catalysts"
- Per-admin attribution column once audit tables land
- CSV export for bulk auditing
