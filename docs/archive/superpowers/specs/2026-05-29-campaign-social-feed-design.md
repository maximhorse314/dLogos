# Campaign Social Feed (Admin) — Design

**Date:** 2026-05-29
**Status:** Approved (design), pending spec review
**Author:** Ankit + Claude

## Summary

A per-campaign **Social Feed** in the admin panel: a reviewable "firehose" of
shareable moments for a single nomination campaign (e.g. *Joe Rogan × Michael
Saylor*). For each moment the admin gets AI-drafted post copy plus a suggested
share-card visual, and shares it by **copying the text and downloading the
image** to post manually. Nothing auto-posts.

It is opened by drilling into a row in the existing **Seeding** tracker. It
reuses three systems already in the repo:

- **Share Cards** (`share_card_templates` + `html-to-image` capture) for visuals.
- The **AI seed-page** endpoint pattern (OpenAI `gpt-4o`, JSON responses) for copy.
- The **activity-feed UNION** pattern (`get_user_activity_feed`) for event detection.

## Goals

- Give a campaign manager one screen that surfaces "what's worth posting right now."
- One-click-ish path from a moment → drafted tweet copy + downloadable card image.
- Let admins inject **manual** moments (a key catalyst amplified the campaign, a
  sponsor joined) and get the same draft + visual treatment.
- Remember which moments were **shared** or **dismissed**.

## Non-goals (v1)

- Auto-posting / scheduling / publishing directly to `@dlogosxyz`.
- Shares & referrals moment types (deliberately deferred — not selected for MVP).
- Multi-channel beyond X/Twitter-style copy (copy itself is channel-agnostic).
- Podcast-level or speaker-level feeds.
- Automation rules ("auto-post when X"). The data model leaves a clean hook for
  this later but it is not built now.

## Scope decision: nomination campaigns only

Every selected event source — vote milestones, fan comments, videos, catalysts —
is keyed by `(podcast_id, x_handle)`, i.e. a **nomination page**. So v1 targets
`page_type = 'nomination'` rows only. The "Social Feed" action is hidden on
podcast and speaker rows.

## Entry point

Add a **"Social Feed"** item to `SeedingTrackerRowMenu`
(`components/admin/seedingTracker/SeedingTrackerRowMenu.tsx`), rendered only when
`pageType === "nomination"`. Activating it opens a full-screen sheet/modal built
on the existing `SeedModalShell` pattern.

**Campaign key (decision):** the row already carries `href` of the form
`/podcasts/<slug>/guests/<handle>`. The client parses `slug` + `handle` from it
and passes them to the API, which resolves `podcast_id` from `slug`. This avoids
modifying the heavy `get_admin_seeding_overview` RPC. (Rejected alternative:
extend that RPC to return `podcast_id` + `x_handle` directly — cleaner key, but a
drop-and-recreate of the big RPC for marginal benefit in v1.)

`x_handle` is normalized to canonical form (`lower(replace(handle,'@',''))`)
everywhere, per the repo-wide convention.

## Moment types & data flow

A **moment** is a single shareable event. Four types in v1:

| Type | Source | Detected from |
|------|--------|---------------|
| `milestone` | auto | vote count crossing a **configurable** threshold — default: first at **200**, then **every +100** (200, 300, 400, …). Counted from `nomination_signatures` for the `(podcast_id, x_handle)` pair. Overridable per campaign |
| `comment` | auto | notable signature comments — `nomination_signatures` where `comment` is non-empty, prioritizing `is_featured = true` then longer text, most recent first |
| `video` | auto | `nomination_videos` where `status = 'ready'` and `moderation_status = 'approved'` |
| `catalyst` | manual + auto | admin-added "X amplified / sponsor joined" moments; also auto-surfaces newly added `nomination_catalysts` rows |
| `generic` | manual | admin-authored freeform announcement **not tied to a person** (e.g. press pickup, partnership landed, event/AMA, milestone outside the vote count) — title + body |

### Detection: compute-on-read RPC

New RPC `get_campaign_social_feed(p_podcast_id uuid, p_x_handle text, p_milestone_start int, p_milestone_interval int, p_limit int, p_offset int)`:

- UNIONs the auto sources into a typed result set.
- Each row has a **stable `moment_key`**:
  - milestone → `milestone:<threshold>` (e.g. `milestone:1000`)
  - comment → `comment:<signature_id>`
  - video → `video:<video_id>`
  - catalyst → `catalyst:<catalyst_id>`
- Returns: `moment_type`, `moment_key`, `occurred_at`, `title`, `summary`, and a
  JSONB `payload` with type-specific fields:
  - milestone: `{ threshold, current_count }`
  - comment: `{ signature_id, signer_name, signer_x_handle, comment, signature_number }`
  - video: `{ video_id, mux_playback_id, thumbnail_url, signer_name }`
  - catalyst: `{ catalyst_id, name, x_handle, descriptor, image_url, social_url }`
