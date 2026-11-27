# Campaign Social Feed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a per-campaign admin "Social Feed" — a reviewable firehose of shareable moments (vote milestones, notable fan comments, videos, admin-added catalyst/sponsor moments, and generic announcements) with AI-drafted copy and a downloadable share-card image, opened by drilling into a Seeding-tracker nomination row.

**Architecture:** Compute-on-read RPC (`get_campaign_social_feed`) UNIONs live auto-events keyed by `(podcast_id, x_handle)`; a thin `campaign_social_moments` overlay table stores admin-added moments + per-moment status/draft/card state; a `campaign_social_feed_config` table holds per-campaign milestone settings. Admin API endpoints (gated by a shared `requireAdmin`) merge auto-events with the overlay, generate AI copy (OpenAI `gpt-4o`, `json_object`), and persist actions. The UI reuses the existing share-card preview + `html-to-image` capture for visuals. Nothing auto-posts: sharing = copy text + download image.

**Tech Stack:** Next.js (Pages Router) + TypeScript, Supabase (Postgres + RLS + RPC), SWR, OpenAI SDK, `html-to-image`, jest + ts-jest + `node-mocks-http` + `@testing-library/react`. Spec: `docs/superpowers/specs/2026-05-29-campaign-social-feed-design.md`.

**Conventions used throughout:**
- `x_handle` canonical form = lowercase, no `@`. **Normalize with `normalizeXHandle()` (added in Task 5).** Do NOT use `extractNameFromXHandle()` (only strips one `@`, does not lowercase or trim) or `formatTwitterHandle()` (lowercases but re-adds `@`) — neither yields the canonical form. In SQL: `lower(replace(x_handle,'@',''))`.
- API responses use `successResponse()` / `errorResponse()` from `@/utils/apiHelpers`.
- Migrations live in `supabase/migrations/` and apply via CI/CD on merge to `main` — never applied manually. Guard DDL with `if not exists` / existence checks (prod has known drift).
- Test command: `npm test -- <path>` (jest). API-route tests mock `@/utils/apiSecurity`, `@/utils/auth`, `@/utils/utils`, `@/services/backendAuthService` (see Task 9 for the canonical shape).

---

## File Structure

**Database (migrations):**
- `supabase/migrations/20260529100000_campaign_social_moments.sql` — overlay table
- `supabase/migrations/20260529100001_campaign_social_feed_config.sql` — milestone config table
- `supabase/migrations/20260529100002_get_campaign_social_feed.sql` — the union RPC

**Shared backend:**
- `pages/api/v2/admin/_shared/adminGate.ts` — `requireAdmin` lifted here (Task 6)
- `interfaces/campaignSocialFeed.ts` — shared TS types for moments/config/API shapes
- `lib/social-feed/buildMomentContext.ts` — assembles AI prompt context for a moment
- `lib/social-feed/templateMap.ts` — moment_type → share-card template name + prop mapping

**API endpoints:**
- `pages/api/v2/admin/social-feed/index.ts` — `GET` merged feed
- `pages/api/v2/admin/social-feed/draft.ts` — `POST` AI copy
- `pages/api/v2/admin/social-feed/moments/index.ts` — `POST` create manual moment
- `pages/api/v2/admin/social-feed/moments/[id].ts` — `PATCH` update status/draft/card
- `pages/api/v2/admin/social-feed/config.ts` — `PUT` milestone settings

**Frontend:**
- `hooks/useCampaignSocialFeed.ts` — SWR hook
- `components/admin/socialFeed/SocialFeedModal.tsx`
- `components/admin/socialFeed/SocialFeedList.tsx`
- `components/admin/socialFeed/MomentCard.tsx`
- `components/admin/socialFeed/MomentDraftPanel.tsx`
- `components/admin/socialFeed/AddMomentDialog.tsx`
- `components/admin/socialFeed/MilestoneSettingsPopover.tsx`
- Modify: `components/admin/seedingTracker/SeedingTrackerRowMenu.tsx`, `SeedingTrackerRow.tsx`, `components/admin/SeedingTrackerSection.tsx` — wire entry point

---

## Phase 1 — Database

> Migrations can't be unit-tested in jest (no DB in the test runner). Verify each by applying to a local/branch Supabase with `npx supabase migration up` (or `npx supabase db reset`) and running the provided SQL sanity check in the Supabase SQL editor / `psql`. Real functional coverage comes from the endpoint tests (Phase 3) and end-to-end once merged. Do NOT apply DDL to prod manually — merge to `main` triggers the CI/CD `supabase db push`.

### Task 1: Migration — `campaign_social_moments` overlay table

**Files:**
- Create: `supabase/migrations/20260529100000_campaign_social_moments.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Campaign Social Feed: per-moment overlay + admin-added manual moments.
-- See docs/superpowers/specs/2026-05-29-campaign-social-feed-design.md
--
-- A "moment" is one shareable event for a nomination campaign, keyed by
-- (podcast_id, x_handle). Auto-events (milestones / comments / videos) are
-- computed on read by get_campaign_social_feed(); rows here are created LAZILY
-- only when an admin acts (draft / share / dismiss) or adds a manual moment.
--
-- moment_key is the stable identity that lets the overlay attach to an
-- auto-event: 'milestone:<n>', 'comment:<sigId>', 'video:<id>',
-- 'catalyst:<catalystId>', or 'manual:<uuid>' for admin-authored moments.
--
-- RLS: writes + admin reads go through the service-role client (RLS bypassed).
-- No anon/authenticated policies — nothing public reads this table.

create table if not exists public.campaign_social_moments (
  id               uuid primary key default gen_random_uuid(),
  podcast_id       uuid not null references public.podcasts(id) on delete cascade,
  x_handle         text not null,
  moment_key       text not null,
  moment_type      text not null,
  source           text not null default 'auto',
  status           text not null default 'new',
  payload          jsonb,
  draft_text       text,
  card_template_id uuid references public.share_card_templates(id) on delete set null,
  card_props       jsonb,
  shared_at        timestamptz,
  dismissed_at     timestamptz,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint campaign_social_moments_type_check
    check (moment_type in ('milestone','comment','video','catalyst','generic')),
  constraint campaign_social_moments_source_check
    check (source in ('auto','manual')),
  constraint campaign_social_moments_status_check
    check (status in ('new','drafted','shared','dismissed')),
  constraint campaign_social_moments_key_unique
    unique (podcast_id, x_handle, moment_key)
);

create index if not exists campaign_social_moments_campaign_idx
  on public.campaign_social_moments(podcast_id, x_handle);

create index if not exists campaign_social_moments_status_idx
  on public.campaign_social_moments(podcast_id, x_handle, status);

-- updated_at maintenance
create or replace function public.campaign_social_moments_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists campaign_social_moments_set_updated_at on public.campaign_social_moments;
create trigger campaign_social_moments_set_updated_at
  before update on public.campaign_social_moments
  for each row execute function public.campaign_social_moments_set_updated_at();

-- RLS
alter table public.campaign_social_moments enable row level security;
-- No anon/authenticated policies — service-role bypasses RLS for all access.
grant select, insert, update, delete on table public.campaign_social_moments to service_role;
```

- [ ] **Step 2: Apply locally and sanity-check**

Run: `npx supabase migration up` (against a local/branch DB).
Then in the SQL editor:

```sql
insert into public.campaign_social_moments (podcast_id, x_handle, moment_key, moment_type, source, status)
values ((select id from public.podcasts limit 1), 'saylor', 'milestone:200', 'milestone', 'auto', 'shared')
returning id, status, created_at;
-- expect one row; then:
update public.campaign_social_moments set status='dismissed' where moment_key='milestone:200';
-- expect updated_at > created_at (trigger fired). Clean up:
delete from public.campaign_social_moments where moment_key='milestone:200';
```

Expected: insert returns a row, update bumps `updated_at`, delete succeeds.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260529100000_campaign_social_moments.sql
git commit -m "feat(social-feed): add campaign_social_moments overlay table"
```

### Task 2: Migration — `campaign_social_feed_config` table

**Files:**
- Create: `supabase/migrations/20260529100001_campaign_social_feed_config.sql`

- [ ] **Step 1: Write the migration**

```sql
-- Campaign Social Feed: per-campaign milestone settings.
-- Absence of a row ⇒ defaults (first milestone at 200, then every +100).
-- Service-role only, same as campaign_social_moments.

create table if not exists public.campaign_social_feed_config (
  id                 uuid primary key default gen_random_uuid(),
  podcast_id         uuid not null references public.podcasts(id) on delete cascade,
  x_handle           text not null,
  milestone_start    int not null default 200,
  milestone_interval int not null default 100,
  created_by         uuid references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint campaign_social_feed_config_start_check    check (milestone_start >= 1),
  constraint campaign_social_feed_config_interval_check check (milestone_interval >= 1),
  constraint campaign_social_feed_config_key_unique      unique (podcast_id, x_handle)
);

create or replace function public.campaign_social_feed_config_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists campaign_social_feed_config_set_updated_at on public.campaign_social_feed_config;
create trigger campaign_social_feed_config_set_updated_at
  before update on public.campaign_social_feed_config
  for each row execute function public.campaign_social_feed_config_set_updated_at();

alter table public.campaign_social_feed_config enable row level security;
grant select, insert, update, delete on table public.campaign_social_feed_config to service_role;
```

- [ ] **Step 2: Apply locally and sanity-check**

Run: `npx supabase migration up`. Then:

```sql
insert into public.campaign_social_feed_config (podcast_id, x_handle, milestone_start, milestone_interval)
values ((select id from public.podcasts limit 1), 'saylor', 250, 250)
on conflict (podcast_id, x_handle) do update set milestone_interval = excluded.milestone_interval
returning milestone_start, milestone_interval;
delete from public.campaign_social_feed_config where x_handle='saylor';
```

Expected: upsert returns `250, 250`.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260529100001_campaign_social_feed_config.sql
git commit -m "feat(social-feed): add campaign_social_feed_config table"
```

### Task 3: Migration — `get_campaign_social_feed` RPC

**Files:**
- Create: `supabase/migrations/20260529100002_get_campaign_social_feed.sql`

The RPC returns auto-events only (overlay merge happens in the API). `current_count` = number of `nomination_signatures` for the canonical pair. Milestone rows are generated from `p_milestone_start` / `p_milestone_interval` for every threshold `<= current_count`.

- [ ] **Step 1: Write the migration**

