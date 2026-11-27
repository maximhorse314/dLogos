# Tech debt: analytics

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S2][bug] Attribution: what is recorded where, and what is not (2026-10-07)

`lib/attribution.ts` captures `?ref=`, `utm_*`, an outside referrer and the landing path once per
tab. Pledges record all of it on their `consent_affirmed` event payload; votes record only `ref`
(as `referrer_code`).

- Votes carry no UTM tags or landing path: `nomination_signatures` has no column for them. Add
  nullable columns (or a jsonb) if campaign reporting on votes is needed.
- Boosts record nothing: the boost flow (embedded Stripe Checkout) never reads the record. Add it to
  the boost session's metadata or a boost event if boosts need attribution.
- The pledge's record rides a best-effort event insert, so it is lost if that insert fails. Fine for
  reporting; a referral payout would need a real column with an index.
- The vote API refuses a `referrer_code` over 10 characters and used to fail the whole vote on one;
  the client now drops such a ref. The server could ignore an oversized code instead of 400ing.

## [S3][gap] Meta Pixel is off: no Meta ad conversions are measured (2026-10-14)

Decided 2026-10-14: the pixel is off (its long tasks on `/`; it cost the load `fbevents.js` 110 KB gz,
Meta's config 144 KB and two ~150 ms tasks, PR #2361). Its mount in `app/layout.tsx` is commented out;
`app/_shared/analytics/MetaPixel.tsx` and `utils/metaPixelConfig.ts` are kept, and
`trackMetaPixelEvent` ("Lead" on a vote) no-ops without `fbq`. Re-enable by uncommenting the mount.
Fix if Meta measurement is wanted again without the cost: Meta's **Conversions API** (`Lead`/`Donate`
posted from the code that writes the signature or payment, best-effort, env-gated, email SHA-256 + IP +
UA, an `_fbc` cookie from `fbclid` in `proxy.ts`; needs the dataset's token; ask marketing first, as
server `PageView`s match poorly), or load the pixel on first interaction.

## [S2][bug] Analytics — share events + capture chokepoint (2026-06-21)

Architecture: [`docs/features/analytics/architecture.md`](architecture.md).
Sharing is fully consolidated into ONE module + ONE entry point (`hooks/useShare.ts`): every
`share_v1` surface (guest/podcast/profile/content) goes through `useShare`; `recordShare.ts` and the
standalone `performShare` are gone. The items below are what's still owed.

- [ ] **Migrate ALL event-name literals onto the registry `constants/analyticsEvents.ts`
  (`ANALYTICS_EVENTS`).** Sharing is done (the 4 `share_v1:*` keys + the metrics allow-list reference
  the constant). Move the rest off inline strings — `petition_v1:*`, `campaign_v1:*`, `podcast_v1:*`,
  `auth_v1:*`, `onboarding_v2:*`, `engage_quick_vote:*`, etc. — adding each to `ANALYTICS_EVENTS` and
  replacing the `captureEvent("…")` literal with the key. **Resolve opportunistically:** whenever you
  touch analytics and the event you're firing/changing is NOT yet a key in `ANALYTICS_EVENTS`, add it
  there in the same change (don't leave a new inline literal) — that's the path to full coverage. Then a
  typo can't mint a phantom event and the taxonomy is auditable in one file. Once coverage is complete,
  narrow `captureEvent`'s first param to `AnalyticsEventName` (turns every remaining inline literal into a
  type error).
- [ ] **NO spam guard on `nomination_shares` writes — add one.** `persistGuestShare` (the chokepoint's
  guest-share DB write, `recordShareAction`) writes on every tap; the identity index keeps one row per
  (sharer, nomination, platform) and the action is rate-limited (60/min per IP). *Fix:* add a guard when this
  becomes a problem — ideally a **server-side dedup** in `services/shareLinks` `recordShare`
  (authoritative; survives multiple tabs/devices/scripted clients) collapsing identical
  `(sharer, podcast, nominee, platform)` writes within a short window, and/or a client dedup in
  `persistGuestShare`. Keep it an **event log** (one row per genuine share — drives the share count +
  per-platform breakdown), NOT a boolean.
- [ ] **5 `kind:"guest"` share call sites don't have a nominee slug in scope yet (BLD-2242,
  2026-08-08).** `nominee_slug` is now the primary grouping key for `share_v1:guest_share` (see
  `docs/analytics-events.md`), and 9 of the 14 call sites already had a profile object with `.slug`
  in scope so they were updated directly. These 5 need real plumbing, not a one-liner:
  `components/nomination/HeroShareCarousel.tsx` (only receives a bare `xHandle` prop — needs a new
  `nomineeSlug` prop from its parent), `components/podcast/ShareNomination.tsx` (legacy surface,
  same issue — only `xHandle`/`guestHandle` string props), `legacy/pages-router/components/podcast/v3/V3ShareModal.tsx`
  (the `ShareContext` "nominee" variant has no slug field — same fix shape), and the `delphi-landing`
  prototype's `FeaturedNominations.tsx` (`ShareButton` takes a bare `handle` string). Until fixed,
  shares from these 5 surfaces only carry `nominee_x_handle`, not `nominee_slug`.
