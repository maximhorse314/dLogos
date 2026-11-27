# Admin Hub: per-page admin console for podcast, speaker and nomination pages

**Status:** BUILT AND SHIPPED (phases 1 → 4, 2026-08-19). RETIRED — this spec is
scaffolding and is to be DELETED once the wire-up PR merges, per the architecture-doc
SOP. `docs/features/admin-hub/architecture.md` is the durable record and is what to read; where
the two disagree the doc is right. The same goes for the five plan files
(`docs/superpowers/plans/2026-08-1{7,8,9}-admin-hub-*.md`). One correction worth
carrying while it still exists: the hub did NOT replace the pencil dropdown (see below)
— the pencil owns the tool modals and the hub drives it.

**Author:** Fable (for @ankit), 2026-08-17
**Architecture doc:** [`docs/features/admin-hub/architecture.md`](../../../features/admin-hub/architecture.md) (Planned)
**Replaces:** the pencil `AdminEditButton` dropdown and the nomination page's
"Custom share templates 0 / 9" button, plus the `/admin` → Tweets → "Podcasts" sub-tab.

---

## 1. What we are building

One **Admin Hub** per page (podcast, speaker, nomination): a full-screen admin console a
non-technical @dlogos.xyz admin opens from the page itself, or from `/admin` after
searching for the entity. It puts everything an admin does to a page as it gains
momentum in one place: what is happening (momentum snapshot, seeding status), every
share graphic for the page (auto cards, custom uploads, campaign cards, with image
overrides), milestone posts (per-entity view of a comprehensive registry, manual and
automatic, posting as @dlogosxyz), a composer, append-only notes with author and time,
and the existing page tools re-homed.

Two things this project also fixes on the way, because the hub cannot be honest without
them: (1) nomination milestone tweets are **dead in production** (the only sender is the
`podcast-nomination-votes-notifier` Edge Function, which fires on the deprecated
`podcast_nomination_votes` table nothing writes to); (2) podcasts and speakers have
**one** share card each and no admin cards, while nominations have five tones, nine
custom slots and 68 admin HTML cards.

**In scope:** the hub UI (three entity kinds), the mock data source, the `/admin` Hub tab
with entity search, the milestone registry + detection + posting pipeline, notes,
generalized custom uploads, persisted image overrides, the composer, the share-card
redesign (delphi register, light + dark) with new podcast-only and speaker-only families.

**Out of scope (deliberate):** host-facing access (Host Studio may mount the same
sections later; the components are built entity-first for that, nothing more); a
render-history section; campaign-ops links (Linear / Slack / Airtable / Drive; a one-line
add later); analytics capture on the hub (admin-internal, consistent with the rest of
admin tooling; logged in tech-debt); editing or deleting notes; petition (legacy
`campaign_milestone_*`) tweets, which stay as they are.

### Decisions ratified by Ankit (2026-08-17)