```sql
-- Campaign Social Feed: compute-on-read auto-event union for ONE nomination
-- campaign, keyed by (podcast_id, x_handle). Mirrors the union shape of
-- get_user_activity_feed but keyed by campaign instead of user.
--
-- Returns auto-events only (milestone/comment/video/catalyst). The API merges
-- these with the campaign_social_moments overlay + manual moments.
--
-- moment_key values are stable so the overlay can attach:
--   milestone:<threshold> | comment:<signature_id> | video:<video_id> | catalyst:<catalyst_id>

drop function if exists public.get_campaign_social_feed(uuid, text, int, int, int, int);
create function public.get_campaign_social_feed(
  p_podcast_id        uuid,
  p_x_handle          text,
  p_milestone_start   int default 200,
  p_milestone_interval int default 100,
  p_limit             int default 100,
  p_offset            int default 0
)
returns table (
  moment_type text,
  moment_key  text,
  occurred_at timestamptz,
  title       text,
  summary     text,
  payload     jsonb
) language sql stable as $$
  with norm as (
    select lower(replace(p_x_handle, '@', '')) as h
  ),
  sigs as (
    select s.*
    from public.nomination_signatures s, norm
    where s.podcast_id = p_podcast_id
      and lower(replace(s.x_handle, '@', '')) = norm.h
  ),
  vote_count as (
    select count(*)::int as n from sigs
  ),
  -- rank signatures chronologically so milestone N can carry the timestamp of
  -- the signature that actually crossed it (otherwise milestones float to the
  -- top of the feed on every read).
  sigs_ranked as (
    select s.id, s.created_at,
           row_number() over (order by s.created_at asc, s.id asc) as rn
    from sigs s
  ),
  -- one milestone row per crossed threshold (<= current count)
  milestones as (
    select
      'milestone'::text as moment_type,
      'milestone:' || g.threshold as moment_key,
      coalesce(
        (select sr.created_at from sigs_ranked sr where sr.rn = g.threshold),
        (select max(created_at) from sigs)
      ) as occurred_at,
      (g.threshold || ' votes reached') as title,
      ('This campaign has passed ' || g.threshold || ' votes.') as summary,
      jsonb_build_object('threshold', g.threshold, 'current_count', (select n from vote_count)) as payload
    from generate_series(
      p_milestone_start,
      greatest(p_milestone_start, (select n from vote_count)),
      p_milestone_interval
    ) as g(threshold)
    where (select n from vote_count) >= g.threshold
  ),
  comments as (
    select
      'comment'::text as moment_type,
      'comment:' || s.id as moment_key,
      s.created_at as occurred_at,
      (coalesce(nullif(trim(s.display_name), ''), trim(s.first_name || ' ' || s.last_name)) || ' commented') as title,
      s.comment as summary,
      jsonb_build_object(
        'signature_id', s.id,
        'signer_name', coalesce(nullif(trim(s.display_name), ''), trim(s.first_name || ' ' || s.last_name)),
        'signer_x_handle', lower(replace(s.x_handle, '@', '')),
        'comment', s.comment,
        'signature_number', s.signature_number,
        'is_featured', s.is_featured
      ) as payload
    from sigs s
    where s.comment is not null and length(trim(s.comment)) > 0
    order by s.is_featured desc, length(s.comment) desc, s.created_at desc
    limit 50
  ),
  videos as (
    select
      'video'::text as moment_type,
      'video:' || v.id as moment_key,
      v.created_at as occurred_at,
      'New video submission' as title,
      null::text as summary,
      jsonb_build_object(
        'video_id', v.id,
        'mux_playback_id', v.mux_playback_id,
        'thumbnail_url', v.thumbnail_url,
        'signer_name', (
          select coalesce(nullif(trim(s2.display_name), ''), trim(s2.first_name || ' ' || s2.last_name))
          from public.nomination_signatures s2 where s2.id = v.signature_id
        )
      ) as payload
    from public.nomination_videos v, norm
    where v.podcast_id = p_podcast_id
      and lower(replace(v.x_handle, '@', '')) = norm.h
      and v.status = 'ready'
      and v.moderation_status = 'approved'
  ),
  catalysts as (
    select
      'catalyst'::text as moment_type,
      'catalyst:' || c.id as moment_key,
      c.created_at as occurred_at,
      (c.name || ' joined as a catalyst') as title,
      c.descriptor as summary,
      jsonb_build_object(
        'catalyst_id', c.id,
        'name', c.name,
        'x_handle', lower(replace(c.x_handle, '@', '')),
        'descriptor', c.descriptor,
        'image_url', c.image_url,
        'social_url', c.social_url
      ) as payload
    from public.nomination_catalysts c, norm
    where c.podcast_id = p_podcast_id
      and lower(replace(c.x_handle, '@', '')) = norm.h
  ),
  unioned as (
    select * from milestones
    union all select * from comments
    union all select * from videos
    union all select * from catalysts
  )
  select moment_type, moment_key, occurred_at, title, summary, payload
  from unioned
  order by occurred_at desc, moment_key desc
  limit p_limit offset p_offset;
$$;

grant execute on function public.get_campaign_social_feed(uuid, text, int, int, int, int) to service_role;
```

- [ ] **Step 2: Apply locally and sanity-check**

Run: `npx supabase migration up`. Then against a campaign with signatures (replace the ids):

```sql
select moment_type, moment_key, title
from public.get_campaign_social_feed(
  (select id from public.podcasts limit 1), 'saylor', 200, 100, 100, 0
);
-- expect: milestone rows for each crossed threshold, comment rows for signatures
-- with non-empty comments, plus any approved videos / catalysts. Verify
-- moment_key formatting (e.g. 'milestone:200', 'comment:<uuid>').
```