- [ ] **Centralize vote → comment → boost/pledge capture (the next chokepoints).** These are still
  captured per-call-site (scattered across `hooks/useQuickVote.ts`, `hooks/usePodcastNominationVotes.ts`,
  components, `lib/nomination/postNominationSignature.ts`), so a new CTA can still miss them — the
  exact problem the share chokepoint fixed. *Fix (priority order):* move capture into the **shared
  mutation hook or the API/RPC** for each, so every entry point inherits it. **vote** first (put it
  where the signature/vote is written so all vote CTAs are covered), then **comment**, then
  **boost/pledge**. Heavy refactor + QA → its own focused PR(s). Everything beyond these four
  (favorite/follow, page views, …) stays per-call-site for now.
- [x] **[DONE] Wired the previously-untracked native-share surfaces through `useShare`** —
  `NominatorCredit`, `HeroShareCarousel`, `DwarkeshPostVoteShareModal`, and the nominate-page rally
  (`RallyStepContent`). All now fire `share_v1:guest_share` (+ DB row) via the chokepoint.
- [ ] **Petition + campaign-funnel share surfaces stay off the share_v1 chokepoint (by design, for now).**
  `petition_v1:petition_share*` (SharePetitionButtons, `legacy/pages-router/pages/petitions/[slug]/share*`, ShareDialog) keep
  their own namespace; `CampaignShareModal`/`CampaignFinalShareModal` fire only `campaign_v1:*` funnel
  events (no canonical `share_v1`). *Optional fix:* give petitions their own chokepoint, and have the
  campaign funnel modals also fire `share_v1` via `useShare`.
