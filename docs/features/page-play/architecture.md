# Page play: the live band, a page's Spin, a page's Swipe, the podium

Status: live on develop. The podcast and speaker pages open with something to do, not numbers to read: the page's
own activity on one lit band (Kairon), the page's own Spin with the page's side held, the page's own Swipe, and a
1st/2nd/3rd podium of who leads. The nomination page carries the band.

## Design pillars

- **Layout sections like any other.** Kairon (`activity_chiron`), `spin` and `swipe` are page sections on the podcast
  and speaker pages: admins show, hide and drag them in the page's layout card (hub Manage page, or the podcast's
  layout modal), and Kairon is independent of Spin. By default Kairon and Spin open the page (default orders -2 and
  -1, so they also lead layouts saved before they existed) and Swipe follows the board (order 2). Kairon has no
  heading, so the layout editor offers no title for it. The podcast page and the admin card read one merge
  (`buildPodcastLayoutRows`), so the page renders what the card shows. A podcast layout saved before Kairon was a
  section still takes Kairon's visibility from the old hero flag (`show_activity_feed`) until the section is saved.
- **One component per idea, every page.** One band (`V3LiveActivityBand`), one machine (`SpinMini`), one deck
  (`SwipeMini` in `PageSwipe`), one podium (`TopThreePodium`). The pages only choose scope and copy.
- **The page's side is held, silently.** A podcast page holds its show and spins guests; a speaker page holds its
  person and spins shows. The page already says which, so no Lock control shows (`lockDisplay="none"`): VOTE NOW takes
  that row under the windows, and at rest the pair's vote count sits between them, under the arrow, as a number only
  (Ankit, 2026-09-28). The nomination page has no Spin and no Swipe (Ankit, 2026-09-28), only the band.
- **Real first, then new.** Spin lands on the page's own nominations first (real counts), then Spin's researched
  pairings, then the pool's nearest people or shows, which it calls Uncharted. A first vote on a new pairing
  creates the nomination, as on /spin.
- **Only this page's rows, and the energy is honest.** The band never borrows site-wide activity and carries no
  dot or status label (Ankit, 2026-09-28): its hairline sweep runs only while the newest row is under 48 hours old;
  otherwise it sits still.
- **A page's Swipe turns on its own.** Until the fan touches it, the top card steps to the back every 3 s
  (`useIdleRotation`), as the Spin cycles its rest pairs. The turn is a 0.6 s cross-fade in place: the next card is
  already in position under the one fading out, so no half-transparent card sits over the card behind (g51). A turn
  records nothing: no skip event, no undo step. Hover, focus, a finger down, off screen, an open sheet, a shuffle and
  reduced motion hold it; the first tap, click or key stops it for good. A press on the controls within 700 ms of a
  turn takes the turn back first, so a vote never lands on a card that came up under the finger. A press on the card
  itself in that window only brings the card back: it neither drags nor opens until the next press.
- **A vote shows on the page's board at once.** The play vote (`app/_shared/sections/play/spin/playVote.ts`) announces every new vote
  (`lib/nomination/voteCastEvent.ts`), and the podcast and speaker boards (`hooks/useJustVoted.ts`) step the row's
  count up, or add the row for a new nomination, and glow it for 2.8 s, then refetch. Spin and Swipe show a vote before
  they write it (say-why, the 5 s undo), so they announce it `pending` at the yes or the swipe and retract it on undo,
  on a failed write or an already-cast reply. The count shown is never below the count when the vote went in plus one,
  so a refetch that lands before the write cannot take it back.
- **One next goal everywhere.** The Swipe card's bar, its room sheet and the full card all aim at
  `getFOMOMilestone(count)`, the nomination page's goal, so a nomination never shows two different next goals. The
  compact card puts the show's artwork as a large plate in the portrait's bottom-right corner.
- **Every vote through the one vote path.** Spin and Swipe both vote through `castPlayVote` ->
  `castVoteAction` (`services/votes`), staged: counted on screen at once, sent about five seconds later (or on Share, the next
  spin, or the tab hiding), so a why rides in the same request (g99) and a fan who votes and scrolls on still counts.
- **Comparable.** Both modules stand in one frame and report the same events with a `surface`, so PostHog can
  compare votes per seen module (docs/analytics-events.md, "Spin against Swipe on a page").

## Core components