Expected: rows return without error; milestone keys match crossed thresholds.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260529100002_get_campaign_social_feed.sql
git commit -m "feat(social-feed): add get_campaign_social_feed RPC"
```

### Task 4: Seed share-card templates (via existing admin Share Cards UI)

> **SUPERSEDED / EXPANDED during design review.** The template set grew from 5 to
> **8 types × 4 themes (purple/black/white/gold) = 32 templates**, generator-driven.
> See `docs/social-feed-templates/README.md` + `scripts/social-feed-templates/generate.mjs`
> (approved previews) for the current source of truth, token map, and ship steps.
> The 5-row table below is the original minimal plan; follow the README for the
> real set. `templateMap` should suggest the `-purple` variant per moment type.

The share-card system is an admin-authoring tool, so create these through the existing **Share Cards** tab rather than a DDL migration. Each template's `name` is the stable key the API maps moment types to (see Task 7 `templateMap.ts`). Use the existing template editor (`/admin` → Share Cards → New template), set **is_public = true** so the public render endpoint can serve them, and use these exact names + bindings:

| Template `name` | moment_type | Required bindings (token · source) |
|-----------------|-------------|-------------------------------------|
| `social-milestone` | milestone | `voteCount`·computed, `guestName`·nomination, `podcastName`·nomination, `guestImageUrl`·nomination, `threshold`·manual |
| `social-quote` | comment | `quote`·manual, `signerName`·manual, `guestName`·nomination, `podcastName`·nomination |
| `social-video` | video | `thumbnailUrl`·manual, `guestName`·nomination, `podcastName`·nomination |
| `social-catalyst` | catalyst | `catalystName`·manual, `descriptor`·manual, `catalystImageUrl`·manual, `guestName`·nomination |
| `social-generic` | generic | `headline`·manual, `body`·manual, `podcastName`·nomination, `guestName`·nomination |

- [ ] **Step 1: Author the `social-milestone` reference template**

In the template editor, name it `social-milestone`, paste this HTML (1200×630), add the bindings from the table above, save, and toggle **is_public** on:

```html
<!doctype html>
<html><head><meta charset="utf-8"><style>
  *{margin:0;box-sizing:border-box}
  body{width:1200px;height:630px;font-family:Inter,system-ui,sans-serif;
       background:linear-gradient(135deg,#0b0b12,#1a1030);color:#fff;
       display:flex;flex-direction:column;justify-content:center;padding:80px}
  .count{font-size:160px;font-weight:800;line-height:1;
         background:linear-gradient(90deg,#f5c451,#f59e0b,#d97706);
         -webkit-background-clip:text;background-clip:text;color:transparent}
  .label{font-size:40px;font-weight:600;margin-top:8px;opacity:.9}
  .sub{display:flex;align-items:center;gap:20px;margin-top:48px}
  .sub img{width:96px;height:96px;border-radius:14px;object-fit:cover}
  .sub .meta{font-size:32px;line-height:1.3}
  .sub .meta b{font-weight:700}
</style></head><body>
  <div class="count">{{voteCount}}</div>
  <div class="label">votes and climbing</div>
  <div class="sub">
    <img src="{{guestImageUrl}}" alt="">
    <div class="meta"><b>{{guestName}}</b><br>on {{podcastName}}</div>
  </div>
</body></html>
```

- [ ] **Step 2: Author the remaining four templates**

Repeat for `social-quote`, `social-video`, `social-catalyst`, `social-generic` using the same 1200×630 frame and the bindings in the table. Each must use only the listed tokens. Concrete bodies:
- `social-quote`: large centered `“{{quote}}”` (max ~`font-size:64px`), with `— {{signerName}}` beneath and `{{guestName}} · {{podcastName}}` as a small footer.
- `social-video`: full-bleed `{{thumbnailUrl}}` as `background-size:cover` with a dark gradient overlay, a play-triangle glyph centered, and `{{guestName}} · {{podcastName}}` bottom-left.
- `social-catalyst`: `{{catalystImageUrl}}` avatar (circle, 140px) left, `{{catalystName}}` (bold 56px) + `{{descriptor}}` (32px, opacity .8) right, footer `backing {{guestName}}`.
- `social-generic`: `{{headline}}` (bold 72px), `{{body}}` (36px, opacity .9, max 3 lines), footer `{{guestName}} · {{podcastName}}`.

- [ ] **Step 3: Verify**

Confirm all 5 appear in the Share Cards gallery and each renders without missing-token errors in its live preview. No commit (data, not code).

---

## Phase 2 — Shared types & admin gate

### Task 5: Shared types & `normalizeXHandle` helper

**Files:**
- Create: `interfaces/campaignSocialFeed.ts`
- Modify: `utils/utils.ts` (add `normalizeXHandle`)
- Test: `utils/__tests__/normalizeXHandle.test.ts`

Pure type definitions consumed by every endpoint, the hook, and the components, plus the canonical handle normalizer every endpoint will use. (`extractNameFromXHandle` is NOT canonical — it leaves case intact and only strips a single `@` — so a dedicated normalizer is required to keep DB keys and tests aligned.)

- [ ] **Step 1: Write the types**

```typescript
export type MomentType = "milestone" | "comment" | "video" | "catalyst" | "generic";
export type MomentStatus = "new" | "drafted" | "shared" | "dismissed";
export type MomentSource = "auto" | "manual";

/** A single shareable moment as returned by GET /api/v2/admin/social-feed. */
export interface SocialMoment {
  momentType: MomentType;
  momentKey: string;          // stable identity, e.g. "milestone:200" | "manual:<uuid>"
  source: MomentSource;
  status: MomentStatus;       // "new" when no overlay row exists yet
  occurredAt: string;         // ISO 8601
  title: string;
  summary: string | null;
  payload: Record<string, unknown>;
  // Overlay fields (null until an admin acts on the moment):
  overlayId: string | null;
  draftText: string | null;
  cardTemplateId: string | null;
  cardProps: Record<string, unknown> | null;
  sharedAt: string | null;
}

export interface CampaignSocialFeedConfig {
  milestoneStart: number;     // default 200
  milestoneInterval: number;  // default 100
}

export interface SocialFeedResponse {
  moments: SocialMoment[];
  config: CampaignSocialFeedConfig;
}

/** Body for POST /api/v2/admin/social-feed/draft. */
export interface DraftRequest {
  podcastSlug: string;
  xHandle: string;
  moment: Pick<SocialMoment, "momentType" | "momentKey" | "payload">;
}

export interface DraftResponse {
  text: string;
  hashtags: string[];
  suggestedTemplateKey: string;            // one of the Task 4 template names
  cardProps: Record<string, string>;       // share-card binding props, built server-side
}

/** Body for POST /api/v2/admin/social-feed/moments. */
export type CreateMomentRequest =
  | {
      momentType: "catalyst";
      podcastSlug: string;
      xHandle: string;
      name: string;
      catalystXHandle?: string;
      descriptor?: string;
      imageUrl?: string;
      socialUrl?: string;
      alsoAddToCatalysts?: boolean;
    }
  | {
      momentType: "generic";
      podcastSlug: string;
      xHandle: string;
      headline: string;
      body: string;
    };

/** Body for PATCH /api/v2/admin/social-feed/moments/[id]. */
export interface UpdateMomentRequest {
  // identity for upsert when no overlay row exists yet:
  podcastSlug: string;
  xHandle: string;
  momentKey: string;
  momentType: MomentType;
  status?: MomentStatus;
  draftText?: string;
  cardTemplateId?: string | null;
  cardProps?: Record<string, unknown> | null;
}
```

- [ ] **Step 2: Write the failing test for `normalizeXHandle`**

```typescript
import { normalizeXHandle } from "@/utils/utils";

describe("normalizeXHandle", () => {
  it("strips leading @, trims, and lowercases", () => {
    expect(normalizeXHandle("@Saylor")).toBe("saylor");
    expect(normalizeXHandle("  @MichaelSaylor ")).toBe("michaelsaylor");
    expect(normalizeXHandle("saylor")).toBe("saylor");
    expect(normalizeXHandle("@@saylor")).toBe("saylor");
  });
  it("returns empty string for null/empty", () => {
    expect(normalizeXHandle(null)).toBe("");
    expect(normalizeXHandle(undefined)).toBe("");
    expect(normalizeXHandle("@")).toBe("");
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `npm test -- utils/__tests__/normalizeXHandle.test.ts`
Expected: FAIL ("normalizeXHandle is not a function").

- [ ] **Step 4: Implement `normalizeXHandle` in `utils/utils.ts`**

Add (near `formatTwitterHandle`):

```typescript
/**
 * Canonical x_handle form used as a DB key: trimmed, leading '@'(s) removed,
 * lowercased. Unlike extractNameFromXHandle (case-preserving) and
 * formatTwitterHandle (re-adds '@'), this is the value we store and query on.
 */
export function normalizeXHandle(handle?: string | null): string {
  return (handle ?? "").trim().replace(/^@+/, "").toLowerCase();
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `npm test -- utils/__tests__/normalizeXHandle.test.ts`
Expected: PASS.

- [ ] **Step 6: Verify types compile**

Run: `npx tsc --noEmit` (or rely on the next task's build).
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add interfaces/campaignSocialFeed.ts utils/utils.ts utils/__tests__/normalizeXHandle.test.ts
git commit -m "feat(social-feed): add shared types + normalizeXHandle helper"
```

### Task 6: Lift `requireAdmin` to a shared location

`requireAdmin` currently lives in `pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts` and is needed by the new social-feed endpoints. Move it to a shared path and re-point the existing importers. No behavior change.

**Files:**
- Create: `pages/api/v2/admin/_shared/adminGate.ts`
- Modify: `pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts` (becomes a re-export)
- Modify importers of the old path (find in Step 1)

- [ ] **Step 1: Find all importers of the old gate**

Run: `grep -rl "share-cards/templates/_shared/adminGate" pages/`
Note each file — they'll be re-pointed in Step 4.

- [ ] **Step 2: Create the shared gate (move the file contents verbatim)**

Copy the entire current contents of `pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts` into `pages/api/v2/admin/_shared/adminGate.ts` unchanged (it already imports everything via `@/` aliases, so no path edits are needed).

- [ ] **Step 3: Turn the old path into a re-export (back-compat for any missed importer)**

Replace the old file's contents with:

```typescript
export { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
```

- [ ] **Step 4: Re-point importers**

For each file from Step 1, change the import to:

```typescript
import { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
```

- [ ] **Step 5: Verify existing share-card tests still pass**

Run: `npm test -- pages/api/v2/admin`
Expected: PASS (no regressions).

- [ ] **Step 6: Commit**

```bash
git add pages/api/v2/admin/_shared/adminGate.ts pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts pages/
git commit -m "refactor(admin): lift requireAdmin to shared admin gate"
```

---

## Phase 3 — Backend lib + API endpoints

### Task 7: `templateMap` — moment → share-card template name + props

**Files:**
- Create: `lib/social-feed/templateMap.ts`
- Test: `lib/social-feed/__tests__/templateMap.test.ts`

Maps a moment type to one of the Task 4 template `name`s, and builds the binding props for that template from the moment payload + `NominationContext`.

- [ ] **Step 1: Write the failing test**

```typescript
import { templateNameForMoment, buildCardProps } from "../templateMap";
import type { NominationContext } from "@/lib/admin-share-cards/types";

const ctx: NominationContext = {
  podcastSlug: "jre", xHandle: "saylor", guestName: "Michael Saylor",
  podcastName: "The Joe Rogan Experience", guestImageUrl: "https://img/g.png",
  podcastImageUrl: "https://img/p.png", voteCount: 1200, fanAvatarUrls: [],
};

describe("templateMap", () => {
  it("maps each moment type to its template name", () => {
    expect(templateNameForMoment("milestone")).toBe("social-milestone");
    expect(templateNameForMoment("comment")).toBe("social-quote");
    expect(templateNameForMoment("video")).toBe("social-video");
    expect(templateNameForMoment("catalyst")).toBe("social-catalyst");
    expect(templateNameForMoment("generic")).toBe("social-generic");
  });

  it("builds milestone props from payload + context", () => {
    const props = buildCardProps("milestone", { threshold: 1000, current_count: 1200 }, ctx);
    expect(props).toMatchObject({
      voteCount: "1200", threshold: "1000",
      guestName: "Michael Saylor", podcastName: "The Joe Rogan Experience",
      guestImageUrl: "https://img/g.png",
    });
  });

  it("builds quote props from a comment payload", () => {
    const props = buildCardProps("comment", { comment: "Need this convo!", signer_name: "Jane" }, ctx);
    expect(props).toMatchObject({ quote: "Need this convo!", signerName: "Jane", guestName: "Michael Saylor" });
  });

  it("builds generic props from headline/body payload", () => {
    const props = buildCardProps("generic", { headline: "Sponsor joined", body: "Acme is in." }, ctx);
    expect(props).toMatchObject({ headline: "Sponsor joined", body: "Acme is in.", podcastName: "The Joe Rogan Experience" });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- lib/social-feed/__tests__/templateMap.test.ts`
Expected: FAIL ("Cannot find module '../templateMap'").

- [ ] **Step 3: Implement**

```typescript
import type { MomentType } from "@/interfaces/campaignSocialFeed";
import type { NominationContext } from "@/lib/admin-share-cards/types";

const TEMPLATE_BY_TYPE: Record<MomentType, string> = {
  milestone: "social-milestone",
  comment: "social-quote",
  video: "social-video",
  catalyst: "social-catalyst",
  generic: "social-generic",
};

export function templateNameForMoment(type: MomentType): string {
  return TEMPLATE_BY_TYPE[type];
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

export function buildCardProps(
  type: MomentType,
  payload: Record<string, unknown>,
  ctx: NominationContext
): Record<string, string> {
  const base = {
    guestName: ctx.guestName,
    podcastName: ctx.podcastName,
    guestImageUrl: ctx.guestImageUrl ?? "",
    voteCount: String(ctx.voteCount ?? 0),
  };
  switch (type) {
    case "milestone":
      return { ...base, threshold: str(payload.threshold) };
    case "comment":
      return { ...base, quote: str(payload.comment), signerName: str(payload.signer_name) };
    case "video":
      return { ...base, thumbnailUrl: str(payload.thumbnail_url) };
    case "catalyst":
      return {
        ...base,
        catalystName: str(payload.name),
        descriptor: str(payload.descriptor),
        catalystImageUrl: str(payload.image_url),
      };
    case "generic":
      return { ...base, headline: str(payload.headline), body: str(payload.body) };
  }
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- lib/social-feed/__tests__/templateMap.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/social-feed/templateMap.ts lib/social-feed/__tests__/templateMap.test.ts
git commit -m "feat(social-feed): add moment→template prop mapper"
```

### Task 8: `buildMomentContext` — AI prompt builder

**Files:**
- Create: `lib/social-feed/buildMomentContext.ts`
- Test: `lib/social-feed/__tests__/buildMomentContext.test.ts`

Produces the user-prompt string handed to OpenAI, embedding campaign + moment facts. Pure function so it's trivially testable.

- [ ] **Step 1: Write the failing test**

```typescript
import { buildMomentPrompt } from "../buildMomentContext";
import type { NominationContext } from "@/lib/admin-share-cards/types";

const ctx: NominationContext = {
  podcastSlug: "jre", xHandle: "saylor", guestName: "Michael Saylor",
  podcastName: "The Joe Rogan Experience", guestImageUrl: undefined,
  podcastImageUrl: undefined, voteCount: 1200, fanAvatarUrls: [],
};

describe("buildMomentPrompt", () => {
  it("includes campaign facts and the moment summary", () => {
    const p = buildMomentPrompt("milestone", { threshold: 1000, current_count: 1200 }, ctx);
    expect(p).toContain("Michael Saylor");
    expect(p).toContain("The Joe Rogan Experience");
    expect(p).toContain("1000");
    expect(p).toContain("1200");
  });

  it("includes the comment text for comment moments", () => {
    const p = buildMomentPrompt("comment", { comment: "We need this!" }, ctx);
    expect(p).toContain("We need this!");
  });

  it("asks for JSON with text, hashtags, suggestedTemplateKey", () => {
    const p = buildMomentPrompt("generic", { headline: "X", body: "Y" }, ctx);
    expect(p).toMatch(/hashtags/);
    expect(p).toMatch(/suggestedTemplateKey/);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- lib/social-feed/__tests__/buildMomentContext.test.ts`
Expected: FAIL ("Cannot find module '../buildMomentContext'").

- [ ] **Step 3: Implement**

```typescript
import type { MomentType } from "@/interfaces/campaignSocialFeed";
import type { NominationContext } from "@/lib/admin-share-cards/types";
import { templateNameForMoment } from "./templateMap";

function momentFacts(type: MomentType, payload: Record<string, unknown>): string {
  switch (type) {
    case "milestone":
      return `The campaign just passed ${payload.threshold} votes (currently ${payload.current_count}).`;
    case "comment":
      return `A supporter left this comment: "${payload.comment ?? ""}".`;
    case "video":
      return `A supporter submitted a video backing this nomination.`;
    case "catalyst":
      return `${payload.name ?? "A notable figure"} (${payload.descriptor ?? "supporter"}) just amplified the campaign.`;
    case "generic":
      return `${payload.headline ?? ""}. ${payload.body ?? ""}`.trim();
  }
}

export function buildMomentPrompt(
  type: MomentType,
  payload: Record<string, unknown>,
  ctx: NominationContext
): string {
  return [
    `You are a social media manager for dLogos, where fans rally to get a guest onto a podcast.`,
    `CAMPAIGN: Get ${ctx.guestName} (@${ctx.xHandle}) on ${ctx.podcastName}. Current votes: ${ctx.voteCount}.`,
    `MOMENT: ${momentFacts(type, payload)}`,
    ``,
    `Write a punchy, human tweet (max 270 chars) celebrating this moment and driving more votes.`,
    `Rules: no em dashes; sound human, not corporate; at most 2 hashtags; do not invent facts.`,
    ``,
    `Return ONLY a JSON object with this exact shape:`,
    `{ "text": string, "hashtags": string[], "suggestedTemplateKey": string }`,
    `Set "suggestedTemplateKey" to "${templateNameForMoment(type)}".`,
  ].join("\n");
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- lib/social-feed/__tests__/buildMomentContext.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/social-feed/buildMomentContext.ts lib/social-feed/__tests__/buildMomentContext.test.ts
git commit -m "feat(social-feed): add AI prompt builder"
```

### Task 9: `GET /api/v2/admin/social-feed` — merged feed

**Files:**
- Create: `pages/api/v2/admin/social-feed/index.ts`
- Test: `pages/api/v2/admin/social-feed/__tests__/index.test.ts`

Resolves `podcast_id` from `podcastSlug`, reads milestone config (defaults 200/100), calls the RPC for auto-events, reads the overlay, merges, applies the status filter, returns `{ moments, config }`.

This task defines the **canonical API test shape** reused by Tasks 10–13: mock the shared admin gate to return a fake service client whose `from()` / `rpc()` are jest fns.

- [ ] **Step 1: Write the failing test**

```typescript
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../index";

const rpcMock = jest.fn();
const fromMock = jest.fn();
const serviceClient = { rpc: rpcMock, from: fromMock };

jest.mock("@/pages/api/v2/admin/_shared/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient })),
}));

function mockPodcastLookup(podcastId: string | null) {
  // .from("podcasts").select("id").eq("slug", ...).single()
  return {
    select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: podcastId ? { id: podcastId } : null, error: null }) }) }),
  };
}
function mockConfigLookup(row: any) {
  // .from("campaign_social_feed_config").select(...).eq().eq().maybeSingle()
  return {
    select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: row, error: null }) }) }) }),
  };
}
function mockOverlayLookup(rows: any[]) {
  // .from("campaign_social_moments").select("*").eq().eq()
  return { select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: rows, error: null }) }) }) };
}

describe("GET /api/v2/admin/social-feed", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fromMock.mockImplementation((table: string) => {
      if (table === "podcasts") return mockPodcastLookup("pod-1");
      if (table === "campaign_social_feed_config") return mockConfigLookup(null);
      if (table === "campaign_social_moments") return mockOverlayLookup([
        { id: "ov-1", moment_key: "milestone:200", status: "shared", draft_text: "yay",
          card_template_id: null, card_props: null, shared_at: "2026-05-01T00:00:00Z",
          moment_type: "milestone", source: "auto", payload: null, occurred_at: null, created_at: "2026-05-01T00:00:00Z" },
        { id: "ov-2", moment_key: "manual:abc", status: "new", draft_text: null,
          card_template_id: null, card_props: null, shared_at: null,
          moment_type: "generic", source: "manual", payload: { headline: "Sponsor joined", body: "Acme" },
          occurred_at: "2026-05-02T00:00:00Z", created_at: "2026-05-02T00:00:00Z" },
      ]);
      return {};
    });
    rpcMock.mockResolvedValue({
      data: [
        { moment_type: "milestone", moment_key: "milestone:200", occurred_at: "2026-04-01T00:00:00Z",
          title: "200 votes reached", summary: "Passed 200.", payload: { threshold: 200, current_count: 240 } },
        { moment_type: "comment", moment_key: "comment:c1", occurred_at: "2026-04-05T00:00:00Z",
          title: "Jane commented", summary: "Need this!", payload: { comment: "Need this!" } },
      ],
      error: null,
    });
  });

  function call(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query });
    return handler(req, res).then(() => res);
  }

  it("merges auto-events with overlay status and appends manual moments", async () => {
    const res = await call({ podcastSlug: "jre", xHandle: "saylor" });
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    const byKey = Object.fromEntries(body.data.moments.map((m: any) => [m.momentKey, m]));
    expect(byKey["milestone:200"].status).toBe("shared");      // overlay applied
    expect(byKey["milestone:200"].draftText).toBe("yay");
    expect(byKey["comment:c1"].status).toBe("new");            // no overlay → default
    expect(byKey["manual:abc"]).toBeTruthy();                  // manual appended
    expect(body.data.config).toEqual({ milestoneStart: 200, milestoneInterval: 100 });
  });

  it("filters by status when provided", async () => {
    const res = await call({ podcastSlug: "jre", xHandle: "saylor", status: "shared" });
    const body = JSON.parse(res._getData());
    expect(body.data.moments.every((m: any) => m.status === "shared")).toBe(true);
  });

  it("404s when the podcast slug does not resolve", async () => {
    fromMock.mockImplementation((t: string) => (t === "podcasts" ? mockPodcastLookup(null) : {}));
    const res = await call({ podcastSlug: "nope", xHandle: "saylor" });
    expect(res._getStatusCode()).toBe(404);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- pages/api/v2/admin/social-feed/__tests__/index.test.ts`
Expected: FAIL ("Cannot find module '../index'").

- [ ] **Step 3: Implement**

```typescript
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { normalizeXHandle } from "@/utils/utils";
import type { ApiResponse } from "@/types/api";
import type {
  SocialMoment, SocialFeedResponse, MomentStatus, MomentType, MomentSource,
} from "@/interfaces/campaignSocialFeed";

const QuerySchema = z.object({
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  status: z.enum(["active", "new", "drafted", "shared", "dismissed", "all"]).optional().default("all"),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid query: ${parsed.error.message}`));
  const { podcastSlug, status, limit, offset } = parsed.data;
  const xHandle = normalizeXHandle(parsed.data.xHandle); // canonical lowercase no-@

  const { data: podcast } = await serviceClient.from("podcasts").select("id").eq("slug", podcastSlug).single();
  if (!podcast) return res.status(404).json(errorResponse("Campaign (podcast slug) not found"));
  const podcastId = podcast.id as string;

  const { data: cfgRow } = await serviceClient
    .from("campaign_social_feed_config")
    .select("milestone_start, milestone_interval")
    .eq("podcast_id", podcastId).eq("x_handle", xHandle).maybeSingle();
  const milestoneStart = cfgRow?.milestone_start ?? 200;
  const milestoneInterval = cfgRow?.milestone_interval ?? 100;

  const { data: autoRows, error: rpcErr } = await serviceClient.rpc("get_campaign_social_feed", {
    p_podcast_id: podcastId, p_x_handle: xHandle,
    p_milestone_start: milestoneStart, p_milestone_interval: milestoneInterval,
    p_limit: limit, p_offset: offset,
  });
  if (rpcErr) return res.status(500).json(errorResponse(`Feed query failed: ${rpcErr.message}`));

  const { data: overlayRows } = await serviceClient
    .from("campaign_social_moments").select("*")
    .eq("podcast_id", podcastId).eq("x_handle", xHandle);
  const overlay = new Map<string, any>((overlayRows ?? []).map((r: any) => [r.moment_key, r]));

  const fromAuto: SocialMoment[] = (autoRows ?? []).map((r: any) => {
    const ov = overlay.get(r.moment_key);
    return {
      momentType: r.moment_type as MomentType,
      momentKey: r.moment_key,
      source: "auto" as MomentSource,
      status: (ov?.status ?? "new") as MomentStatus,
      occurredAt: r.occurred_at,
      title: r.title,
      summary: r.summary ?? null,
      payload: r.payload ?? {},
      overlayId: ov?.id ?? null,
      draftText: ov?.draft_text ?? null,
      cardTemplateId: ov?.card_template_id ?? null,
      cardProps: ov?.card_props ?? null,
      sharedAt: ov?.shared_at ?? null,
    };
  });

  const manual: SocialMoment[] = (overlayRows ?? [])
    .filter((r: any) => r.source === "manual")
    .map((r: any) => ({
      momentType: r.moment_type as MomentType,
      momentKey: r.moment_key,
      source: "manual" as MomentSource,
      status: r.status as MomentStatus,
      occurredAt: r.occurred_at ?? r.created_at,
      title: (r.payload?.headline as string) ?? (r.payload?.name as string) ?? "Manual moment",
      summary: (r.payload?.body as string) ?? (r.payload?.descriptor as string) ?? null,
      payload: r.payload ?? {},
      overlayId: r.id,
      draftText: r.draft_text ?? null,
      cardTemplateId: r.card_template_id ?? null,
      cardProps: r.card_props ?? null,
      sharedAt: r.shared_at ?? null,
    }));

  let moments = [...fromAuto, ...manual];
  if (status === "active") {
    // worklist: only un-actioned moments (excludes shared AND dismissed)
    moments = moments.filter((m) => m.status === "new" || m.status === "drafted");
  } else if (status === "all") {
    moments = moments.filter((m) => m.status !== "dismissed"); // everything except dismissed
  } else {
    moments = moments.filter((m) => m.status === status);
  }
  moments.sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? ""));

  const body: SocialFeedResponse = { moments, config: { milestoneStart, milestoneInterval } };
  return res.status(200).json(successResponse(body));
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- pages/api/v2/admin/social-feed/__tests__/index.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/social-feed/index.ts pages/api/v2/admin/social-feed/__tests__/index.test.ts
git commit -m "feat(social-feed): add GET merged feed endpoint"
```

### Task 10: `PUT /api/v2/admin/social-feed/config` — milestone settings

**Files:**
- Create: `pages/api/v2/admin/social-feed/config.ts`
- Test: `pages/api/v2/admin/social-feed/__tests__/config.test.ts`

Upserts a `campaign_social_feed_config` row for the campaign.

- [ ] **Step 1: Write the failing test**

```typescript
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../config";

const upsertMock = jest.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { milestone_start: 300, milestone_interval: 150 }, error: null }) }) }));
const fromMock = jest.fn((t: string) => {
  if (t === "podcasts") return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { id: "pod-1" }, error: null }) }) }) };
  if (t === "campaign_social_feed_config") return { upsert: upsertMock };
  return {};
});
jest.mock("@/pages/api/v2/admin/_shared/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } })),
}));

