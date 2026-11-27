# Host Studio v2 — Implementation Plan

**Goal:** `/prototypes/host-studio-2` — the full v2 studio per
`docs/superpowers/specs/2026-08-02-host-studio-v2-notes-digest.md` (the WHAT,
per tab, including Ankit's resolved answers). This plan adds the HOW: fork
mechanics, phasing, and the per-phase bar. v1 (`/prototypes/host-studio`)
ships untouched for side-by-side comparison.

## Ground rules (all inherited from the v1 plan, still binding)

- Frontend only; all data baked; AI features SIMULATED with canned plausible
  outputs, visibly labeled (the demo-chip convention). Copy obeys
  `docs/german-copy.md` — including the em-dash ban.
- Additive only. Do not touch `prototypes/host-studio/` (v1), shared files, or
  other sessions' work. No commits by the builder; orchestrator ships.
- `.preview.tsx` guard mandatory. Both themes. Sticky = `top-0`. Raw URLs into
  HexagonVoterAvatar; proxy elsewhere. jest anchored to the absolute path.
- Reuse v1's verified data (Rich Roll identity, guests, fans, episodes,
  causes, sponsors) — extend, don't refetch, except where v2 needs new shapes.

## Fork

`cp -R prototypes/host-studio prototypes/host-studio-2` +
`pages/prototypes/host-studio-2.preview.tsx` (guard copied; title
"Host Studio v2 — prototype | dLogos"; kicker "Host Studio v2 · prototype ·
mock data"). All internal `./` imports survive the copy; the page imports from
`@/prototypes/host-studio-2/components`. v2 evolves freely; duplication with
v1 is deliberate (prototype isolation beats DRY here — debate-2 precedent).

## Tab structure v2 (11 tabs; bar already scrolls)

overview · guests · fans · pledges · **topics ("Topics & Questions")** ·
episodes · page · **amplify (NEW)** · **network (NEW)** ·
**notifications (NEW)** · sponsors — **grow tab REMOVED** (its content becomes
an Overview widget, moved as is).

## Phases (each ends: tsc 0, eslint 0 errors, jest green, Playwright pass on
the phase's surfaces + spot-regression on earlier ones, both themes, 390px,
screenshots; orchestrator verifies, commits, pushes to the Vercel preview)

### Phase A — shell + Overview v2
1. Fork + page + tab restructure (stubs for amplify/network/notifications).
2. Overview: swipeable stat row (8 stats: the 4 + shares, topics filed,
   transcripts done, sponsor intros; horizontal scroll-snap, period-aware,
   arithmetic-consistent).
3. Engagement tier widget (per answer #4): a named tier + meter summarizing
   audience-shaping engagement (composite of votes/topics/pledges/shares),
   German copy, "what moves this" rows. Illustrative, labeled.
4. Needs-attention → REVIEW MODALS (V3ResponsiveModal): new-guest-requests
   modal (rows + inline status actions), hot-questions modal (rows + feature/
   answer actions), setup modal (remaining checklist items). No bare tab
   jumps.
5. Activity v2: filter pills (All/Votes/Questions/Pledges/Shares/Follows),
   per-row caret expansion (when, who, context line, contextual CTA e.g.
   "Thank her" → prefilled message toast/modal), "View all" modal.
6. Grow widget: v1's Grow tab content AS IS (journey band, checklist, team
   card, share kit, widget snippet, booking) mounted as a collapsible
   Overview section titled "Get set up".

### Phase B — Guests v2 + Fans v2
- Guests: card↔table (database) view toggle; search bar + simulated
  natural-language search (canned query→filter mappings, labeled); channel
  select (Email/X DM/Text) shaping templates; 5+ templates; free-input +
  "AI regenerate" (simulated variants); suggested-guests band w/ zeitgeist
  heat score + click-in breakdown (overview/why now/angles) with per-line
  source footnote tooltips; recent-appearances rows in the drawer.
- Fans: suggested-messages deck (swipe/click through, schedule action);
  fan-modal activity rows gain next-step CTA buttons with expandable
  previews; pledged/boosted boxes gain carets w/ detail rows (when, whom,
  nomination); wall of love band (social posts, share + respond); video-ask
  nudge card ("first 5 get a perk" example).

### Phase C — Pledges v2 + Topics & Questions v2
- Pledges: money-flow strip (visual: fan → pledge/boost → show/causes) +
  "How the money moves" FAQ view + info tooltips; impressions widget/modal
  (boost + social own/tagged + page impressions); impact report block:
  case-study styling, year moments, shareable cards, "Send to your fans",
  "Seek a sponsor for this report"; beneficiary cards: verified check, click
  → relationship modal (their support of the org, org's support of them:
  posts + driven stats, filter by campaign) + "why I support this" section w/
  record-a-video option; AI-suggested beneficiaries row; milestones:
  per-nomination filter pills + live-nominations view, AI-suggested rungs,
  post-edit tweet template.
- Topics & Questions: target restructure (sub-pills: For you to answer / For
  a guest / For a nomination) — every row shows its target; AI Summary button
  (canned zeitgeist summary); card click-in: who's talking + recommended
  actions; search bar; "Feature on page" action (podcast page / nomination
  picker); micro-campaign CTAs (one-click templates, caret detail, mini
  "top-3 questions" campaign composer w/ time window + optional amount).

### Phase D — Amplify + Episodes v2 + Network + Notifications + Sponsors v2
- Amplify: promote-on-dLogos placements (platform spots + newsletter, demo
  pricing), "Call for dialogue" (start a nomination from the dashboard),
  cross-pod analytics band (similar pods' moves, hot campaigns, hot guests,
  clip-to-hot-topic suggestions w/ CTA caption templates).
- Episodes: Clips & segments (1 real-feeling sample + 3-4 blurred behind
  "Premium" unlock); Channel host-side preview (fan-facing official-clips
  feed); guest names link toward speaker pages; incentive note placed here
  (transcription costs scale with runtime; audience-shaping earns discounts)
  consistent with the Overview tier widget.
- Network: podcaster cards to connect/collaborate with, small-group idea
  (demo-chipped), invite action.
- Notifications tab: "For you" (inbound items) + "Push to fans" (outbound
  composer w/ templates + audience selector), all simulated.
- Sponsors v2: "Add sponsor" flow (existing vs desired label, surface
  selector: nomination(s)/podcast page, context notes); sponsor card click →
  relationship modal (supported / considering / invited nominations, assets
  block to share the campaign shape) — SAME component pattern as the
  beneficiary relationship modal, different context (mirrors the intended
  shared data model, separate objects).

## Builder notes
- One Opus agent (the v1 builder, resumed) per phase; it holds all v1 context.
- Extend `types.ts`/`data.ts`/`useStudio.ts` in v2 freely; keep provenance
  labeling discipline; every new figure arithmetic-consistent with v1's
  machine-checked base.
- Anything transcript-marked future (V10 auto-answered, capital utilization,
  private chat) appears at most as a labeled teaser, or not at all.