- `milestone` thresholds are generated from per-campaign config
  (`milestone_start`, default 200; `milestone_interval`, default 100): the set
  `{ start, start+interval, start+2·interval, … }`. It emits one row per
  threshold `<= current_count`, so an admin can still surface an earlier
  milestone they missed. Each is de-duped by its stable `moment_key`, so a given
  threshold is only ever actioned once.
- `x_handle` matched via the canonical normalization on both sides.

This stays fresh, duplicates no source data, and mirrors the proven
`get_user_activity_feed` union shape — just keyed by campaign instead of user.

### State: one overlay table

`campaign_social_moments` — rows created **lazily**, only when an admin acts on a
moment (drafts/shares/dismisses) or creates a manual moment:

```
id              uuid primary key default gen_random_uuid()
podcast_id      uuid not null references podcasts(id) on delete cascade
x_handle        text not null                 -- canonical (lower, no '@')
moment_key      text not null                 -- stable key (manual: 'manual:<uuid>')
moment_type     text not null                 -- milestone|comment|video|catalyst|generic
source          text not null                 -- 'auto' | 'manual'
status          text not null default 'new'   -- new|drafted|shared|dismissed
payload         jsonb                          -- full content for manual moments
draft_text      text                           -- AI copy, admin-editable
card_template_id uuid references share_card_templates(id) on delete set null
card_props      jsonb
shared_at       timestamptz
dismissed_at    timestamptz
created_by      uuid references profiles(id) on delete set null
created_at      timestamptz not null default now()
updated_at      timestamptz not null default now()
unique (podcast_id, x_handle, moment_key)
```

RLS: service-role only (admin endpoints use the service-role client). `updated_at`
trigger mirrors the `share_card_templates` pattern.

### Config: per-campaign milestone settings

`campaign_social_feed_config` — one optional row per campaign holding milestone
overrides; absence ⇒ defaults.

```
id                 uuid primary key default gen_random_uuid()
podcast_id         uuid not null references podcasts(id) on delete cascade
x_handle           text not null                 -- canonical
milestone_start    int not null default 200
milestone_interval int not null default 100
created_by         uuid references profiles(id) on delete set null
created_at         timestamptz not null default now()
updated_at         timestamptz not null default now()
unique (podcast_id, x_handle)
```

The feed endpoint resolves `(milestone_start, milestone_interval)` from this
table (falling back to `200 / 100`) and passes them into
`get_campaign_social_feed(...)`. Keeping the values as RPC params keeps the
function pure and unit-testable.

### Merge

The `GET` endpoint:

1. Calls `get_campaign_social_feed(...)` for auto-events.
2. Selects `campaign_social_moments` for the pair (overlay + manual moments).
3. Left-joins auto-events to overlay rows by `moment_key`; appends `source='manual'`
   rows; applies status filter; sorts by `occurred_at`/`created_at` desc.

Auto-events with no overlay row default to `status = 'new'`. Dismissed moments are
hidden unless the status filter explicitly requests them.

## AI draft generation

`POST /api/v2/admin/social-feed/draft`

- Body: `{ podcastSlug, xHandle, moment: { moment_type, moment_key, payload } }`
- Builds campaign context (podcast name, guest name + handle, current vote count,
  the moment payload).
- Calls OpenAI `gpt-4o` with `response_format: { type: "json_object" }` — same
  pattern as `pages/api/v2/admin/seed-page/*` and `why-this-matters/generate.ts`.
- Returns `{ text, hashtags: string[], suggestedTemplateKey }`.
- Generated **on demand** (admin clicks "Draft post"), not on feed load — keeps
  token cost down.
- The admin edits the returned copy freely before sharing.

## Visual / share-card integration

Reuse the existing engine end to end:

- Each `moment_type` maps to a default `share_card_templates` template via a
  `suggestedTemplateKey` (resolved by template `name`/slug).
- Bindings auto-fill from `NominationContext` (`source: "nomination" | "podcast"`)
  plus `computed` (vote count) plus `manual` moment fields (comment text, milestone
  number, catalyst name, or the generic announcement title/body).
- Preview renders through `ShareCardLivePreview` (iframe).
- **Download image** → `captureIframe()` → `downloadBlob()` → 1200×630 PNG.
- Admin can switch templates in the draft panel.