describe("PUT /api/v2/admin/social-feed/config", () => {
  beforeEach(() => jest.clearAllMocks());
  it("upserts milestone settings and returns them", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      body: { podcastSlug: "jre", xHandle: "@Saylor", milestoneStart: 300, milestoneInterval: 150 },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data).toEqual({ milestoneStart: 300, milestoneInterval: 150 });
    // x_handle normalized to canonical lowercase no-@
    expect(upsertMock.mock.calls[0][0]).toMatchObject({ x_handle: "saylor", podcast_id: "pod-1" });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- pages/api/v2/admin/social-feed/__tests__/config.test.ts`
Expected: FAIL ("Cannot find module '../config'").

- [ ] **Step 3: Implement**

```typescript
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { normalizeXHandle } from "@/utils/utils";
import type { ApiResponse } from "@/types/api";

const BodySchema = z.object({
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  milestoneStart: z.number().int().min(1),
  milestoneInterval: z.number().int().min(1),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["PUT"] });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  const { podcastSlug, milestoneStart, milestoneInterval } = parsed.data;
  const xHandle = normalizeXHandle(parsed.data.xHandle);

  const { data: podcast } = await serviceClient.from("podcasts").select("id").eq("slug", podcastSlug).single();
  if (!podcast) return res.status(404).json(errorResponse("Campaign (podcast slug) not found"));

  const { data, error } = await serviceClient
    .from("campaign_social_feed_config")
    .upsert(
      { podcast_id: podcast.id, x_handle: xHandle, milestone_start: milestoneStart, milestone_interval: milestoneInterval, updated_at: new Date().toISOString() },
      { onConflict: "podcast_id,x_handle" }
    )
    .select("milestone_start, milestone_interval")
    .single();
  if (error) return res.status(500).json(errorResponse(`Failed to save config: ${error.message}`));

  return res.status(200).json(successResponse({ milestoneStart: data.milestone_start, milestoneInterval: data.milestone_interval }));
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- pages/api/v2/admin/social-feed/__tests__/config.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/social-feed/config.ts pages/api/v2/admin/social-feed/__tests__/config.test.ts
git commit -m "feat(social-feed): add PUT milestone config endpoint"
```

### Task 11: `POST /api/v2/admin/social-feed/moments` — create manual moment

**Files:**
- Create: `pages/api/v2/admin/social-feed/moments/index.ts`
- Test: `pages/api/v2/admin/social-feed/moments/__tests__/index.test.ts`

Inserts a `source='manual'` overlay row (`moment_key = 'manual:<uuid>'`). For `catalyst` type with `alsoAddToCatalysts`, also upserts a `nomination_catalysts` row.

- [ ] **Step 1: Write the failing test**

```typescript
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../index";

const momentInsert = jest.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "m-1" }, error: null }) }) }));
const catalystUpsert = jest.fn(() => Promise.resolve({ error: null }));
const fromMock = jest.fn((t: string) => {
  if (t === "podcasts") return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { id: "pod-1" }, error: null }) }) }) };
  if (t === "campaign_social_moments") return { insert: momentInsert };
  if (t === "nomination_catalysts") return { upsert: catalystUpsert };
  return {};
});
jest.mock("@/pages/api/v2/admin/_shared/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } })),
}));