- [ ] **Flip the ESLint guard from warn → error once the above are migrated.** Today raw `navigator.share`
  warns (not errors) because petition/V2/the untracked surfaces still use it. Also add a custom rule for
  `window.open(<share intent>)` (`no-restricted-syntax` can't match templated intent URLs).
- [ ] **Thread real `podcastId` into V3 `ShareContext`.** `legacy/pages-router/components/podcast/v3/V3ShareModal.tsx`'s
  `ShareContext` carries only a slug, so its guest/podcast targets use `podcastId:"unknown"` — the
  `share_v1:*` event fires fine but the guest DB write is best-effort. *Fix:* add `podcastId` to the
  relevant `ShareContext` variants and pass it from the V3 sections. (Same for `ShareDialog`/campaign
  podcast targets that pass `podcastId:"unknown"`.)
- [ ] **Legacy share event names retained in the metrics allowlist** (`metricEvents.ts`) for historical
  continuity (`media_v1:media_share`, `podcast_v1:guest_share_*`, `nomination:share_action`). *Fix:* drop
  once dashboards only need post-cutover data.
- [ ] **Prototype + V2 share components** (`prototypes/**`, `legacy/to-port/prototypes/*`, `components/podcast/v2/*`)
  — V2 is slated for removal; prototypes are intentionally untracked.

## [S3][gap] The nomination page's boost card captures no boost event (2026-10-13)

`boosts_v1:checkout_started` / `boosts_v1:paid` are captured only by the nominate flow's boost
actions. The nomination page's hosted-checkout boost card still POSTs `boost-checkout` from the
browser and captures nothing. Fix: give it a Server Action over `startBoostCheckout` wrapped in
`withCapture` (the flow's `startBoostCheckoutAction`, with `embedded: false`), and capture `paid`
where its `?boost=success` return is read.

## [S3][gap] Rally share sheet: four platforms fire no share event (2026-09-29)

`StepRally` (Pages) and its App Router copy `app/_shared/share/RallyStep.tsx` open Text, Instagram,
WhatsApp and Facebook directly (`sms:`, clipboard, `wa.me`, `facebook.com/sharer`) instead of
through `useShare`, so those shares fire no `share_v1:*` event (X, Copy and the native sheet do).
The App copy keeps this for parity. Fix both at once: route them through `share("text" |
"instagram" | "whatsapp" | "facebook")` (note `runShare`'s Instagram also opens instagram.com and
its Facebook also copies the message).

## [S3][gap] Voting hooks — two parallel write paths; `useQuickVote`/`useEngageQuickVote` naming doesn't say so (2026-08-09)

`postNominationSignature()` (`lib/nomination/postNominationSignature.ts`) is the real,
documented vote chokepoint — analytics (`ANALYTICS_EVENTS.engage.quickVoteCreated`), Meta
Pixel `Lead` tracking, the favorites-list-stale broadcast, and share-image regeneration all
live there. `hooks/useQuickVote.ts`'s `createVote`/`toggleVote`/`removeVote` is a **second,
parallel implementation** — its own raw `fetch` to the same signatures endpoint, skipping all
four of those side effects, and firing its own inline (non-registry) analytics event name
(`"quick_vote:created"` literal, not the `ANALYTICS_EVENTS` constant).

Fixed in the explore grid card (2026-08-09; the card is now the one `NominationCard`): it now uses
`useQuickVote` **read-only** (`hasVoted`/`isLoading`/`mutate`) and casts the vote via
`useEngageQuickVote().trigger()`, same as `FeaturedNominations.tsx`. This also fixed the
original bug report (grid's Vote button didn't show the thank-you/comment/rally modal at all
— it had no `useEngageQuickVote` wiring whatsoever).

Fixed the same way in the two nomination *boards* (2026-08-10): the podcast page's Guest
Leaderboard (`legacy/pages-router/components/podcast/v3/V3NominationLeaderboard.tsx`) had no vote affordance at
all, and the speaker page's board (`legacy/pages-router/components/profile/KOLProfileView.tsx`) cast through
`hooks/usePodcastNominationVotes.ts`'s `toggleVote` — a *third* parallel write path with the
same missing side effects. Both now render the shared
`components/nomination/NominationRowVoteButton.tsx`, which reads with `useQuickVote` and casts
with `useEngageQuickVote`. `usePodcastNominationVotes`'s write path survives only in
`KOLProfileView`'s two dead components (`NominationVoteButton`, `NominationTableRow` — defined,
never rendered); deleting those retires the hook's `toggleVote` for good.

**Not done — still bypass the chokepoint via `useQuickVote`'s write path**, same class of
gap as NominationGridCard had (missing modal, missing analytics/Meta-Pixel/favorites/
share-image side effects):
- `legacy/pages-router/components/podcast/v2/PodcastHeroV2.tsx` (`toggleVote`)
- `legacy/pages-router/components/podcast/v2/FieldLeaderboardsV2.tsx` (3 call sites, `toggleVote`)
- `legacy/pages-router/components/dwarkesh/DwarkeshFieldLeaderboards.tsx` (3 call sites, `toggleVote`)
- `legacy/pages-router/components/dwarkesh/DwarkeshHero.tsx` (`toggleVote`)

**Owner's direction (Arnob, 2026-08-09) on the broader fix:** separate the concerns properly —
`useEngageQuickVote` owns **writing** a vote (no unvote support for now); `useQuickVote` owns
**reading** the user's vote state from the DB, nothing else. Both hook names should be revised
to say this (current names don't distinguish "reads state" from "writes + shows the flow"), and
the voting system more broadly warrants a revisit — this note is a placeholder for that,
not the redesign itself. Do NOT migrate the 5 remaining files opportunistically one-off; do the
rename + the remaining migrations together once that revisit happens, so the hooks don't sit
half-renamed.

---

## [S3][gap] Share tracking — `nomination_shares` is deduped, not an event log (undated)

We deliberately **keep** `nomination_shares` as a separate table rather than collapsing it
into a `has_shared` boolean on `nomination_signatures`: shares are dimensional events
(platform × page × count × template) and a boolean is a one-way collapse that throws every
dimension away. But the table as built (`20260107180000_create_nomination_shares.sql`) does
**not** deliver the agreed product intent (multi-platform ✓, but multi-page / repeat-count /
"what was shared" ✗):

- [ ] **`UNIQUE(podcast_id, x_handle, sharer_id, platform)` forbids counting repeat shares.**
  At most one row per (user, nomination, platform), so "shared 5× on Facebook" records as 1.
  This directly contradicts Ankit's "show the total highest number" + per-user repeat counts.
  *Fix:* treat the table as an **append-only event log** — drop the UNIQUE constraint (headline
  number = `COUNT(*)`; recent-activity = most-recent row). The insert path must stop upserting
  on that key when the constraint goes. — `services/shareLinks/shares.ts` (`onConflictDoNothing`), `…/count.ts`,
  `get_nomination_shares_count`.
- [ ] **No `surface` / `page` column — can't do multi-page shares.** Ankit wants share capture
  across nom / speaker / podcast pages; the table only carries `podcast_id` + `x_handle`.
  *Fix:* add a `surface` column. **Blocked-by:** if `surface` is keyed off our page-section
  identifiers, do the **page-section key consolidation first** (see the `section_id` /
  `prompt_key` consolidation entries above, lines ~61 and ~145) so there is ONE canonical
  section/page key driving page config, seeding, display *and* this share surface — otherwise
  we mint yet another parallel key space. Until consolidation lands, prefer a small dedicated
  `share_surface` enum over reusing a section key, and note the eventual unification here.
- [ ] **No `template` / `shared_content` column.** "What did they share" (template/copy) is
  expected next (Ankit flagged Brian will ask). *Fix:* add a nullable `template` column when the
  share UI starts varying copy.
- [ ] **Logged-out shares cannot be captured.** `sharer_id UUID NOT NULL` + an INSERT policy
  requiring `auth.uid()` means anonymous shares are dropped entirely. Accepted for now (fans
  vote → then share), but a real limitation: logged-out capture needs `sharer_id` nullable + an
  anon/session id + a relaxed insert policy.

---