| # | Decision |
|---|---|
| D1 | Container = full-screen modal with a left section rail. Same component mounted from the page button and inline in the `/admin` Hub tab. Section lives in the URL (`?hub=<section>`). |
| D2 | The hub REPLACES the pencil dropdown and the custom-share-templates button. Star + share stay in the nav. |
| D3 | Milestones are broad: votes, thoughtful (admin-featured) comments, top questions, catalysts, speaker momentum, podcast momentum, podcast top-3 leaderboard, new nominations. Global config + per-entity preview + per-entity text override + AI draft. |
| D4 | The dead auto-post is re-wired: detection on `nomination_signatures`, posting through the X API from ops-runner. |
| D5 | Notes are append-only: body + author (the admin's dlogos email) + timestamp. Nothing editable. |
| D6 | Share Cards = one gallery, three groups (Auto / Custom uploads / Campaign cards). Custom slots + carousel extend to podcast and speaker pages, but on those two they do NOT drive the default OG image yet. |
| D7 | Card redesign: delphi register, light AND dark variants, the brand violet as today; candidates previewed and approved before the sweep; new podcast-only and speaker-only families. |
| D8 | Image overrides: per-render URL fields plus a "Save as this page's share image" checkbox that persists. |
| D9 | Global milestone settings (enable, test mode, ladders) stay in `/admin`; the hub is per-entity and links out. |
| D10 | Audience: @dlogos.xyz admins only. |
| D11 | Overview carries the momentum snapshot and this page's seeding status. Composer is in. Render history is out. |
| D12 | Delivery: frontend with mocks for all three kinds first, reviewed on a localhost; backend only after it looks right. |

---

## 2. Surfaces and mounts

### 2.1 The button on the three pages

`components/admin/hub/AdminHubButton.tsx` renders one control labelled **Admin Hub** in
the existing `adminEdit` slot of `V3SectionNav` (podcast, speaker) and
`NominationSectionNav` (nomination), replacing `AdminEditButton` + 
`CustomShareTemplatesAdminButton` in phase 4. Same 28px row height as the icon buttons
beside it (the guest page already fought an 8px hydrate jump here). Gate is the existing
one: `userSignedIn && isDLogosEmail(userInfo.email)`.

### 2.2 `/admin` → Hub tab

`components/admin/HubAdminSection.tsx`: an entity search (podcast / speaker / nomination
segmented) over the endpoints the admin share-cards `NominationPicker` already uses
(`/api/v2/podcasts?search=`, `/api/v2/profiles/search?…&skipAutoCreate=true`) plus a
nomination lookup for the pair, then the hub mounted **inline** (no modal chrome) with the
same rail. Deep link `?tab=hub&kind=nomination&podcast=<id>&profile=<id>&hub=milestones`
(`/admin` reads no query today; `activeTab` is local state, so `?tab=` support is added in
phase 4 for the Hub tab and left in place for the others). Remember pages/admin/index.tsx
has TWO tab bars (g144); the guard test enforces both.

### 2.3 Prototype route (phase 1 review surface)

`pages/prototypes/admin-hub.preview.tsx`, guarded exactly like `/prototypes/match`
(`getStaticProps` → `notFound` unless `NEXT_PUBLIC_PREVIEW_ROUTES==="true"`, g53). A normal
AppLayout page (so it has the QueryClientProvider, g149) with a three-way switcher
(podcast / speaker / nomination fixtures), the Admin Hub button opening the modal, and the
mocked `/admin` Hub search underneath.

---

## 3. Hub anatomy

Header: entity mark (gold ring speaker / violet plate podcast / pair for a nomination),
name, kind chip, "Open page ↗", close. Left rail (desktop) / top pill row (mobile) holds
five sections:

| Section | URL key | What it shows | Actions |
|---|---|---|---|
| Overview | `overview` | Momentum snapshot (see 3.1) + Seeding strip (see 3.2) | Seed (opens SeedingModal), Manage page |
| Share Cards | `share` | Three groups: Auto, Custom uploads, Campaign cards; image override panel | Preview, Download PNG, Copy image link, Use in Composer, Upload/Remove slot, carousel order, Save overrides (+ persist) |
| Milestones | `milestones` | Per-rule rows for this entity: state (fired at / next at / muted), template preview with real numbers, per-entity override, this entity's post history | Post now, Post test, Edit override, Mute, AI draft, "Global settings ↗" |
| Composer | `compose` | Text (280 with t.co link math), attached card, preview, test-mode banner | Post, Post test |
| Notes | (inside Overview, below Seeding, per Ankit 2026-08-18) | Append-only list newest first: body, author, time | Add note |
| Tools | `tools` | The re-homed pencil tools grouped Content / People / Votes / Toggles | Each opens its existing modal |

### 3.1 Momentum snapshot (Overview)

Six cells, one row, delphi stat-rail recipe. Per kind:

- **Nomination:** votes (total), 7-day votes, comments, shares, next milestone (rule + how
  far), last post (rule + when, or "none yet").
- **Podcast:** votes across nominations, 7-day votes, guests nominated, top guest (name +
  votes), next milestone, last post.
- **Speaker:** votes across shows, 7-day votes, shows nominated on, top show, next
  milestone, last post.

A cell whose read is not available renders "unknown", never 0 (the count-we-were-not-given
rule from the nominate flow). Live sources (phase 3): `nomination_signatures` counts (7-day
via `get_podcast_nomination_votes` `days`), `nomination_shares`, `get_user_list` for
speaker totals, `milestone_posts` for last post, the registry for next milestone.

### 3.2 Seeding strip (Overview)

Shows seeded / not-seeded chips for this page (the tracker's `sections.ts` already lists
the sections per page type) with one Seed button that opens the existing `SeedingModal`
for this surface. Read through a NEW single-page RPC
`get_admin_seeding_status(kind, podcast_id, profile_id)` that keys nominations on
`nominee_profile_id`: the existing `get_admin_seeding_overview` builds its nomination keys
from non-null `x_handle` only (migration 20260804120000, `nomination_keys` CTE), so an
X-less nomination returns no row there. The new RPC reuses the same per-section flag
expressions (generated from the overview body, g104's script pattern) so the two cannot
disagree; the tracker's own X-less gap is logged in tech-debt, not fixed here.

---

## 4. Entity model and data source (the seam that makes frontend-first clean)

`components/admin/hub/types.ts`:

```ts
export type HubEntityKind = "podcast" | "speaker" | "nomination";
export interface HubEntity {
  kind: HubEntityKind;
  /** podcast: podcasts.id · speaker: profiles.id · nomination: `${podcast_id}:${nominee_profile_id}` */
  key: string;
  name: string;              // "Michael Saylor on The Joe Rogan Experience" for a nomination
  href: string;              // the public page
  podcast?: { id: string; slug: string; name: string; imageUrl: string | null };
  speaker?: { id: string; slug: string; name: string; xHandle: string | null; imageUrl: string | null };
}
export interface HubDataSource {
  overview(e: HubEntity): Promise<HubOverview>;
  seeding(e: HubEntity): Promise<HubSeedingStatus>;
  cards(e: HubEntity): Promise<HubCardGallery>;           // auto + uploads + campaign
  saveUpload(e, slot, file): Promise<void>; removeUpload(e, slot): Promise<void>; saveCarousel(e, slots): Promise<void>;
  saveShareOverrides(e, overrides, persist: boolean): Promise<void>;
  milestones(e: HubEntity): Promise<HubMilestoneView>;    // rules × state × history
  saveMilestoneOverride(e, ruleKey, patch): Promise<void>;
  post(e, input: HubPostInput): Promise<HubPostResult>;   // rule post, test post, composer post
  notes(e: HubEntity): Promise<HubNote[]>; addNote(e, body): Promise<HubNote>;
  tools(e: HubEntity): HubToolCapabilities;               // which tool groups apply
}
```

Two implementations, one interface: `data/mock.ts` (phase 1; fixtures under
`data/fixtures/` for the three kinds, realistic names/counts pulled from prod, no
invented people in voter lists beyond initials) and `data/live.ts` (phase 3; TanStack
queries per `lib/queryKeys.ts::adminHubKeys`, mutations optimistic where cheap). Sections
receive the source through context and never branch on which one they got. Mock writes
mutate in-memory state so the prototype feels real (add a note, it appears; upload a slot,
it renders).

---

## 5. Share Cards section

**Auto** = the canvas cards for this kind rendered live in the browser
(`lib/canvas-share/renderShareTemplate`), which today means: nomination = default +
casual / thoughtful / rally / hype; podcast = default; speaker = default. After the
redesign track (section 9) each kind has a light and a dark default plus the tone set.

**Custom uploads** = the nine slots + carousel order the nomination page has today,
generalized to all three kinds (D6). The nomination page keeps using position 1 as its
default OG image; podcast and speaker pages store the uploads and show them in the hub
and their share modals but do not swap their OG image yet.

**Campaign cards** = the admin HTML share-card templates (`share_card_templates`) filtered
to this kind (`needsGuest` / `needsPodcast` today; a `kind` column comes with the redesign
so podcast-only and speaker-only families are addressable), pre-filled from this entity
through the existing binding model and rendered in the existing iframe capture. Selecting
one lands on the same three-step render flow, with step 1 (pick) already done.

**Image override panel** (D8): the fields are the image bindings the current template
family reads (speaker photo, podcast art, background, sponsor logo). Per-render by
default; the checkbox "Save as this page's share image" persists to
`page_config.share_overrides` on the entity's config column (podcasts.page_config /
profiles.page_config / podcast_nomination_metadata.page_config).

**Read contract, one resolver.** Today every generation caller hands
`ensureDefaultShareImages` / `renderShareTemplate` RAW image URLs (postNominationSignature,
postPendingNominationSignature, UniversalShare, KOLProfileView, the guest page,
useEnsureShareImages, ShareImagePreview), so deleting a cached image after saving an
override would just let the next voter regenerate it from the original photo. Therefore:
`lib/share-templates/effectiveImages.ts::resolveEffectiveShareImages(entity, raw)` is the
ONE place `override ?? raw` is decided; `ensureDefaultShareImages` gains the entity refs and
calls it (one cached `GET /api/v2/share-overrides?kind&podcast&profile`, public read, 5-min
s-maxage) before drawing, so every existing caller inherits overrides without changing;
the hub's own previews call the same resolver with the per-render fields layered on top.
`share_overrides` is added to all three `.strict()` config schemas
(`schemas/admin-ops/podcastPageConfig.ts`, `profilePageConfig.ts`, the nomination
`PageConfigSchema` in `podcastNominationMetadata.ts`) as an optional strict object
`{ speakerImageUrl?, podcastImageUrl?, backgroundUrl?, sponsorLogoUrl? }`, otherwise the
first layout save on a page carrying an override is rejected whole. A persisted change
invalidates the page's cached share images (existing `storage.remove` invalidation), so the
OG image regenerates on the next ensure, now through the resolver.

Every card offers Preview (large), Download PNG, Copy image link (uploads a rendered PNG
to the existing `seo-images` bucket under `share/hub/<kind>/<key>/…` when it is not a
stored asset already), and Use in Composer (hands the PNG to section 7).

---

## 6. Milestones

### 6.1 The registry (one registry, one helper)

`constants/milestone_registry.ts` defines every rule once; nothing else carries rule
names inline. Shape:

```ts
export interface MilestoneRule {
  key: MilestoneRuleKey;              // "nomination.votes", "podcast.leaderboard", ...
  entity: HubEntityKind;
  label: string;                      // admin-facing
  metric: "signatures_total" | "signatures_7d" | "comment_featured" | "question_upvotes"
        | "catalyst_added" | "shows_count" | "nominations_count" | "leaderboard_top3"
        | "pledge_total_cents";
  trigger: { kind: "ladder"; defaults: number[] } | { kind: "event" } | { kind: "cadence"; every: "week" | "day" };
  variables: readonly string[];       // {{guest_handle}} {{vote_count}} {{podcast_name}} {{link}} {{speaker_name}} {{shows_count}} {{top3}} ...
  cardFamily: string;                 // which share-card family attaches by default
  enabledByDefault: boolean;
}
```

v1 rules (D3), each with metric, trigger, default card:

| Rule | Entity | Fires when | Card family |
|---|---|---|---|
| nomination.votes | nomination | signatures cross the ladder (today's 5…1000 stays the default) | milestone / progress |
| nomination.comment_featured | nomination | an admin stars a comment (`is_featured` flips true) | quote |
| nomination.top_question | nomination | a question crosses N upvotes (ladder, default 10 / 25 / 50) | top-question |
| nomination.catalyst_joined | nomination | a catalyst row is added | catalyst |
| nomination.pledge_total | nomination | pledge total crosses $N (registered, **disabled** until pledging is live) | milestone |
| speaker.votes | speaker | votes across all shows cross the ladder | milestone |
| speaker.momentum | speaker | N votes in the last 7 days (ladder, default 25 / 50 / 100) | momentum |
| speaker.new_show | speaker | nominated on a new show; shows count crosses 2 / 3 / 5 | which-podcast |
| podcast.votes | podcast | votes across all nominations cross the ladder | milestone |
| podcast.momentum | podcast | N votes in the last 7 days | momentum |
| podcast.leaderboard | podcast | weekly cadence, and whenever the top 3 changes | leaderboard (top 3, gold-ring speakers on the brand plate) |
| podcast.new_nomination | podcast | a new guest on this show reaches its first 5 votes | launch |
| podcast.nominations | podcast | guests nominated cross 5 / 10 / 25 / 50 | which-speaker |

`hydrateMilestoneVariables(rule, entity, metricValue)` is the one helper that produces the
template variables for a rule; both the hub preview and the poster job call it, so what the
admin previews is what posts.

### 6.2 Per-entity view (in the hub)

One row per rule that applies to this kind: state chip (fired at N on <date> / next at N,
currently M / muted), the resolved template rendered with this entity's real numbers, an
override editor (text override + mute toggle, stored per entity), and this entity's post
history (content, when, status, tweet link, test badge). Actions: **Post now** (uses the
resolved template, attaches the rule's default card as rendered for this entity), **Post
test** (records a `test_mode` row, posts nothing), **AI draft** (asks the LLM through the
existing seeding pipeline for 3 alternative texts in the German register, admin picks one
into the override; prompt key `milestone.draft` in the prompt registry). "Global settings"
links to `/admin` → Tweets.

### 6.3 Global settings (in `/admin`, D9)

The existing Tweets → "Podcasts" sub-tab becomes **Milestones**: one config row (enabled,
test_mode, X posting on/off), and per rule: enabled, ladder values, default template(s).
The petition "Campaigns" sub-tab is untouched.

### 6.4 Pipeline (phase 3): detect → queue → post

```
nomination_signatures INSERT ─▶ STATEMENT-level AFTER trigger with a transition table
                                (REFERENCING NEW TABLE): per touched (podcast, nominee),
                                nominee and podcast, prev = current − rows inserted in this
                                statement, and INSERT one milestone_events row for EVERY
                                enabled ladder value in (prev, current] (dedupe UNIQUE
                                (rule_key, entity, threshold)). Crossing, never equality: a
                                row-level trigger in a bulk statement (Add votes / CSV /
                                upload-votes) sees the whole statement's count and would
                                skip every intermediate threshold.
launch baseline ─▶ the enabling migration backfills events for every threshold ALREADY
                   passed with status='baseline' (never dispatched), so switching the
                   system on does not emit months of historical milestones.
nightly pg_cron ─▶ reconcile_milestone_events(): inserts any threshold ≤ current count
                   with no event row (dedupe wins), catching anything a trigger missed.
comment featured / catalyst added / question upvote ─▶ same pattern on their tables
pg_cron hourly ─▶ detect_milestone_windows(): 7-day momentum ladders, new_show, leaderboard
                  top-3 change and weekly cadence, nominations counts
pg_cron every 5 min ─▶ dispatch_milestone_events(): net.http_post to Edge Function
                        milestone-dispatch (holds OPS_RUNNER_URL + WORKER_API_KEY as Supabase
                        secrets, the exact pattern polls-generate-trigger uses)
ops-runner POST /jobs/milestone-post ─▶ defineBackgroundJob("milestone-post"): CLAIM the
                        event (pending → claimed, one UPDATE … WHERE status='pending'
                        RETURNING; a claim that returns no row means another worker has it),
                        write the milestone_posts row FIRST with status='posting' and a
                        content_hash, load rule + template (+ per-entity override, honour
                        mute), hydrate variables, render/attach card (see O1), then post via
                        X API v2 as @dlogosxyz and set status='sent' + tweet_id.
                        FAILURE SEMANTICS, because an X create-tweet is not idempotent and
                        cannot commit atomically with Supabase: a failure BEFORE the request
                        is issued (render, hydration, missing creds, mute) → status='failed'
                        and auto-retry with backoff; any failure AFTER the request is issued
                        (timeout, 5xx, network reset, worker death) → status='ambiguous', NO
                        auto-retry. The ops-runner boot reaper marks any row still 'posting'
                        as 'ambiguous'. A `milestone-reconcile` job then reads the
                        @dlogosxyz timeline (users/:id/tweets, last 100) and matches by
                        content_hash: match → 'sent' + tweet_id; no match after 15 minutes →
                        stays 'ambiguous' and surfaces in the hub's history as "Verify on X"
                        with "Mark posted (paste tweet URL)" and "Retry" (operator approval,
                        never automatic). The event + post rows are the durable record; the
                        in-memory queue is only the scheduler.
Manual "Post now" and the Composer ─▶ Next admin route ─▶ the same job with source=manual.
```

X posting is an environment-gated external write: `X_POSTING_ENABLED` on the droplet env
(default off), plus the config row's `test_mode`. In test mode the job records the row and
posts nothing. The four `TWITTER_*` secrets the Edge Function already holds move to the
droplet env (`ops-runner/src/services/x/`, a small OAuth 1.0a client: create tweet v2,
media upload v1.1). The deprecated `podcast_nomination_votes_notifier_trigger` and its
tweet branch are dropped in the same phase; the Edge Function's Slack/email legs are
already served elsewhere (a28).

**Migration of the existing tables:** `milestone_thresholds` → `milestone_rules` rows for
`nomination.votes`; `milestone_tweet_templates` → `milestone_templates` with
`rule_key="nomination.votes"`; `milestone_tweet_history` → `milestone_posts`;
`milestone_tweet_config` stays as the singleton (gains `x_posting_enabled`). Old tables are
dropped only after the admin tab reads the new ones.

---

## 7. Composer

Post as @dlogosxyz from the hub: textarea (280 counting every URL as 23), optional
attached card (from Share Cards → Use in Composer, or pick from the gallery inline),
preview that mimics an X post, test-mode banner when the config row is in test mode,
**Post** / **Post test**. Goes through the same `milestone-post` job with
`source="manual"`, `rule_key=null`; recorded in `milestone_posts` with `posted_by`. The
attached card is a browser-rendered PNG uploaded to `seo-images` first; the job attaches by
URL.

## 8. Notes (D5)

`admin_entity_notes` (id, entity_type, podcast_id, profile_id, body, author_email,
author_profile_id, created_at). Typed FKs + a CHECK that the pair matches the entity type
(the polls subject pattern). `REVOKE UPDATE, DELETE` from every role but service_role,
plus a raise trigger, so append-only is a property of the table not the UI. Routes: `GET
/api/v2/admin/hub/notes?…`, `POST` (body only; author comes from the admin session, never
the client). UI: textarea + Add; list newest first with author + relative time (mount-gated,
g116).

## 9. Tools

The pencil's items, unchanged in behaviour, re-homed. Implementation: extract the item
list from `AdminEditButton` into `components/admin/hub/toolsRegistry.ts` (id, label, icon,
group, applies-to kinds, open handler), consumed by the hub's Tools section; the dropdown
is deleted in phase 4 once every page mounts the hub. Groups: **Content** (Seed with AI,
Manage page, Customize layout, Embed media, Deep dive links) · **People** (Manage hosts,
Manage sponsors, Replace speaker photo, Set hosts podcast) · **Votes** (Add votes, Add
voters from CSV, Add voters from tweet, Bulk create nominations) · **Toggles** (Enable
pledges, Enable boosting). The modals themselves are not touched.

---

## 10. Share-card redesign track (parallel, a Fable subagent)

Direction (D7): delphi register (paper / ink / gold / the brand violet), **light and dark**
variants, the shape grammar (gold-ring circles for people, violet plate for shows, teal
hex for fans, `BlinkerArrow` between a pair), Author for display, German-register copy.

1. **Inventory first**: the subagent reads the 68 HTML kinds (17 × 4 colours, seeded in
   migrations), the canvas `draw-*` files, and the tone set, and writes a one-page inventory
   (what each card says, what data it needs, which kinds are still worth keeping).
2. **Candidates**: 6 cards = nomination (default, milestone), podcast (default,
   leaderboard), speaker (default, momentum), each light + dark = 12 renders, with real
   prod-pulled data, on `pages/prototypes/share-cards.preview.tsx` (guarded like the hub
   route) served on a localhost for Ankit's approval. Iterate until approved.
3. **Sweep**: canvas defaults + tones re-drawn (`lib/canvas-share/draw-*.ts`, tests
   pinned), the HTML families re-authored and re-seeded (a migration archives the old
   rows and inserts the new: colour axis becomes light / dark, see O2), backgrounds
   re-uploaded through the existing background sub-flow, new podcast-only and
   speaker-only families (leaderboard, momentum, which-podcast, which-speaker, launch), and
   `share_card_templates.kind` added so the hub can filter.

The hub's gallery consumes whatever templates exist; the sweep can land before or after
the hub's backend.

---

## 11. Storage and API (phase 3, all migrations n13-gated for @arnob)

| Table | Purpose |
|---|---|
| `admin_entity_notes` | append-only notes (section 8) |
| `custom_share_templates` | generalized uploads: (entity_type, podcast_id, profile_id, slot 1..9, image_url, carousel_position, created_by); nomination rows migrated in from `nomination_custom_share_templates` (x_handle → nominee_profile_id); the old table dropped after the hero-carousel read path moves |
| `milestone_rules` | rule_key, entity_type, enabled, ladder int[] (or cadence), from the registry defaults |
| `milestone_templates` | rule_key, name, template, is_default, enabled |
| `milestone_entity_overrides` | rule_key + typed entity refs, template_override, muted |
| `milestone_events` | queue: rule_key, entity refs, threshold / metric_value, dedupe key UNIQUE, status baseline / pending / claimed / done / failed |
| `milestone_posts` | history: rule_key nullable, entity refs, content, content_hash, card_url, tweet_id, status posting / sent / failed / ambiguous / test_mode, is_test, source auto/manual, posted_by, error |
| `page_config.share_overrides` | persisted image overrides on the existing config columns (no new table) |

Routes, all `requireAdmin`, standard envelope with `message` set on every path:
`/api/v2/admin/hub/{overview,seeding,cards,uploads/[slot],carousel,share-overrides,milestones,milestone-overrides,post,notes}`, each taking the typed entity refs. Public
reads that already exist (the nomination hero carousel) keep their routes and are
repointed at the generalized table.

Demo mode: every new table gets a fixture or an `OUT_OF_DEMO_SCOPE` entry, and every new
`.rpc` a handler or ledger entry (coverage test fails otherwise).

---

## 12. Design register and copy

Delphi (d11): the hub wears the explore-delphi tokens (light + dark, since admins are
signed in and dark is available to them) inside its own overlay root (it portals outside
the page's `.root`, g106; the overlay class sets `position: fixed` after the root recipe so
the `.root { position: relative }` trap, g105, cannot lay it out in flow). No stock
Tailwind slate dashboard chrome. Copy follows `docs/german-copy.md` (d7): no em dashes, no
exclamation marks, one term per concept ("post", never "tweet", in admin-facing copy;
"card", never "template", for a rendered graphic; "template" only for the editable text
or HTML). Numbers carry units and are real or "unknown".

---

## 13. Delivery phases and gates

| Phase | Ships | Gate |
|---|---|---|
| **1. Frontend with mocks** | `components/admin/hub/*` (shell, six sections, mock source, three fixtures), prototype route with kind switcher + mocked `/admin` search, `HubAdminSection` skeleton | tsc, eslint, jest on pure logic (URL section state, 280 counting, override merge, registry helpers), Playwright light/dark at 1440 + 390 against `next build` + `next start` (g115), review on a localhost |
| **2. Share-card candidates → sweep** | inventory, 12 candidate renders, approval, sweep + new families + `kind` column | visual approval by Ankit; jest on draw functions; migration order check |
| **3. Backend** | tables + routes above, live data source, registry + detection + dispatch + `milestone-post` job + X client, composer, notes, uploads generalization, share overrides in the canvas chokepoint, milestone table migration, deprecated notifier trigger dropped | pgTAP for every table/trigger, ops-runner jest + typecheck, route tests under `__tests__/pages/api/…` (never under `pages/`, g148), migrations:check-order after commit (g103), a real test-mode post on staging, one real post from testnet with `X_POSTING_ENABLED` on a throwaway account or with Ankit watching |
| **4. Wire + retire** | Admin Hub button on the three pages, pencil + custom-templates button deleted, `AdminEditButton` reduced to the tools registry, Tweets → Podcasts sub-tab replaced by Milestones global settings, architecture doc flipped to Active, spec + plan retired | tsc, `next build`, browser pass on all three pages against a prod build in both themes, adminTabs guard test |

All phases land on ONE branch, `feature/admin-hub`, and ship as ONE PR to `develop` at the end (Ankit, 2026-08-18: no branch stacking); every phase is still reviewed and gated on its own before the next starts, and the guarded route keeps prod untouched throughout.

---

## 14. Open decisions

- **O1 Auto-post card attachment.** Cards render in the browser today (canvas / iframe).
  For phase 3 auto-posts the recommendation is text + link (X unfurls the page's OG image,
  which is the nomination's default card), and cards attach only to manual / composer
  posts, which the browser renders. Phase 3b: port the canvas family to `@napi-rs/canvas`
  in ops-runner (the `draw-*` functions take a 2D context, so they port) so auto-posts
  carry the rule's card. Ankit to confirm 3 vs 3b timing.
- **O2 Colour axis.** The 68 cards are 17 kinds × purple / black / white / gold. The
  redesign proposes light / dark only (34 + new families), archiving the four-colour rows.
  Confirm at candidate review.
- **O3 Nomination OG on podcast / speaker pages** stays as-is (D6); revisit once the
  redesigned defaults land.
- **O4 AI draft** uses the seeding pipeline in DEBUG on non-prod (fixture text) and the
  real model in prod; confirm this is acceptable for a text-only prompt.

## 15. Risks

- The nomination page is 5,300+ lines; wiring the button touches its nav only. Section
  modals it already owns (layout, hosts, sponsors) are opened through callbacks the Tools
  section receives, exactly as `AdminEditButton` receives them today.
- The `nomination_custom_share_templates` → generalized table move changes a public read
  (the hero carousel); it ships behind a compat read until the hook is repointed and is
  verified on the deployed preview, not a dev server.
- X API access: posting needs the same OAuth 1.0a keys the Edge Function has; if they are
  not on the droplets, phase 3's last gate slips, nothing else does.
- Duplicate posts are the one irreversible failure in this system; the ambiguous state and
  operator-approved retry above exist so a retry can never post twice on our own. The
  reconcile job needs read access to the account timeline (same app credentials).

---

## 16. Phase 1 outcome and carry-overs (2026-08-18)

Phase 1 shipped on `feature/admin-hub` (20 commits over `origin/develop` @80fc12045):
`components/admin/hub/*`, `components/admin/HubAdminSection.tsx`,
`constants/milestone_registry.ts`, `lib/queryKeys.ts::adminHubKeys`, the guarded route
`pages/prototypes/admin-hub.preview.tsx`. Gates: jest 105 suites / 4125 tests, tsc 0, eslint 0,
`next build` exit 0, 57 browser checks (light / dark / mobile) against both `next dev` and
`next build` + `next start`. Reviewed task by task and as a whole branch; final fix wave verified.

Owed to phase 3 (write these into its plan; the reasons are fresh here):

- **Override tokens must be validated at the save boundary.** `resolveMilestoneTemplate` resolves
  an undeclared token to `""` silently, and four rules no longer declare `guest_name` /
  `speaker_name` (their handle variables already degrade to the name for X-less people). A
  per-entity override typed with an undeclared token would post a sentence with a hole. Validate
  against `rule.variables` when the override is saved, or make the resolver report unknown tokens.
- **The poster job calls `hydrateMilestoneVariables` WITHOUT `allowEmpty`** so a missing input
  fails loudly; the hub preview passes `{ allowEmpty: true }`.
- **`HubQueryState`** already renders load failures with Retry in every section; the live
  `data/live.ts` inherits it. `HubPost.cardUrl` exists end to end.
- **Mock-only residuals**, fix when the live source lands: `nomination.pledge_total` (disabled)
  previews `$0` because the mock defaults a null metric to 0 for a money rule; Overview's loading
  state is one line, not the six-cell skeleton.
- **`HubEntityMark.proxied()`** already returns null for a bare filename (g66); the live source
  should still resolve `profiles.image_url` through `getAvatarImageUrl` before handing it over.
- The prototype rebuilds its mock source when auth hydrates (in-session mock state resets once);
  irrelevant once the source is live.