describe("POST /api/v2/admin/social-feed/moments", () => {
  beforeEach(() => jest.clearAllMocks());

  it("creates a generic manual moment", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { momentType: "generic", podcastSlug: "jre", xHandle: "saylor", headline: "Sponsor joined", body: "Acme is in." },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    const inserted = momentInsert.mock.calls[0][0];
    expect(inserted).toMatchObject({ moment_type: "generic", source: "manual", podcast_id: "pod-1", x_handle: "saylor" });
    expect(inserted.moment_key).toMatch(/^manual:/);
    expect(inserted.payload).toMatchObject({ headline: "Sponsor joined", body: "Acme is in." });
    expect(catalystUpsert).not.toHaveBeenCalled();
  });

  it("creates a catalyst moment and optionally adds to nomination_catalysts", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { momentType: "catalyst", podcastSlug: "jre", xHandle: "saylor", name: "Balaji", descriptor: "Investor", alsoAddToCatalysts: true },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    expect(momentInsert.mock.calls[0][0]).toMatchObject({ moment_type: "catalyst", source: "manual" });
    expect(catalystUpsert).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- pages/api/v2/admin/social-feed/moments/__tests__/index.test.ts`
Expected: FAIL ("Cannot find module '../index'").

- [ ] **Step 3: Implement**

```typescript
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { randomUUID } from "crypto";
import { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { normalizeXHandle } from "@/utils/utils";
import type { ApiResponse } from "@/types/api";

const CatalystSchema = z.object({
  momentType: z.literal("catalyst"),
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  name: z.string().min(1),
  catalystXHandle: z.string().optional(),
  descriptor: z.string().optional(),
  imageUrl: z.string().url().optional(),
  socialUrl: z.string().url().optional(),
  alsoAddToCatalysts: z.boolean().optional().default(false),
});
const GenericSchema = z.object({
  momentType: z.literal("generic"),
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  headline: z.string().min(1),
  body: z.string().min(1),
});
const BodySchema = z.discriminatedUnion("momentType", [CatalystSchema, GenericSchema]);

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  const input = parsed.data;
  const xHandle = normalizeXHandle(input.xHandle);

  const { data: podcast } = await serviceClient.from("podcasts").select("id").eq("slug", input.podcastSlug).single();
  if (!podcast) return res.status(404).json(errorResponse("Campaign (podcast slug) not found"));
  const podcastId = podcast.id as string;

  const payload =
    input.momentType === "generic"
      ? { headline: input.headline, body: input.body }
      : { name: input.name, x_handle: input.catalystXHandle ? normalizeXHandle(input.catalystXHandle) : null,
          descriptor: input.descriptor ?? null, image_url: input.imageUrl ?? null, social_url: input.socialUrl ?? null };

  const { data, error } = await serviceClient
    .from("campaign_social_moments")
    .insert({
      podcast_id: podcastId, x_handle: xHandle,
      moment_key: `manual:${randomUUID()}`,
      moment_type: input.momentType, source: "manual", status: "new", payload,
    })
    .select("id").single();
  if (error) return res.status(500).json(errorResponse(`Failed to create moment: ${error.message}`));

  if (input.momentType === "catalyst" && input.alsoAddToCatalysts) {
    await serviceClient.from("nomination_catalysts").upsert(
      { podcast_id: podcastId, x_handle: xHandle, name: input.name,
        descriptor: input.descriptor ?? null, image_url: input.imageUrl ?? null, social_url: input.socialUrl ?? null },
      { onConflict: "podcast_id,x_handle,name" }
    );
  }

  return res.status(200).json(successResponse({ id: data.id }));
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- pages/api/v2/admin/social-feed/moments/__tests__/index.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/social-feed/moments/index.ts pages/api/v2/admin/social-feed/moments/__tests__/index.test.ts
git commit -m "feat(social-feed): add POST manual moment endpoint"
```

### Task 12: `PATCH /api/v2/admin/social-feed/moments/[id]` — update status/draft/card

**Files:**
- Create: `pages/api/v2/admin/social-feed/moments/[id].ts`
- Test: `pages/api/v2/admin/social-feed/moments/__tests__/[id].test.ts`

`[id]` is the **URL-encoded `moment_key`** (auto-events have no row id until first action, so we upsert by the stable key). Sets `shared_at`/`dismissed_at` on the matching status transition.

- [ ] **Step 1: Write the failing test**

```typescript
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../[id]";

const upsertMock = jest.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "ov-1", status: "shared" }, error: null }) }) }));
const fromMock = jest.fn((t: string) => {
  if (t === "podcasts") return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { id: "pod-1" }, error: null }) }) }) };
  if (t === "campaign_social_moments") return { upsert: upsertMock };
  return {};
});
jest.mock("@/pages/api/v2/admin/_shared/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } })),
}));

describe("PATCH /api/v2/admin/social-feed/moments/[id]", () => {
  beforeEach(() => jest.clearAllMocks());
  it("upserts the overlay by moment_key and sets shared_at when status=shared", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PATCH",
      query: { id: encodeURIComponent("milestone:200") },
      body: { podcastSlug: "jre", xHandle: "saylor", momentKey: "milestone:200", momentType: "milestone", status: "shared", draftText: "Big news" },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    const row = upsertMock.mock.calls[0][0];
    expect(row).toMatchObject({ podcast_id: "pod-1", x_handle: "saylor", moment_key: "milestone:200", moment_type: "milestone", status: "shared", draft_text: "Big news" });
    expect(typeof row.shared_at).toBe("string");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- "pages/api/v2/admin/social-feed/moments/__tests__/[id].test.ts"`
Expected: FAIL ("Cannot find module '../[id]'").

- [ ] **Step 3: Implement**

```typescript
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { normalizeXHandle } from "@/utils/utils";
import type { ApiResponse } from "@/types/api";

const BodySchema = z.object({
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  momentKey: z.string().min(1),
  momentType: z.enum(["milestone", "comment", "video", "catalyst", "generic"]),
  status: z.enum(["new", "drafted", "shared", "dismissed"]).optional(),
  draftText: z.string().optional(),
  cardTemplateId: z.string().uuid().nullable().optional(),
  cardProps: z.record(z.unknown()).nullable().optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["PATCH"] });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  const { momentKey, momentType, status, draftText, cardTemplateId, cardProps } = parsed.data;
  const xHandle = normalizeXHandle(parsed.data.xHandle);

  const { data: podcast } = await serviceClient.from("podcasts").select("id").eq("slug", parsed.data.podcastSlug).single();
  if (!podcast) return res.status(404).json(errorResponse("Campaign (podcast slug) not found"));

  const now = new Date().toISOString();
  const row: Record<string, unknown> = {
    podcast_id: podcast.id, x_handle: xHandle, moment_key: momentKey, moment_type: momentType, updated_at: now,
  };
  if (status !== undefined) {
    row.status = status;
    if (status === "shared") row.shared_at = now;
    if (status === "dismissed") row.dismissed_at = now;
  }
  if (draftText !== undefined) row.draft_text = draftText;
  if (cardTemplateId !== undefined) row.card_template_id = cardTemplateId;
  if (cardProps !== undefined) row.card_props = cardProps;
  // a draft without an explicit status counts as "drafted"
  if (status === undefined && draftText !== undefined) row.status = "drafted";

  const { data, error } = await serviceClient
    .from("campaign_social_moments")
    .upsert(row, { onConflict: "podcast_id,x_handle,moment_key" })
    .select("id, status").single();
  if (error) return res.status(500).json(errorResponse(`Failed to update moment: ${error.message}`));

  return res.status(200).json(successResponse({ id: data.id, status: data.status }));
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- "pages/api/v2/admin/social-feed/moments/__tests__/[id].test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "pages/api/v2/admin/social-feed/moments/[id].ts" "pages/api/v2/admin/social-feed/moments/__tests__/[id].test.ts"
git commit -m "feat(social-feed): add PATCH moment update endpoint"
```

### Task 13: `POST /api/v2/admin/social-feed/draft` — AI copy

**Files:**
- Create: `pages/api/v2/admin/social-feed/draft.ts`
- Test: `pages/api/v2/admin/social-feed/__tests__/draft.test.ts`

Builds context via `fetchNominationContext`, prompts OpenAI (`gpt-4o`, `json_object`), returns `{ text, hashtags, suggestedTemplateKey }`. Mirrors the JSON-mode pattern in `utils/aiClient.ts`.

- [ ] **Step 1: Write the failing test**

```typescript
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

const createCompletion = jest.fn(() =>
  Promise.resolve({ choices: [{ message: { content: JSON.stringify({ text: "200 votes!", hashtags: ["#dLogos"], suggestedTemplateKey: "social-milestone" }) } }] })
);
jest.mock("openai", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ chat: { completions: { create: createCompletion } } })),
  OpenAI: jest.fn().mockImplementation(() => ({ chat: { completions: { create: createCompletion } } })),
}));

jest.mock("@/lib/admin-share-cards/fetchNominationContext", () => ({
  fetchNominationContext: jest.fn(() => Promise.resolve({
    podcastSlug: "jre", xHandle: "saylor", guestName: "Michael Saylor",
    podcastName: "The Joe Rogan Experience", voteCount: 1200, fanAvatarUrls: [],
  })),
}));
jest.mock("@/pages/api/v2/admin/_shared/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: jest.fn() } })),
}));

import handler from "../draft";