**Starter templates (decision):** seed **5 new** templates inside the existing
`share_card_templates` system (one per moment type: milestone, quote/comment,
video, catalyst, generic announcement), authored in the same HTML + bindings
format as existing cards (reuse, don't fork the engine). Created via the existing
admin share-card authoring flow or a seed migration.

## API surface

All routes gated by an admin gate (see refactor note below).

| Method | Route | Purpose |
|--------|-------|---------|
| `GET`  | `/api/v2/admin/social-feed` | Merged feed for `?podcastSlug=&xHandle=&status=&limit=&offset=` |
| `POST` | `/api/v2/admin/social-feed/draft` | AI copy + suggested template for one moment |
| `POST` | `/api/v2/admin/social-feed/moments` | Create a manual moment — catalyst/sponsor **or** generic announcement |
| `PATCH`| `/api/v2/admin/social-feed/moments/[id]` | Save edited draft, set status (shared/dismissed), set card choice |
| `PUT`  | `/api/v2/admin/social-feed/config` | Update per-campaign milestone settings (`milestone_start`, `milestone_interval`) |

Responses use `successResponse()` / `errorResponse()` per repo convention. The
`GET` feed response includes the resolved `config` (`milestone_start`,
`milestone_interval`) so the UI can render the milestone-settings control.

**Manual moment creation** takes a `moment_type` of `catalyst` or `generic`:
- `catalyst` — person fields (name, x_handle, descriptor, image/social url); may
  optionally also write a `nomination_catalysts` row (checkbox: "also add to the
  campaign's Key Catalysts section"), since the two concepts overlap.
- `generic` — freeform `title` + `body`, no person and no catalyst row.

### Admin gate refactor (small, justified)

`requireAdmin` currently lives at
`pages/api/v2/admin/share-cards/templates/_shared/adminGate.ts`. A second consumer
now exists, so lift it to a shared location (e.g. `utils/adminApi.ts` or
`pages/api/v2/admin/_shared/adminGate.ts`) and update the share-cards imports. No
behavior change.

## Components

```
components/admin/socialFeed/
  SocialFeedModal.tsx        # sheet opened from the seeding row (podcastSlug, xHandle, campaignName)
  SocialFeedList.tsx         # filters + list of moment cards + refresh
  MomentCard.tsx             # type-specific summary + actions (Draft/Copy/Download/Mark shared/Dismiss)
  MomentDraftPanel.tsx       # editable AI copy + ShareCardLivePreview + template switcher
  AddMomentDialog.tsx        # manual moment form; type toggle — Catalyst/Sponsor (name, x_handle, descriptor, optional add-to-catalysts) | Generic (title, body)
  MilestoneSettingsPopover.tsx # edit milestone_start + milestone_interval (PUT .../config)
hooks/
  useCampaignSocialFeed.ts   # SWR hook (revalidateOnFocus/Reconnect/IfStale + keepPreviousData)
```

UI surface in `SocialFeedModal`: campaign header (name + avatar + live vote
count), an **"+ Add moment"** button (opens `AddMomentDialog`), a **milestone
settings** control (`MilestoneSettingsPopover`), status/type filters, the moment
list, and the draft panel.

Wiring: `SeedingTrackerRowMenu` gains a "Social Feed" item (nomination rows only)
that opens `SocialFeedModal`.

## Data sources (reference)

- `nomination_signatures` — vote/signature source of truth; `comment`,
  `is_featured`, `signature_number`, `created_at`.
- `nomination_videos` — `status`, `moderation_status`, `mux_playback_id`,
  `thumbnail_url`, `signature_id`.
- `nomination_catalysts` — `name`, `x_handle`, `descriptor`, `image_url`,
  `social_url`, `display_order`.
- `share_card_templates` — `html`, `bindings`, `is_public`, `archived_at`.

## Migrations

Per repo policy, all DDL goes through `supabase/migrations/` and is applied via
CI/CD on merge to `main` (never manually). Guard new DDL defensively
(`if not exists`, existence checks) given known prod drift.

1. `create table campaign_social_moments` (+ indexes, RLS, updated_at trigger).
2. `create table campaign_social_feed_config` (+ unique key, RLS, updated_at trigger).
3. `create function get_campaign_social_feed(...)` (with `p_milestone_start` / `p_milestone_interval` params).
4. Seed 5 starter `share_card_templates` (or author them via the admin UI).

## Testing

- RPC: unit-test `get_campaign_social_feed` returns correct moments + stable keys
  for a seeded campaign (milestone crossing, featured comment, approved video,
  catalyst).
- Merge endpoint: auto-event with/without overlay; manual moment; status filter;
  dismissed hidden by default.
- Draft endpoint: mocked OpenAI returns well-formed `{ text, hashtags, suggestedTemplateKey }`.
- Component: `MomentCard` renders each type; actions call the right endpoints;
  `MomentDraftPanel` capture → download path.

## Open questions (resolved)

- **Campaign key:** href-parsing + server-side slug→podcast_id resolution (not RPC extension). ✅
- **Templates:** seed 5 new templates within the existing share-card engine. ✅
- **Generic moment type:** added — freeform `title`/`body` announcements not tied to a person. ✅
- **Milestone thresholds:** configurable per campaign; default first at 200, then every +100. ✅