| Piece | Files |
|-------|-------|
| Live band | `legacy/pages-router/components/podcast/v3/V3LiveActivityBand.tsx` + `liveBand.module.css`; `V3ActivityFeed` `tone="live"` chips |
| Page Spin | `prototypes/spin/components/SpinMini.tsx`; `scopeLogic.ts` (tiers, picker, real-nomination copy); `useSpinScope.ts`; `prototypes/spin/server/loadSpinScope.ts`; `GET /api/v2/spin/scope` (retired) |
| Shared Spin parts | `SpinParts.tsx` (reveal, cheer, stamp, confetti), `usePreload.ts`, `useBeatFeedback.ts`; the machine takes `held` / `pick` / `reelKeys`; `Reels` take `compact` / `lockDisplay` |
| Picture warming | `app/_shared/islands/warmImages.ts`: one queue per page (`warmImage`, at most 4 in flight, each picture once, no retry) and the gate (`useSettledAndIdle`: the section has held the screen for a second, half of it or half the viewport, then an idle moment; a visitor scrolling past warms nothing). The page's Spin warms only the 10 faces that gate its first spin; the page's Swipe 4 faces per shuffle round and the two cards ahead. Why: `/_next/image` is limited per visitor by a firewall rule (50 requests per 10 s then, 200 since 2026-11-05), and the JRE page fired about 105 in 10 s, 70% of them these warm-ups (measured 2026-10-15, `docs/routes/podcast.md`) |
| Page Swipe | `components/play/PageSwipe.tsx` over `SwipeMini` (`scope`, `surface`, `tone="page"`); `useIdleRotation.ts` (the 3 s turn, over the deck's `rotate` / `unrotate`); `swipeLogic.goalStep`; `services/spin` `loadSwipeDeck(db, scope)`; `GET /api/v2/swipe/deck?podcast=&nominee=`. A deck with under 12 of the page's own nominations is topped up to 30 with new pairings for this page (`prototypes/swipe/server/newPairings.ts`: Spin's researched pairings, then its nearest candidates), marked `fill`, shown last with a "Be the first" chip; a right swipe creates the nomination |
| Frame | `components/play/PageSpin.tsx` (the page's Spin in its slab), `play.module.css`, `playCopy.ts` (every line, tested) |
| Layout | `lib/podcast/defaults.ts` (`DEFAULT_V3_SECTIONS`, `defaultV3SectionsForWrite`), `lib/podcast/sections.ts`, `lib/profile/sections.ts` (manifests, `hasHeading`), `lib/pageLayout/sectionManifest.ts` (`noHeading`, `subtitleOr`) |
| Vote on the board | `lib/nomination/voteCastEvent.ts` (announce, `pending`, retract), `hooks/useJustVoted.ts` (`countWithVote`), `animate-vote-glow` / `animate-vote-pop` in `tailwind.config.js`; wired in `V3PodcastPage` + `V3NominationLeaderboard` (`glowKey`) and `KOLProfileView` (`glowPodcastId`) |
| Podium | `components/nomination/TopThreePodium.tsx` (`kind` person or show; marks and one count each, no caption or steps, the leader larger in the middle; each mark wears the leaderboard's rank medal at its top-left corner, `RankBadge` from `components/v3`; names only in the tooltip and label; `pickTopThree`) |
| Pages | `V3PodcastPage.tsx` + `V3Hero.tsx`; `KOLProfileView.tsx` (`SpeakerHeroV3`); the nomination page (band only) |
| **App Router** (the live site) | Pure rules in `lib/play/` (`playCopy`, `liveBand`, `podium`), `lib/spin/`, `lib/swipe/` (the `prototypes/` paths re-export them). One section, `app/_shared/sections/play/`: `LiveBand` (server; `islands/LiveSweep` decides live after mount; chips are the shared `ActivityFeed` `tone="live"`), `PageSpin` (the page's Spin in its slab), `TopThreePodium` (server, a link to `#nominations`), `PageSwipe`, `spin/` and `swipe/` (client copies of the machine and the deck; no client data library: `PageSpin` and `PageSwipe` are server components that read the page's pool and deck in `load.ts`, content tier, keyed by the page's subject; the room, earlier votes, a link's slugs and a pair's catalysts are Server Actions in `actions.ts`; a vote is the shared `castVoteAction`; `islands/RecordScreen` records the page for /spin's and /swipe's close), `islands/BoardVoteGlow` (the vote-on-the-board glow on server-rendered rows, by `data-board-key` / `data-board-votes`). Mounted by the podcast page and the profile page's speaker view as registry sections (`_components/sections/PlaySections.tsx` on each: Kairon, Spin, Swipe, in `page_config` order), their heroes (podium) and boards (`BoardVoteGlow`), and the nomination page (`PulseSection`, band only). `/spin` and `/swipe` are `app/(standalone)/spin` and `app/(standalone)/swipe` (the Spin's "Full Spin" link needs `/spin`). |

```mermaid
flowchart TD
  Pod[Podcast page] --> Podium1[TopThreePodium: guests]
  Pod --> Layout1[page_config sections]
  Spk[Speaker page] --> Podium2[TopThreePodium: shows]
  Spk --> Layout2[page_config sections]
  Layout1 --> Band[Kairon: V3LiveActivityBand]
  Layout2 --> Band
  Layout1 --> Mini[PageSpin: show locked]
  Layout2 --> Mini2[PageSpin: person locked]
  Layout1 --> Swipe1
  Layout2 --> Swipe2
  Mini --> Scope[the page's play read: playColumns, one statement]
  Mini2 --> Scope
  Scope --> Tiers[real, researched, uncharted]
  Swipe1[PageSwipe] --> Fill[thin deck: new pairings from the Spin pool]
  Swipe2[PageSwipe] --> Fill
  Nom[Nomination page] --> Band
  Swipe1 --> Deck[the same statement: the deck]
  Swipe2 --> Deck
  Mini --> Vote[castPlayVote -> castVoteAction]
  Swipe1 --> Vote
```

## Trade-offs, strengths, weaknesses

- **One statement (2026-10-21).** A page's Spin scope and Swipe deck are one statement
  (`services/spin/play.ts` `playColumns` / `toPlay` / `readPlay`, for a show or a person by an `IdRef`):
  the subject's row, its rankings by votes (150) and over the week (80, the deck's 90 / 60 are cuts of
  them), the deck's newest 40, the pool lookup only while the instance's ten-minute copy is stale (it
  carries the profile ids a thin deck's top-up needs), and the hidden pairs on request (a page's deck only: the
  site's deck, rankings alone, leaves them out in SQL and reads none, 2026-10-22); the podcast page
  reads them in its sections statement and hands them to `PageSpin` / `PageSwipe` (`pool`, `data`,
  filtered by `pagePlayOf`). `loadSpinScope` / `loadSwipeDeck` are its runners (one statement each).
- **Server reads, cached (App Router, PR 16).** A page's Spin pool and Swipe deck are read on the server in the
  content tier (5 min) and arrive with the section, so the machine paints with them; a failed read is held seconds and
  the section says so. The Pages routes still read them after mount from the edge-cached routes.
- **Follows the app theme.** The band, Spin and Swipe sit on the page's own card surface (`bg-white` /
  `dark:bg-gray-900` with the gray-200 hairline), so they read as part of the page in both themes. /spin's arena stays
  dark because it sets `dark` itself; the parts it shares with the pages are written as `light dark:` pairs, so one set
  serves both. Neon that was picked for a dark room gets an ink edge on paper (the stamp's text stroke).
- **Spin's share sheet renders on `<body>`.** The page's Spin isolates its own stacking (reels, stamp, toast), so a
  fixed sheet left inside it would sit under the navbar whatever its z-index. It carries the machine's tokens itself
  (`.revealSheet`). Swipe's sheets already open in a body layer.
- **Real nominations copy is numbers only.** A real nomination without a researched card says its rank, its week
  and the vote the fan would cast; `wanted` is the verdict under 50 votes, `jackpot` from 50.
- **Negative default orders.** They let the play sections lead every saved layout without a data migration, but the
  podcast PATCH schema still requires `order >= 1` (the open #2188 fix), so every write numbers from 1
  (`defaultV3SectionsForWrite`, the layout modal's save). The hub card writes through ops-runner and re-packs 0..n.
- **Weakness: two pools.** Spin's researched pool is committed JSON (`spinData.json`), re-pointed per database
  (`repointSides`). New people and shows reach a page's Spin only as the pool grows.
- **Weakness: prototypes in production pages.** The Pages routes import from `prototypes/spin` and `prototypes/swipe`, as
  the nominate flow did before it graduated (tech debt). The App Router pages do not: their copies live in
  `app/_shared/sections/play/`, the pure rules in `lib/`; the two trees hold two copies of the React parts until the
  parked Pages routes retire. The pool JSON (`spinData.json`, `research/shows.json`, `spinHandles.json`,
  `spinCauses.json`) stays under `prototypes/spin/`, where the research scripts write it; `lib/spin/` imports it.
- **Server markup, client glow (App Router).** The boards are server-rendered, so a vote's glow and count step are
  applied to the rows by attribute (`BoardVoteGlow`), and a vote that starts a new nomination gets its row with the
  `router.refresh()` that follows, not the Pages route's optimistic "New" row.

## Feedback & improvements

- Found and fixed on the way: the speaker routes read a person's signatures in one unbounded request, so anyone past
  1,000 votes was capped at 1,000 and lost every other show (g13); the read now
  pages them (`readAllNomineeSignatures`, since folded into `services/nominations` and `services/votes`). The podcast page SSR 500'd on a signer-less top vote (`undefined` props); keys are now omitted.
- The speaker ticker's rows carried a "Sep 12" string as their time, which parses as 2001; they carry the timestamp.
- Next: a nomination-page Spin (either side locked); a real A/B once there is traffic to split; the `/profiles/<slug>`
  route resolves handles before slugs (g176), so a junk profile whose handle is a real slug takes that URL.