describe("POST /api/v2/admin/social-feed/draft", () => {
  beforeEach(() => jest.clearAllMocks());
  it("returns AI copy for a moment", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { podcastSlug: "jre", xHandle: "saylor", moment: { momentType: "milestone", momentKey: "milestone:1000", payload: { threshold: 1000, current_count: 1200 } } },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data).toMatchObject({ text: "200 votes!", hashtags: ["#dLogos"], suggestedTemplateKey: "social-milestone" });
    expect(body.data.cardProps).toMatchObject({ threshold: "1000", voteCount: "1200", guestName: "Michael Saylor" });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- pages/api/v2/admin/social-feed/__tests__/draft.test.ts`
Expected: FAIL ("Cannot find module '../draft'").

- [ ] **Step 3: Implement**

```typescript
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import OpenAI from "openai";
import { requireAdmin } from "@/pages/api/v2/admin/_shared/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { fetchNominationContext } from "@/lib/admin-share-cards/fetchNominationContext";
import { buildMomentPrompt } from "@/lib/social-feed/buildMomentContext";
import { templateNameForMoment, buildCardProps } from "@/lib/social-feed/templateMap";
import type { ApiResponse } from "@/types/api";
import type { DraftResponse } from "@/interfaces/campaignSocialFeed";

export const config = { maxDuration: 60 };

const BodySchema = z.object({
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  moment: z.object({
    momentType: z.enum(["milestone", "comment", "video", "catalyst", "generic"]),
    momentKey: z.string().min(1),
    payload: z.record(z.unknown()),
  }),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"], rateLimit: { maxRequests: 30, windowMs: 60_000 } });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  const { podcastSlug, xHandle, moment } = parsed.data;

  const ctx = await fetchNominationContext(serviceClient, podcastSlug, xHandle);
  if (!ctx) return res.status(404).json(errorResponse("Campaign not found"));

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(500).json(errorResponse("OpenAI API key not configured"));

  const prompt = buildMomentPrompt(moment.momentType, moment.payload, ctx);
  const fallbackTemplate = templateNameForMoment(moment.momentType);

  try {
    const client = new OpenAI({ apiKey });
    const completion = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
    });
    const content = completion.choices?.[0]?.message?.content;
    if (!content) return res.status(500).json(errorResponse("No content returned from OpenAI"));

    const json = JSON.parse(content) as Partial<DraftResponse>;
    const body: DraftResponse = {
      text: typeof json.text === "string" ? json.text : "",
      hashtags: Array.isArray(json.hashtags) ? json.hashtags.filter((h): h is string => typeof h === "string") : [],
      suggestedTemplateKey: typeof json.suggestedTemplateKey === "string" ? json.suggestedTemplateKey : fallbackTemplate,
      cardProps: buildCardProps(moment.momentType, moment.payload, ctx),
    };
    return res.status(200).json(successResponse(body));
  } catch (e) {
    return res.status(500).json(errorResponse(e instanceof Error ? e.message : "Failed to generate copy"));
  }
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- pages/api/v2/admin/social-feed/__tests__/draft.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add pages/api/v2/admin/social-feed/draft.ts pages/api/v2/admin/social-feed/__tests__/draft.test.ts
git commit -m "feat(social-feed): add POST AI draft endpoint"
```

---

## Phase 4 — Frontend

### Task 14: `useCampaignSocialFeed` SWR hook

**Files:**
- Create: `hooks/useCampaignSocialFeed.ts`

Mirrors `hooks/useAdminSeedingOverview.ts` (auth token + `fetchAuthedJson` + the 4 SWR options). Exposes `moments`, `config`, `mutate`, plus a `patchMoment` helper used by cards.

- [ ] **Step 1: Implement**

```typescript
import { useMemo, useState, useEffect } from "react";
import useSWR from "swr";
import { getFEAccessToken } from "@/utils/auth";
import type { SocialFeedResponse, UpdateMomentRequest } from "@/interfaces/campaignSocialFeed";

type AuthedKey = [string, string];

async function fetchAuthedJson([url, token]: AuthedKey): Promise<SocialFeedResponse> {
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}`, "cache-control": "no-cache" } });
  const json = await resp.json();
  if (!resp.ok || !json?.success) throw new Error(json?.error || `Request failed (${resp.status})`);
  return json.data as SocialFeedResponse;
}

function useAccessToken() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    getFEAccessToken().then((t) => !cancelled && setToken(t)).catch(() => !cancelled && setToken(null));
    return () => { cancelled = true; };
  }, []);
  return token;
}

export interface UseCampaignSocialFeedParams {
  podcastSlug: string;
  xHandle: string;
  status: "active" | "shared" | "dismissed" | "all";
}

export function useCampaignSocialFeed({ podcastSlug, xHandle, status }: UseCampaignSocialFeedParams) {
  const token = useAccessToken();

  const swrKey = useMemo<AuthedKey | null>(() => {
    if (!token || !podcastSlug || !xHandle) return null;
    const qs = new URLSearchParams({ podcastSlug, xHandle, status });
    return [`/api/v2/admin/social-feed?${qs.toString()}`, token];
  }, [token, podcastSlug, xHandle, status]);

  const { data, error, isLoading, mutate } = useSWR<SocialFeedResponse>(swrKey, fetchAuthedJson, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
  });

  async function patchMoment(body: UpdateMomentRequest) {
    if (!token) throw new Error("Not authenticated");
    const resp = await fetch(`/api/v2/admin/social-feed/moments/${encodeURIComponent(body.momentKey)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const json = await resp.json();
    if (!resp.ok || !json?.success) throw new Error(json?.error || "Failed to update moment");
    await mutate();
    return json.data;
  }

  return {
    moments: data?.moments ?? [],
    config: data?.config ?? { milestoneStart: 200, milestoneInterval: 100 },
    isLoading,
    error,
    mutate,
    patchMoment,
    token,
  };
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit` (or rely on the component tasks).
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add hooks/useCampaignSocialFeed.ts
git commit -m "feat(social-feed): add useCampaignSocialFeed hook"
```

### Task 15: `MomentCard` component

**Files:**
- Create: `components/admin/socialFeed/MomentCard.tsx`
- Test: `components/admin/socialFeed/__tests__/MomentCard.test.tsx`

Presentational card: type-specific summary + action buttons. Receives callbacks (no data fetching of its own).

- [ ] **Step 1: Write the failing test**

```tsx
import { render, screen, fireEvent } from "@testing-library/react";
import { MomentCard } from "../MomentCard";
import type { SocialMoment } from "@/interfaces/campaignSocialFeed";

const moment: SocialMoment = {
  momentType: "comment", momentKey: "comment:c1", source: "auto", status: "new",
  occurredAt: "2026-05-01T00:00:00Z", title: "Jane commented", summary: "We need this convo!",
  payload: { comment: "We need this convo!" }, overlayId: null, draftText: null,
  cardTemplateId: null, cardProps: null, sharedAt: null,
};

describe("MomentCard", () => {
  it("renders title + summary and fires onDraft", () => {
    const onDraft = jest.fn();
    render(<MomentCard moment={moment} onDraft={onDraft} onMarkShared={jest.fn()} onDismiss={jest.fn()} />);
    expect(screen.getByText("Jane commented")).toBeInTheDocument();
    expect(screen.getByText(/We need this convo!/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /draft post/i }));
    expect(onDraft).toHaveBeenCalledWith(moment);
  });

  it("shows a Shared badge when status is shared", () => {
    render(<MomentCard moment={{ ...moment, status: "shared" }} onDraft={jest.fn()} onMarkShared={jest.fn()} onDismiss={jest.fn()} />);
    expect(screen.getByText(/shared/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- components/admin/socialFeed/__tests__/MomentCard.test.tsx`
Expected: FAIL ("Cannot find module '../MomentCard'").

- [ ] **Step 3: Implement**

```tsx
"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Share2, X, Trophy, MessageSquare, Video, Star, Megaphone } from "lucide-react";
import type { SocialMoment, MomentType } from "@/interfaces/campaignSocialFeed";

const ICON: Record<MomentType, typeof Trophy> = {
  milestone: Trophy, comment: MessageSquare, video: Video, catalyst: Star, generic: Megaphone,
};

interface Props {
  moment: SocialMoment;
  onDraft: (m: SocialMoment) => void;
  onMarkShared: (m: SocialMoment) => void;
  onDismiss: (m: SocialMoment) => void;
}

export function MomentCard({ moment, onDraft, onMarkShared, onDismiss }: Props) {
  const Icon = ICON[moment.momentType];
  return (
    <Card className="border-2 hover:border-primary/40 transition-colors">
      <CardContent className="p-4 flex items-start gap-3">
        <div className="h-9 w-9 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium truncate">{moment.title}</span>
            {moment.status === "shared" && <Badge className="bg-green-500 text-xs">Shared</Badge>}
            {moment.status === "drafted" && <Badge variant="secondary" className="text-xs">Drafted</Badge>}
          </div>
          {moment.summary && <p className="text-xs text-muted-foreground mt-1 line-clamp-3">{moment.summary}</p>}
          <div className="flex items-center gap-2 mt-3">
            <Button size="sm" onClick={() => onDraft(moment)}>
              <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Draft post
            </Button>
            <Button size="sm" variant="outline" onClick={() => onMarkShared(moment)}>
              <Share2 className="h-3.5 w-3.5 mr-1.5" /> Mark shared
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onDismiss(moment)} aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- components/admin/socialFeed/__tests__/MomentCard.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add components/admin/socialFeed/MomentCard.tsx components/admin/socialFeed/__tests__/MomentCard.test.tsx
git commit -m "feat(social-feed): add MomentCard component"
```

### Task 16: `MomentDraftPanel` component

**Files:**
- Create: `components/admin/socialFeed/MomentDraftPanel.tsx`
- Test: `components/admin/socialFeed/__tests__/MomentDraftPanel.test.tsx`

Fetches AI copy for the selected moment, shows an editable textarea, a **template switcher** (Select over the `social-*` templates, defaulting to the AI's `suggestedTemplateKey`), and a `ShareCardLivePreview`. **Persists draft text + chosen `cardTemplateId` + `cardProps`** via `onSave` — on Copy, on Download, and via an explicit Save-draft button (not only on copy). `onSave` is wired (Task 19) to `patchMoment`, which marks the moment `drafted`. The iframe-heavy preview is mocked in the test (jsdom can't render it); real visual capture is checked in the Verification phase.

- [ ] **Step 1: Write the failing test**

```tsx
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MomentDraftPanel } from "../MomentDraftPanel";
import type { SocialMoment } from "@/interfaces/campaignSocialFeed";

jest.mock("../../shareCards/useShareCardTemplates", () => ({
  useShareCardTemplates: () => ({ data: [{ id: "t1", name: "social-milestone", html: "<html></html>", bindings: [] }] }),
}));
jest.mock("@/components/admin/shareCards/ShareCardLivePreview", () => ({
  ShareCardLivePreview: () => <div data-testid="preview" />,
}));

const moment: SocialMoment = {
  momentType: "milestone", momentKey: "milestone:1000", source: "auto", status: "new",
  occurredAt: "2026-05-01T00:00:00Z", title: "1000 votes reached", summary: null,
  payload: { threshold: 1000, current_count: 1200 }, overlayId: null, draftText: null,
  cardTemplateId: null, cardProps: null, sharedAt: null,
};

beforeEach(() => {
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { text: "1000 votes!", hashtags: ["#dLogos"], suggestedTemplateKey: "social-milestone", cardProps: { threshold: "1000" } } }) })
  ) as any;
});

describe("MomentDraftPanel", () => {
  it("loads AI copy into the editable textarea and renders the preview", async () => {
    render(<MomentDraftPanel moment={moment} podcastSlug="jre" xHandle="saylor" token="tok" onSave={jest.fn()} onShared={jest.fn()} />);
    await waitFor(() => expect((screen.getByLabelText(/post copy/i) as HTMLTextAreaElement).value).toContain("1000 votes!"));
    expect(screen.getByTestId("preview")).toBeInTheDocument();
  });

  it("persists draft text + selected template + card props on copy", async () => {
    const writeText = jest.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const onSave = jest.fn();
    render(<MomentDraftPanel moment={moment} podcastSlug="jre" xHandle="saylor" token="tok" onSave={onSave} onShared={jest.fn()} />);
    await waitFor(() => screen.getByLabelText(/post copy/i));
    fireEvent.click(screen.getByRole("button", { name: /copy text/i }));
    expect(writeText).toHaveBeenCalled();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ cardTemplateId: "t1", cardProps: expect.objectContaining({ threshold: "1000" }) })
    );
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- components/admin/socialFeed/__tests__/MomentDraftPanel.test.tsx`
Expected: FAIL ("Cannot find module '../MomentDraftPanel'").

- [ ] **Step 3: Implement**

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/use-toast";
import { Copy, Download, Share2, Loader2 } from "lucide-react";
import { ShareCardLivePreview, type ShareCardLivePreviewHandle } from "@/components/admin/shareCards/ShareCardLivePreview";
import { downloadBlob } from "@/lib/admin-share-cards/capture";
import { useShareCardTemplates } from "../shareCards/useShareCardTemplates";
import type { SocialMoment, DraftResponse } from "@/interfaces/campaignSocialFeed";

interface Props {
  moment: SocialMoment;
  podcastSlug: string;
  xHandle: string;
  token: string | null;
  onSave: (data: { draftText: string; cardTemplateId: string | null; cardProps: Record<string, unknown> }) => void;
  onShared: () => void;
}

export function MomentDraftPanel({ moment, podcastSlug, xHandle, token, onSave, onShared }: Props) {
  const { data: templates } = useShareCardTemplates(false);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState(moment.draftText ?? "");
  const [cardProps, setCardProps] = useState<Record<string, string>>({});
  const [templateName, setTemplateName] = useState<string | null>(null);
  const previewRef = useRef<ShareCardLivePreviewHandle>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch("/api/v2/admin/social-feed/draft", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ podcastSlug, xHandle, moment: { momentType: moment.momentType, momentKey: moment.momentKey, payload: moment.payload } }),
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled || !json?.success) return;
        const d = json.data as DraftResponse;
        const body = d.hashtags.length ? `${d.text}\n\n${d.hashtags.join(" ")}` : d.text;
        setText(body);
        setCardProps(d.cardProps);
        setTemplateName(d.suggestedTemplateKey);
      })
      .catch(() => toast({ title: "Error", description: "Failed to generate copy", variant: "destructive" }))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [moment.momentKey, podcastSlug, xHandle, token, moment.momentType, moment.payload]);

  const socialTemplates = (templates ?? []).filter((t) => t.name.startsWith("social-"));
  const template = socialTemplates.find((t) => t.name === templateName) ?? null;

  function persist() {
    onSave({ draftText: text, cardTemplateId: template?.id ?? null, cardProps });
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(text);
    persist();
    toast({ title: "Copied", description: "Post copy copied to clipboard" });
  }

  async function handleDownload() {
    if (!previewRef.current) return;
    try {
      const result = await previewRef.current.capture({ format: "png", pixelRatio: 2 });
      downloadBlob(result.blob, `${podcastSlug}-${xHandle}-${moment.momentKey.replace(/[:]/g, "-")}.png`);
      persist();
    } catch {
      toast({ title: "Error", description: "Failed to capture image", variant: "destructive" });
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="space-y-2">
        <Label htmlFor="post-copy">Post copy</Label>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Generating…</div>
        ) : (
          <Textarea id="post-copy" value={text} onChange={(e) => setText(e.target.value)} rows={8} />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={handleCopy} disabled={loading}><Copy className="h-3.5 w-3.5 mr-1.5" /> Copy text</Button>
          <Button size="sm" variant="outline" onClick={handleDownload} disabled={loading || !template}><Download className="h-3.5 w-3.5 mr-1.5" /> Download image</Button>
          <Button size="sm" variant="ghost" onClick={persist} disabled={loading}>Save draft</Button>
          <Button size="sm" variant="outline" onClick={onShared}><Share2 className="h-3.5 w-3.5 mr-1.5" /> Mark shared</Button>
        </div>
      </div>
      <div className="space-y-2">
        {socialTemplates.length > 0 && (
          <Select value={templateName ?? undefined} onValueChange={setTemplateName}>
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Card template" /></SelectTrigger>
            <SelectContent>
              {socialTemplates.map((t) => (
                <SelectItem key={t.id} value={t.name} className="text-xs">{t.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {template ? (
          <ShareCardLivePreview ref={previewRef} template={{ html: template.html, bindings: template.bindings }} props={cardProps} className="rounded-md border" />
        ) : (
          <div className="aspect-[1200/630] rounded-md border bg-muted flex items-center justify-center text-xs text-muted-foreground">No template</div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- components/admin/socialFeed/__tests__/MomentDraftPanel.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add components/admin/socialFeed/MomentDraftPanel.tsx components/admin/socialFeed/__tests__/MomentDraftPanel.test.tsx
git commit -m "feat(social-feed): add MomentDraftPanel component"
```

### Task 17: `AddMomentDialog` component

**Files:**
- Create: `components/admin/socialFeed/AddMomentDialog.tsx`
- Test: `components/admin/socialFeed/__tests__/AddMomentDialog.test.tsx`

A dialog with a type toggle (Catalyst/Sponsor vs Generic). Submits to `POST /api/v2/admin/social-feed/moments` and calls `onCreated` on success.

- [ ] **Step 1: Write the failing test**

```tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AddMomentDialog } from "../AddMomentDialog";

beforeEach(() => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { id: "m-1" } }) })) as any;
});

describe("AddMomentDialog", () => {
  it("submits a generic moment", async () => {
    const onCreated = jest.fn();
    render(<AddMomentDialog open podcastSlug="jre" xHandle="saylor" token="tok" onOpenChange={jest.fn()} onCreated={onCreated} />);
    fireEvent.click(screen.getByRole("button", { name: /announcement/i }));
    fireEvent.change(screen.getByLabelText(/headline/i), { target: { value: "Sponsor joined" } });
    fireEvent.change(screen.getByLabelText(/body/i), { target: { value: "Acme is in." } });
    fireEvent.click(screen.getByRole("button", { name: /^add moment$/i }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const call = (global.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(call[1].body)).toMatchObject({ momentType: "generic", headline: "Sponsor joined", body: "Acme is in." });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- components/admin/socialFeed/__tests__/AddMomentDialog.test.tsx`
Expected: FAIL ("Cannot find module '../AddMomentDialog'").

- [ ] **Step 3: Implement**

```tsx
"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/use-toast";

type Kind = "catalyst" | "generic";

interface Props {
  open: boolean;
  podcastSlug: string;
  xHandle: string;
  token: string | null;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

export function AddMomentDialog({ open, podcastSlug, xHandle, token, onOpenChange, onCreated }: Props) {
  const [kind, setKind] = useState<Kind>("catalyst");
  const [saving, setSaving] = useState(false);
  // catalyst fields
  const [name, setName] = useState("");
  const [descriptor, setDescriptor] = useState("");
  const [catalystXHandle, setCatalystXHandle] = useState("");
  const [alsoAddToCatalysts, setAlsoAddToCatalysts] = useState(true);
  // generic fields
  const [headline, setHeadline] = useState("");
  const [body, setBody] = useState("");

  async function submit() {
    setSaving(true);
    const payload =
      kind === "generic"
        ? { momentType: "generic", podcastSlug, xHandle, headline, body }
        : { momentType: "catalyst", podcastSlug, xHandle, name, descriptor: descriptor || undefined, catalystXHandle: catalystXHandle || undefined, alsoAddToCatalysts };
    try {
      const r = await fetch("/api/v2/admin/social-feed/moments", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(payload),
      });
      const json = await r.json();
      if (!r.ok || !json?.success) throw new Error(json?.error || "Failed");
      toast({ title: "Moment added" });
      onCreated();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to add moment", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add moment</DialogTitle></DialogHeader>
        <div className="flex gap-2">
          <Button size="sm" variant={kind === "catalyst" ? "default" : "outline"} onClick={() => setKind("catalyst")}>Catalyst / Sponsor</Button>
          <Button size="sm" variant={kind === "generic" ? "default" : "outline"} onClick={() => setKind("generic")}>Announcement</Button>
        </div>

        {kind === "catalyst" ? (
          <div className="space-y-3">
            <div><Label htmlFor="cat-name">Name</Label><Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Balaji Srinivasan" /></div>
            <div><Label htmlFor="cat-desc">Descriptor</Label><Input id="cat-desc" value={descriptor} onChange={(e) => setDescriptor(e.target.value)} placeholder="Investor / Sponsor" /></div>
            <div><Label htmlFor="cat-handle">X handle (optional)</Label><Input id="cat-handle" value={catalystXHandle} onChange={(e) => setCatalystXHandle(e.target.value)} placeholder="@balajis" /></div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={alsoAddToCatalysts} onCheckedChange={(v) => setAlsoAddToCatalysts(!!v)} /> Also add to the campaign's Key Catalysts section</label>
          </div>
        ) : (
          <div className="space-y-3">
            <div><Label htmlFor="gen-headline">Headline</Label><Input id="gen-headline" value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Featured in TechCrunch" /></div>
            <div><Label htmlFor="gen-body">Body</Label><Textarea id="gen-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} /></div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>Add moment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- components/admin/socialFeed/__tests__/AddMomentDialog.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/admin/socialFeed/AddMomentDialog.tsx components/admin/socialFeed/__tests__/AddMomentDialog.test.tsx
git commit -m "feat(social-feed): add AddMomentDialog component"
```

### Task 18: `MilestoneSettingsPopover` component

**Files:**
- Create: `components/admin/socialFeed/MilestoneSettingsPopover.tsx`
- Test: `components/admin/socialFeed/__tests__/MilestoneSettingsPopover.test.tsx`

Edits `milestoneStart` / `milestoneInterval` and `PUT`s to `/config`.

- [ ] **Step 1: Write the failing test**

```tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MilestoneSettingsPopover } from "../MilestoneSettingsPopover";

beforeEach(() => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { milestoneStart: 300, milestoneInterval: 150 } }) })) as any;
});

describe("MilestoneSettingsPopover", () => {
  it("saves updated milestone settings", async () => {
    const onSaved = jest.fn();
    render(<MilestoneSettingsPopover podcastSlug="jre" xHandle="saylor" token="tok" config={{ milestoneStart: 200, milestoneInterval: 100 }} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: /milestones/i }));
    fireEvent.change(screen.getByLabelText(/first milestone/i), { target: { value: "300" } });
    fireEvent.change(screen.getByLabelText(/interval/i), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ milestoneStart: 300, milestoneInterval: 150 }));
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- components/admin/socialFeed/__tests__/MilestoneSettingsPopover.test.tsx`
Expected: FAIL ("Cannot find module '../MilestoneSettingsPopover'").

- [ ] **Step 3: Implement**

```tsx
"use client";

import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import { Trophy } from "lucide-react";
import type { CampaignSocialFeedConfig } from "@/interfaces/campaignSocialFeed";

interface Props {
  podcastSlug: string;
  xHandle: string;
  token: string | null;
  config: CampaignSocialFeedConfig;
  onSaved: (c: CampaignSocialFeedConfig) => void;
}

export function MilestoneSettingsPopover({ podcastSlug, xHandle, token, config, onSaved }: Props) {
  const [start, setStart] = useState(String(config.milestoneStart));
  const [interval, setInterval] = useState(String(config.milestoneInterval));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const r = await fetch("/api/v2/admin/social-feed/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ podcastSlug, xHandle, milestoneStart: Number(start), milestoneInterval: Number(interval) }),
      });
      const json = await r.json();
      if (!r.ok || !json?.success) throw new Error(json?.error || "Failed");
      onSaved(json.data);
      toast({ title: "Milestone settings saved" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to save", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm"><Trophy className="h-3.5 w-3.5 mr-1.5" /> Milestones</Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-3">
        <div><Label htmlFor="ms-start">First milestone</Label><Input id="ms-start" type="number" min={1} value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><Label htmlFor="ms-interval">Interval</Label><Input id="ms-interval" type="number" min={1} value={interval} onChange={(e) => setInterval(e.target.value)} /></div>
        <Button size="sm" className="w-full" onClick={save} disabled={saving}>Save</Button>
      </PopoverContent>
    </Popover>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- components/admin/socialFeed/__tests__/MilestoneSettingsPopover.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/admin/socialFeed/MilestoneSettingsPopover.tsx components/admin/socialFeed/__tests__/MilestoneSettingsPopover.test.tsx
git commit -m "feat(social-feed): add MilestoneSettingsPopover component"
```

### Task 19: `SocialFeedList` + `SocialFeedModal` (compose)

**Files:**
- Create: `components/admin/socialFeed/SocialFeedList.tsx`
- Create: `components/admin/socialFeed/SocialFeedModal.tsx`

`SocialFeedList` renders the moment cards. `SocialFeedModal` owns data (via `useCampaignSocialFeed`), the status filter, the Add-moment dialog, milestone settings, and a nested draft dialog. No jest test (fetch + dialog composition); verified in the Verification phase.

- [ ] **Step 1: Implement `SocialFeedList`**

```tsx
"use client";

import { MomentCard } from "./MomentCard";
import { Skeleton } from "@/components/ui/skeleton";
import type { SocialMoment } from "@/interfaces/campaignSocialFeed";

interface Props {
  moments: SocialMoment[];
  isLoading: boolean;
  onDraft: (m: SocialMoment) => void;
  onMarkShared: (m: SocialMoment) => void;
  onDismiss: (m: SocialMoment) => void;
}

export function SocialFeedList({ moments, isLoading, onDraft, onMarkShared, onDismiss }: Props) {
  if (isLoading && moments.length === 0) {
    return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>;
  }
  if (moments.length === 0) {
    return <div className="text-center py-12 text-sm text-muted-foreground">No moments yet. Add one, or check back as the campaign grows.</div>;
  }
  return (
    <div className="space-y-3">
      {moments.map((m) => (
        <MomentCard key={m.momentKey} moment={m} onDraft={onDraft} onMarkShared={onMarkShared} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Implement `SocialFeedModal`**

```tsx
"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useCampaignSocialFeed } from "@/hooks/useCampaignSocialFeed";
import { SocialFeedList } from "./SocialFeedList";
import { MomentDraftPanel } from "./MomentDraftPanel";
import { AddMomentDialog } from "./AddMomentDialog";
import { MilestoneSettingsPopover } from "./MilestoneSettingsPopover";
import type { SocialMoment, MomentStatus } from "@/interfaces/campaignSocialFeed";

export interface SocialFeedTarget {
  podcastSlug: string;
  xHandle: string;
  campaignName: string;
}

type FeedFilter = "active" | "shared" | "dismissed";
const STATUS_FILTERS: { value: FeedFilter; label: string }[] = [
  { value: "active", label: "Active" },     // new + drafted only (server-side)
  { value: "shared", label: "Shared" },
  { value: "dismissed", label: "Dismissed" },
];

export function SocialFeedModal({ target, onClose }: { target: SocialFeedTarget | null; onClose: () => void }) {
  const [status, setStatus] = useState<FeedFilter>("active");
  const [addOpen, setAddOpen] = useState(false);
  const [drafting, setDrafting] = useState<SocialMoment | null>(null);

  const open = target !== null;
  const podcastSlug = target?.podcastSlug ?? "";
  const xHandle = target?.xHandle ?? "";

  const { moments, config, isLoading, mutate, patchMoment, token } = useCampaignSocialFeed({ podcastSlug, xHandle, status });

  async function setMomentStatus(m: SocialMoment, next: MomentStatus) {
    await patchMoment({ podcastSlug, xHandle, momentKey: m.momentKey, momentType: m.momentType, status: next });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Social Feed — {target?.campaignName}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setStatus(f.value)}
              className={status === f.value ? "px-3 py-1.5 rounded-md text-sm font-medium bg-purple-600 text-white" : "px-3 py-1.5 rounded-md text-sm font-medium bg-muted text-muted-foreground hover:bg-muted/80"}
            >
              {f.label}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <MilestoneSettingsPopover podcastSlug={podcastSlug} xHandle={xHandle} token={token} config={config} onSaved={() => mutate()} />
            <Button size="sm" onClick={() => setAddOpen(true)}><Plus className="h-3.5 w-3.5 mr-1.5" /> Add moment</Button>
          </div>
        </div>

        <SocialFeedList
          moments={moments}
          isLoading={isLoading}
          onDraft={(m) => setDrafting(m)}
          onMarkShared={(m) => setMomentStatus(m, "shared")}
          onDismiss={(m) => setMomentStatus(m, "dismissed")}
        />

        <AddMomentDialog open={addOpen} podcastSlug={podcastSlug} xHandle={xHandle} token={token} onOpenChange={setAddOpen} onCreated={() => mutate()} />

        <Dialog open={drafting !== null} onOpenChange={(o) => { if (!o) setDrafting(null); }}>
          <DialogContent className="max-w-3xl">
            <DialogHeader><DialogTitle>Draft post</DialogTitle></DialogHeader>
            {drafting && (
              <MomentDraftPanel
                moment={drafting}
                podcastSlug={podcastSlug}
                xHandle={xHandle}
                token={token}
                onSave={(data) => patchMoment({ podcastSlug, xHandle, momentKey: drafting.momentKey, momentType: drafting.momentType, draftText: data.draftText, cardTemplateId: data.cardTemplateId, cardProps: data.cardProps })}
                onShared={async () => { await setMomentStatus(drafting, "shared"); setDrafting(null); }}
              />
            )}
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 3: Verify it compiles**

Run: `npm test -- components/admin/socialFeed` (existing card/dialog/panel/popover tests still pass) and `npx tsc --noEmit`.
Expected: PASS / no type errors.

- [ ] **Step 4: Commit**

```bash
git add components/admin/socialFeed/SocialFeedList.tsx components/admin/socialFeed/SocialFeedModal.tsx
git commit -m "feat(social-feed): add SocialFeedList + SocialFeedModal"
```

### Task 20: Wire entry point into the Seeding tracker

**Files:**
- Modify: `components/admin/seedingTracker/SeedingTrackerRowMenu.tsx`
- Modify: `components/admin/seedingTracker/SeedingTrackerRow.tsx`
- Modify: `components/admin/SeedingTrackerSection.tsx`
- Test: `components/admin/seedingTracker/__tests__/SeedingTrackerRowMenu.test.tsx`

Adds a "Social Feed" menu item (nomination rows only) that parses `podcastSlug`/`xHandle` from the row's `href` and opens `SocialFeedModal`, whose state lives in `SeedingTrackerSection`.

- [ ] **Step 1: Write the failing test (menu)**

```tsx
import { render, screen, fireEvent } from "@testing-library/react";
import { SeedingTrackerRowMenu } from "../SeedingTrackerRowMenu";

describe("SeedingTrackerRowMenu social feed item", () => {
  it("shows Social Feed for nomination rows and calls back with parsed target", () => {
    const onOpenSocialFeed = jest.fn();
    render(
      <SeedingTrackerRowMenu
        pageType="nomination"
        href="/podcasts/jre/guests/saylor"
        campaignName="JRE × Michael Saylor"
        onOpenSocialFeed={onOpenSocialFeed}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /admin actions/i }));
    fireEvent.click(screen.getByText(/social feed/i));
    expect(onOpenSocialFeed).toHaveBeenCalledWith({ podcastSlug: "jre", xHandle: "saylor", campaignName: "JRE × Michael Saylor" });
  });

  it("does not show Social Feed for podcast rows", () => {
    render(<SeedingTrackerRowMenu pageType="podcast" href="/podcasts/jre" />);
    fireEvent.click(screen.getByRole("button", { name: /admin actions/i }));
    expect(screen.queryByText(/social feed/i)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- components/admin/seedingTracker/__tests__/SeedingTrackerRowMenu.test.tsx`
Expected: FAIL (prop/menu item not present).

- [ ] **Step 3: Edit `SeedingTrackerRowMenu.tsx`**

Add the import for an icon and the new props + the parse helper + the menu item. Change the component signature and add the item at the top of the dropdown:

```tsx
// add Share2 to the lucide import line:
import { MoreVertical, Sparkles, ExternalLink, Share2 } from "lucide-react";

// add to the top of the file (after imports):
import type { SocialFeedTarget } from "@/components/admin/socialFeed/SocialFeedModal";

function parseNominationHref(href: string): { podcastSlug: string; xHandle: string } | null {
  const m = href.match(/^\/podcasts\/([^/]+)\/guests\/([^/?#]+)/);
  return m ? { podcastSlug: m[1], xHandle: decodeURIComponent(m[2]) } : null;
}

// update the props interface:
interface SeedingTrackerRowMenuProps {
  pageType: PageType;
  href: string;
  campaignName?: string;
  onOpenSocialFeed?: (target: SocialFeedTarget) => void;
}

// update the component signature:
export function SeedingTrackerRowMenu({ pageType, href, campaignName, onOpenSocialFeed }: SeedingTrackerRowMenuProps) {
```

Then, immediately inside `<DropdownMenuContent ...>` (before the existing "Open page" item), add:

```tsx
          {pageType === "nomination" && onOpenSocialFeed && (
            <>
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={() => {
                  const parsed = parseNominationHref(href);
                  if (parsed) onOpenSocialFeed({ ...parsed, campaignName: campaignName ?? "" });
                }}
              >
                <Share2 className="mr-2 h-3.5 w-3.5 text-purple-500" />
                Social Feed
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
```

- [ ] **Step 4: Edit `SeedingTrackerRow.tsx`**

Thread the callback through. Update the signature and the menu usage:

```tsx
import type { SocialFeedTarget } from "@/components/admin/socialFeed/SocialFeedModal";

export function SeedingTrackerRow({
  row,
  onOpenSocialFeed,
}: {
  row: SeedingOverviewRow;
  onOpenSocialFeed?: (target: SocialFeedTarget) => void;
}) {
```

And replace the existing menu render line:

```tsx
        <SeedingTrackerRowMenu
          pageType={row.page_type}
          href={row.href}
          campaignName={row.name}
          onOpenSocialFeed={onOpenSocialFeed}
        />
```

- [ ] **Step 5: Edit `SeedingTrackerSection.tsx`**

Own the modal state and pass the callback to each row. Add imports + state, pass the prop in the `rows.map`, and render the modal.

```tsx
// add imports:
import { SocialFeedModal, type SocialFeedTarget } from "@/components/admin/socialFeed/SocialFeedModal";

// inside SeedingTrackerSection(), add state near the other useState calls:
const [socialFeedTarget, setSocialFeedTarget] = useState<SocialFeedTarget | null>(null);

// in the rows.map, pass the callback:
{rows.map((row) => (
  <SeedingTrackerRow
    key={`${row.page_type}:${row.page_id}`}
    row={row}
    onOpenSocialFeed={setSocialFeedTarget}
  />
))}

// just before the closing </TooltipProvider>, render the modal:
<SocialFeedModal target={socialFeedTarget} onClose={() => setSocialFeedTarget(null)} />
```

- [ ] **Step 6: Run the menu test + existing seeding tests**

Run: `npm test -- components/admin/seedingTracker`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add components/admin/seedingTracker/SeedingTrackerRowMenu.tsx components/admin/seedingTracker/SeedingTrackerRow.tsx components/admin/SeedingTrackerSection.tsx components/admin/seedingTracker/__tests__/SeedingTrackerRowMenu.test.tsx
git commit -m "feat(social-feed): wire Social Feed entry point into seeding tracker"
```

---

## Phase 5 — End-to-end verification

These can't be covered by jest (OpenAI, iframe capture, real DB). Run after the migrations are applied to a dev/branch Supabase and the 5 templates exist.

- [ ] **Full type + unit pass:** `npx tsc --noEmit` and `npm test -- lib/social-feed pages/api/v2/admin/social-feed components/admin/socialFeed components/admin/seedingTracker` → all PASS.
- [ ] **Lint:** `npm run lint` → no new errors in touched files.
- [ ] **Manual / Playwright (localhost:3100):**
  1. `/admin` → Seeding tab → open the 3-dot menu on a nomination row → click **Social Feed**.
  2. Confirm the modal lists milestone/comment/video/catalyst moments for that campaign.
  3. Click **Draft post** on a milestone → AI copy appears, share-card preview renders, **Download image** saves a 1200×630 PNG, **Copy text** copies.
  4. **Add moment** → Announcement → fill headline/body → it appears in the feed.
  5. **Add moment** → Catalyst/Sponsor with "also add to Key Catalysts" → appears in feed AND on the nomination page's catalysts section.
  6. **Mark shared** moves a moment to the Shared filter; **Dismiss** hides it from Active.
  7. **Milestones** popover: change first/interval, save, reopen feed → milestone rows reflect new thresholds.
- [ ] **Capture proof:** screenshot the feed + a downloaded card; confirm no console/network errors.

---

## Self-review notes

Run the writing-plans self-review against the spec before execution (spec coverage, placeholder scan, type-name consistency across tasks). Fix inline.


