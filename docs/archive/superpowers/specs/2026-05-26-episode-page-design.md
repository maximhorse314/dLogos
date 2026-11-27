# Episode Page Prototype — Design Spec

**Route:** `/prototypes/episode` (preview-only, `.preview.tsx`)
**Date:** 2026-05-26
**Status:** Approved for build

---

## v2 REDESIGN (2026-06-04) — match the real dLogos design system

The v1 build used ad-hoc amber/orange gradients and a narrow single column.
This is wrong on two axes; v2 rebuilds the *presentation* (data layer unchanged)
to match the guest/podcast pages exactly.

### Token corrections (the visual fix)
- **Brand accent is `dld-violet` (#826BFF)** — not amber. Gold
  (`from-dld-gold1 via-dld-gold2 to-dld-gold3`) is reserved for **speaker rings
  + premium/"presented"/"your card" accents only**.
- **Card surface = the GlassCard recipe** everywhere:
  `rounded-xl bg-white shadow-sm dark:shadow-none dark:backdrop-blur-sm
  dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10`
  (+ hover `hover:border-dld-violet/20`). Use `GlassCard` from `@/components/v3`.
- Page root `min-h-screen bg-white dark:bg-[#090909] text-gray-900 dark:text-white`.
- Section titles via `V3SectionHeader` (`@/components/v3`): `font-author ... font-bold
  text-2xl sm:text-4xl`, subtitle `text-sm text-gray-500`.
- CTAs use the design-system `Button` atom (`@/components/ui/atoms/button/Button`,
  variant `primary` = violet + `gradient-btn` gold shimmer).
- Violet chips `bg-dld-violet/10 text-dld-violet border border-dld-violet/20`.
  Semantic state colors (emerald/amber/rose for verified/partial/disputed,
  addressed/partial/not-yet) stay — they're semantic, not brand.
- Player scrubber/heatmap → **violet** fill on a neutral track.

### Primitives to reuse (no hand-rolled copies)
- `GoldRingAvatar`, `TealRingAvatar`, `PodcastGradientBorder`, `GlassCard`,
  `V3SectionHeader` from `@/components/v3`.
- `HexagonVoterAvatar` from `@/components/ui/atoms/avatars/HexagonVoterAvatar`.
- **Shared `BlinkerArrow`** from `@/components/ui/atoms/blinker-arrow/BlinkerArrow`
  (gold swoosh chevrons) — NOT the prototype's local copy. Canonical pairing:
  `GoldRingAvatar` → `<BlinkerArrow size="md" duration={4000} />` → `PodcastGradientBorder`.

### Layout — adopt the guest-page split-panel
- Full-width sticky **`EpisodeSectionNav`** mirroring `V3SectionNav`
  (sticky top desktop / fixed bottom mobile, violet active pills, scroll-progress bar).
- **Hero** (two-column, `flex flex-col lg:flex-row`, like `V3Hero`): big 16:9 player
  left; right = "fan-funded" eyebrow, `font-author` title, meta, the canonical
  pairing (gold-ring Dario → BlinkerArrow → purple-border Lex Pod), native stat row,
  violet primary CTA + "see campaign" link.
- **Split panel below** — `max-w-[1440px] mx-auto px-6 md:px-10` →
  `grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_356px] gap-6 md:gap-10 lg:gap-20`:
  - **LEFT** (`space-y-14`, each section `first:border-t-0 border-t pt-12`):
    Summary+insights · Ask-the-episode · Key moments · **Your asks, answered** ·
    Transcript · Fact-checks · Across the network · Discussion · Fan wall · Share card.
  - **RIGHT** `<aside className="hidden lg:block">` sticky rail
    (`sticky top:calc(47px+4rem)`, `space-y-8`): "Your question made it in" card →
    asks-delivered meter (→ scrolls to scorecard) → Made-possible-by sponsors →
    Share-this-episode → Fund-the-follow-up. Mobile mirror renders inline `lg:hidden`.

### Components
- New: `EpisodeSectionNav`, `EpisodeRightRail` (+ rail cards: `PersonalQuestionCard`,
  `AsksMeterCard`, `SponsorsCard`, `ShareRailCard`, `FollowUpCtaCard`).
- Rewrite (re-skin to tokens above): hero, summary, ask-the-episode, moments+clip,
  asks scorecard, transcript+entity hover, fact-checks, cross-network, discussion,
  fan wall, share-card. Drop `EpisodeProvenanceRibbon` (folds into hero + rail).
- Unchanged: `data.ts`, `types.ts`, `playerContext.tsx`.

---

## (v1 spec below — superseded by v2 layout/tokens; concept + data still apply)

## Concept

The canonical, **fan-funded episode page** for **Lex Fridman × Dario Amodei (Anthropic)**.
The campaign succeeded; the episode dropped. The page does three jobs at once:

1. **Canonical episode page** — video hero, AI summary, key moments, transcript, the whole show.
2. **Campaign payoff** — proves fans got what they paid for: the questions/topics they funded
   were actually addressed, tied to transcript timestamps, with fan attribution.
3. **Growth loop** — entity detection, cross-network links, and follow-up suggestions feed
   discovery and the next campaign.

It is the post-release bookend to the `saylor-on-rogan` sponsored-nomination prototype:
pre-campaign (nominate + sponsors + pot) → **this page** (released + answered + discussion).

## Design language

Reuses the established dLogos prototype system:
- Gold gradient ring (speakers), purple gradient border (podcast art), teal hexagons (fans).
- `font-author` display headings, `Counter` for animated stats, sticky sub-nav pattern.
- Sponsor logo chips + share-card "etch" from `sponsored-nomination`.
- `BlinkerArrow` for the speaker × podcast pairing.
- Discussion reuses the **topics comment component**.

## Page structure — sticky scroll-spy sub-nav

A sticky sub-nav scroll-spies these sections (jump links):
**Overview · Moments · Asks · Transcript · Fact-checks · Discussion · Follow-ups**

1. **Provenance ribbon** — slim top bar: "Fan-funded · pitched by 4,312 backers", links back
   to the originating campaign, Dario (speaker, gold ring) × Lex Fridman Podcast (pod, purple
   border) chips, `BlinkerArrow` between them.
2. **Video hero** — 16:9 player mock (Lex + Dario real photos), play button, scrubber with
   chapter ticks **and an engagement heatmap** overlay, duration `2h 41m`. Title, date, tags.
   dLogos-native reaction stats (plays, fan reactions, "would recommend" — quiet, not a critic
   score). Clicking a moment/timestamp "seeks" the player (mock state).
3. **Your question made it in** (personalized payoff) — simulates a logged-in backer
   (`you` = @brian). Banner: "Dario answered your question at 1:24:30" + a personal share card
   etched with their name + question. The emotional + viral hook.
4. **TL;DR + key insights** — AI episode summary + 4–5 pulled insight cards.
5. **Ask the episode** — AI semantic-search box: question → exact transcript passage + timestamp
   + jump-to-player. (Mock: a few canned Q→A pairs + free-text returns nearest canned answer.)
6. **Key moments / chapters** — timestamped cards with thumbnails; click seeks the hero player.
   Each moment has a **"Cut a clip"** affordance → **Clip studio**.
7. **Clip studio** — selected moment renders as a vertical (9:16) captioned clip card with
   dLogos + sponsor etch; "download / post" actions (mock). Episode → distributable atoms.
8. **Your asks, answered** (centerpiece scorecard) — each pre-campaign question/topic →
   `Addressed ✓ / Partially / Not yet`, fan attribution, jump-to-timestamp. Includes the
   `@brian` AI-security ask (Addressed), `@maya` interpretability (Addressed), `@theo`
   China/compute (Partially). Modest "N of M asks addressed" header (not a giant hero stat).
9. **Transcript** — collapsible (key + fan-attributed exchanges shown; "Expand full transcript"
   reveals the long faked transcript). Speaker labels + timestamps. Contains the literal line
   *"Shout out to dLogos user @brian for his question on AI security…"* and the other shout-outs.
   **Entity detection**: speaker/podcast names are underlined; hover → `EntityHoverCard` with
   dLogos details + a nominate/campaign/follow CTA.
10. **Fact-checks** — claim cards with verdict (verified / needs context / disputed) + source.
11. **Cross-network graph** — "This conversation across dLogos": links entities/topics to other
    episodes, the Saylor×Schiff debate, open campaigns. dLogos as one connected corpus.
12. **Discussion** — fan chat, reusing the topics comment component (`prototypes/zeitgeist`'s
    comment UI or the shared comment molecule).
13. **Follow-up conversations** — AI-suggested next guests/episodes, each links into a *new*
    campaign (nominate flow).
14. **Made possible by** — slim sponsor logo row (reuse `SponsorWordmark`).
15. **Fan / backer wall** — teal-hex fan avatars of who funded it.
16. **Episode share card preview** — 1200×630 mock, Dario × Lex (BlinkerArrow), sponsor etch —
    mirrors the `saylor-on-rogan` SharePreview pattern.

## Feature set (locked)

**From structure rounds:** sticky-tab scroll, asks scorecard + transcript callouts, collapsible
transcript, video player hero, dLogos-native reactions, slim sponsor presence + share-card etch.

**AI (round 1):** entity detection w/ hover cards, key moments + chapters, TL;DR + insights,
fact-checks, follow-up suggestions.

**Profound (round 2):** "Your question made it in" personalized payoff, Ask-the-episode search,
Clip studio, Cross-network graph, Engagement heatmap.

**Explicitly out:** separate Promise-Kept hero stat, Unanswered→follow-up mechanic as its own
section (follow-ups stay generic), payout-transparency section.

## Data model (`prototypes/episode/components/types.ts`)

- `EpisodeSpeaker` (name, handle, image, role) — Lex (host) + Dario (guest).
- `EpisodePodcast` (id, slug, name, host, image) — real Lex Fridman Podcast DB row.
- `TranscriptSegment` (id, speakerId, timestamp, text, `entities?`, `fanAttribution?`,
  `isMomentAnchor?`).
- `EntityMention` (id, label, type: speaker|podcast|org|paper, dlogos: { href, blurb,
  followers?, cta }).
- `FanAsk` (id, fanHandle, fanAvatar, question, topicLabel, status: addressed|partial|none,
  timestamp, segmentId).
- `KeyMoment` (id, title, timestamp, thumb, blurb).
- `Insight` (id, text).
- `FactCheck` (id, claim, verdict, explanation, source).
- `FollowUp` (id, guest, handle, image, pitch, askCount).
- `CrossLink` (id, kind: episode|debate|campaign, title, href, thumb, note).
- `EpisodeReaction` stats, `recentFans`, `sponsors` (reuse SponsorBrand), `discussionSeed`.
- `personalAsk` — the simulated "you" backer payoff (defaults to @brian).

Single exported `episodeData: EpisodeData`.

## Components (`prototypes/episode/components/`)

`types.ts`, `data.ts`, `index.ts`, plus:
`EpisodeProvenanceRibbon`, `EpisodeStickyNav`, `EpisodeVideoHero` (+ heatmap scrubber),
`PersonalAskPayoff`, `EpisodeSummarySection`, `AskTheEpisode`, `KeyMomentsSection`,
`ClipStudioSection`, `AsksAnsweredSection`, `TranscriptSection` + `EntityHoverCard`,
`FactChecksSection`, `CrossNetworkSection`, `EpisodeDiscussionSection`, `FollowUpsSection`,
`MadePossibleBySection`, `EpisodeShareCard`.

Shared player state (current timestamp + "seek") via a small context or lifted `useState` in
the page so moments/asks/transcript can drive the hero scrubber.

## Reuse

- `SponsorWordmark` + sponsor logos from `sponsored-nomination`.
- `BlinkerArrow` from `sponsored-nomination`.
- Topics comment component for Discussion.
- `Counter`, `GoldRingAvatar` / gradient primitives, `HexagonVoterAvatar`.

## Assets

- `/public/faces/lex_fridman.png` (downloaded), `/public/faces/dario_amodei.jpg` (exists).
- Lex Fridman Podcast cover: `https://lexfridman.com/.../artwork_3000-230.png`
  (slug `lex-fridman-podcast-59df6319`, trusted CDN — no proxy needed).

## Out of scope

Real video playback, real RAG, real clip rendering, auth — all mocked. No backend; single
static `episodeData`. Preview-only (excluded from prod build via `.preview.tsx`).
