# /swipe

_Swipe (`/swipe`)_

## Architecture

Status: **Built, preview-only.** Real nominations, real votes, Spin's share cards.

One nomination at a time. Swipe right to vote, left to skip. The card is the whole
screen's point: the nominee's portrait edge to edge, the show's plate, and the vote
count as the biggest thing on it. Full screen, no app chrome, `robots: noindex`, and
served on local and preview builds only (`getStaticProps` 404s unless
`NEXT_PUBLIC_PREVIEW_ROUTES === "true"`).

A scoped deck of the same cards also runs inside the podcast, speaker and nomination
pages (`PageSwipe` over `SwipeMini`). That deck is not preview-gated (its route,
`GET /api/v2/swipe/deck`, is a public read): see [page-play.md](../features/page-play/architecture.md).

### Design pillars

- **Only what is real.** The deck is the nominations the site already ranks (the
  `get_podcast_nomination_votes` RPC /explore reads): all-time top, this week's movers,
  and the newest, never a hidden nomination (dropped in `loadSwipeDeckFor`; the deck is `services/spin` `loadSwipeDeck(db, scope)`, one SQL ranking since the sweep's P3). Faces and the fan's reason on each card come from the nomination's
  public signatures (Spin's `useSpinRoom`). A card with no reason says nobody has given
  one yet. The meter counts to the next rung of `VOTE_LADDER`, the ladder the milestone
  share card draws, so the two never disagree.
- **Fast, and still undoable.** A right swipe counts on screen at once and is sent five
  seconds later (`PENDING_MS`), or sooner: the next vote, Share, the close button, a
  hidden tab. The wait is what lets the undo button take a vote back with nothing
  written, and lets "Add why" put the comment in the vote's own request (the Slack
  alert reads the row as it is inserted, g99).
- **One vote path, one share path.** Votes go through Spin's `castPlayVote` (the shared Server
  Action `castVoteAction`, surface `swipe`); sharing is Spin's deck of stored cards in the one
  share carousel (`useSpinDeck`, its link carrying a card only once its image exists) and `useShare`;
  an approved card asks for the deck's opening card at once (`warmSpinShareCard`).
  Swipe adapts a room into a `SpinLanding` (`toLanding`) rather than copying any of it.
- **Sign-in at the first yes.** Signed out, a right swipe opens the site's
  `AuthenticationDialog` over the deck; closing it takes the vote back. X and Google leave
  the page, so the room is written down first (`dlogos_pending_swipe_vote`, 10 minutes)
  and counted on the way back.
- **A returning fan starts on something new.** Skips are remembered on the device
  (`swipe:skipped`) and go to the back; a signed-in fan's earlier votes, read by the Server
  Action `loadPriorVotes`, leave the deck. It reads on the service role (the anon key's RLS hid
  the fan's private votes, fixed 2026-10-15), filtered to the identity cookie's own profile id
  (`signer_id`) and address, never an identity from the browser. The card on top leaves too
  while the fan has not touched it, so the first card dealt is never one they voted on (it was
  kept, with a "Voted" badge, until 2026-10-15); a card they are mid-way through stays and reads
  as voted (a vote, comment or swipe on it, or a sheet, drag or shuffle on it: `applyPrior`'s
  `holdCurrent`). The answer is applied to the deck as it is when the read lands
  (`useEffectEvent`), not the one captured when it was asked.
- **Shuffle, like Spin.** The shuffle button (or Space) spins the top card through
  nominations still ahead, slowing into a random landing, on the nominate flow's timing
  (`frameTimes` / `frameSequence` / `pickLanding`). The landing comes up next and the rest
  of what is ahead is dealt again, so a shuffle never skips a card. Frames are drawn from
  faces already decoded (`useWarmPhotos`: 4 per round through the page's warming queue,
  `app/_shared/islands/warmImages.ts`; an embed starts only once it has held the screen a second, when idle), so the
  spin shows faces, never initials.
- **The show's plate is `ShowArtwork`** (2026-10-15), drawn `unoptimized` because the deck's
  `showImage` is already the optimizer URL it preloaded; missing or failed art shows the initials
  tile.
- **One celebration, only when true.** When the fan's voter number is itself a rung, a
  milestone moment opens and offers the milestone share card.

### Core components

| Piece | Files |
|-------|-------|
| Page (static shell; the deck is a content-tier read inside its boundary, `SwipeSkeleton` until then) | App Router: `app/(standalone)/swipe/page.tsx` (`PlayPageEffects`, `_components/SwipeApp.tsx`; the deck parts, `SwipeFull` and `EndOfDeck` included since onboarding's last step renders them too, are `app/_shared/sections/play/swipe/`, the sheets load on first use in `SwipeOverlays`). Parked Pages twin: `legacy/pages-router/pages/swipe.tsx` |
| Deck read (server) | `services/spin/swipe.ts` `loadSwipeDeck(db, scope)`, through `app/_shared/sections/play/load.ts` `loadSwipeDeckFor` |
| App: top bar, stack, keys, pill, sheets, sign-in | `prototypes/swipe/components/SwipeApp.tsx` |
| Card (drag, stamps, portrait, count, meter, faces, why) | `SwipeCard.tsx` |
| Controls (undo, skip, shuffle, vote, share) | `ActionBar.tsx` |
| Shuffle: the spin, its card, the warmed faces | `useSwipeShuffle.ts`, `ShuffleCard.tsx` (renders `CardBody` from `SwipeCard.tsx`), `useWarmPhotos.ts` |
| Vote receipt with the send countdown | `VotedPill.tsx` |
| Say why, the room, sharing, the filter | `WhySheet.tsx`, `DetailSheet.tsx`, `ShareSheet.tsx`, `FilterSheet.tsx`, frame in `Sheet.tsx` |
| End of deck, milestone moment | `EndOfDeck.tsx`, `MilestoneMoment.tsx` |
| Deck state (order, history, votes, skips) | `useSwipeDeck.ts` |
| Sending votes (wait, sign-in, resume, flush) | `useSwipeVoting.ts` |
| Earlier votes | `usePriorVotes.ts` (over `loadPriorVotes`) |
| Pure rules (order, filter, ladder, `toLanding`) | `swipeLogic.ts` |
| Styles | `swipe.module.css` (over `explore.module.css` tokens) |
| Routing | `next.config.js` excludes `swipe$` from the username rewrite (g160); `lib/navigation/lastScreen.ts` skips `/swipe` so its close returns to the screen before |

```mermaid
flowchart LR
  load[loadSwipeDeckFor: services/spin loadSwipeDeck] --> deck[deck: top card, next, one more]
  deck -- swipe left / X / ← --> skip[skip, remembered on device] --> deck
  deck -- swipe right / vote / → --> gate{signed in?}
  gate -- no --> auth[AuthenticationDialog] -- closed --> back[card comes back]
  auth -- signed in --> wait
  gate -- yes --> wait[counted on screen, sent in 5s]
  wait -- undo --> back
  wait -- Add why --> why[say why] -- send --> vote
  wait -- timer, next vote, Share, close, hidden tab --> vote[castSpinVote: vote + why, surface swipe]
  vote -- voter number is a rung --> moment[milestone moment]
  vote --> share[share sheet: Spin's cards, useShare]
  moment --> share
  deck -- tap / ↑ --> room[room sheet: numbers, fans' words, links]
  deck -- shuffle / Space --> spin[flicker through what is ahead, slowing] --> land[landing on top, rest dealt again] --> deck
```

### Trade-offs, strengths, weaknesses

- **Leaning on Spin's modules** keeps one vote path and one share deck, at the cost of
  an adapter and of importing across two `prototypes/` directories (tech debt,
  2026-09-26).
- **Commit on a timer, not on the fly-out animation** (g50). Cards are keyed by room and
  the top card reads a motion value shared with the controls, which is reset whenever a
  card is promoted, so no card inherits the last one's offset. Depth is scale plus a
  light inner scrim, never opacity (g51).
- **The deck is built once** (and on a filter or restart), never while swiping, so a
  vote cannot reshuffle the cards under the fan. It is built right after hydration because it
  reads this device's skips (a `useSyncExternalStore` read with a null server snapshot; the
  first render that can see them builds the order).
- **Weakness:** a browser killed inside the five-second wait loses that vote; the portrait
  is only as sharp as its source, and most are 400px X avatars (tech debt, 2026-09-26).

### Feedback & improvements

- Framer-motion owns the `transform` of anything it animates, so the receipt and the
  toast are centred with auto margins; a `translateX(-50%)` there was silently replaced
  and pushed them off screen.
- The app grid needs an explicit `minmax(0, 1fr)` column: an implicit `auto` one sized to
  the end screen's longest nowrap line and widened the whole page (the g146 family).
- The page ships each room's SOURCE image URLs only; the proxied forms and the page link
  are derived in the browser (`withImages`). Shipping both took the page data to 130 kB,
  over Next's 128 kB warning; it is 84 kB for a 128-room deck.
- Next: lift the shared vote and share pieces out of Spin, add the `/swipe` line to posts
  when the preview gate goes, and a better portrait source.

## Working notes

### Off TanStack, a static shell (PR 16)

- `next build`: `○` (revalidate 5 min) where it was `ƒ`. The deck is `loadSwipeDeckFor` (content tier) inside the
  deck's boundary (`SwipeSkeleton`); earlier votes are `loadPriorVotes` (the session's own identity, never the
  browser's); votes go through `castPlayVote`; the room is Spin's store. The sheets (room, why, share, filter,
  milestone) and sign-in load on first use and stay mounted for their exit animations (`useOnce`).
- Measured (local `next start`, PR 15's build vs this): first-load JS 861 → 739 KB (own 590 → 468); no TanStack in
  the page's scripts. Walked at parity signed out (skip, vote → sign-in, `?v=2`, the filter sheet) and signed in (a
  test account's vote sent by the action). `check:skeletons`: in place at 1440 and 390, CLS 0.

### Data path and streaming (2026-10-21, page.md §19): meets the method, unchanged

Page type, browser caching and viewer as /spin's ([spin.md](spin.md), "Data path and streaming"): a static shell,
the deck `content` tier (5 min) in the prerendered HTML, regenerated in the background. Audit (`origin/develop`
c8695cf4c, counted from the code's awaits, and `spinSwipeWaves.pglite.ts`):

| Region | Awaits | Reads | Reveals at |
|---|---|---|---|
| Root layout | the shell's site-wide bundle | 1 statement, `deploy` tier | W1 |
| `ViewerProvider`, `PlayPageEffects` | nothing on the server | none | shell |
| Deck (`Deck` in `page.tsx`, `SwipeSkeleton` fallback) | `loadSwipeDeckFor(null, null)` (content, `nullOnFailure`; `SwipeMini`'s "couldn't load" frame on a failure) | `loadSwipeDeck`'s three rankings (top, week, newest) in one statement (`services/spin` `readPlay`) | W1 (1 statement) |

One wave, the page's own first wave 1 statement, the deck complete as its read's last answer lands. History: 4
statements (each ranking its own, and the hidden pairs), 2 once the pages' data path folded the rankings into one
(`readPlay`), 1 since 2026-10-22: the site-wide deck reads no hidden pairs, as its rankings leave them out in SQL
(`notHidden`). A page's own deck (podcast, profile `PageSwipe`, `loadSwipeDeckFor` with a subject) keeps the filter,
since its Spin top-up can bring a hidden pair in; their output is unchanged (`loadHidden.test.ts`). Demo build
(2026-10-21): `○ /swipe` (revalidate 5m), `x-nextjs-cache: HIT`, no browser `max-age`; `check:skeletons` signed out
and in, 1440 and 390: the deck in place in the HTML (content with JavaScript off), CLS 0.

## Tech debt

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S2][perf] Develop changes merged 2026-09-30 that reach only the Pages tree (2026-09-30)

Merged from `develop` into `perf/app-router-finalization`. The shared logic (`lib/`) and the
small App-side fallout were ported in the merge: champion hub without the follow act, the
welcome's gap-free strip and footer without the big button, Discord in place of Telegram,
the landing feed without the fan's name, Swipe's new-pairing top-up and "Be the first" chip,
`profiles.slug` on featured nominations. The rest, all ported now, and what they left behind:

- **Site footer** (a7d8edae1): **ported 2026-09-30** (`app/_shared/sections/siteFooter`, as a
  Server Component with lazy islands; site-footer.md). What remains is duplication: two copies of
  the markup, CSS and orbit geometry (`components/footer/*` for Pages) until the Pages tree is
  dropped, and two newsletter callers (the route for Pages, a Server Action for the App) over one
  service (`services/newsletter`).
- **Ported 2026-09-30** (`feat/app-router-develop-parity`): the Champion Hub modal on the
  welcome's classic layout (38e225541), the vote card's supporters sort + rotating list
  (c592fe2c5), Kairon / Spin / Swipe as page_config sections and View as a fan (0060f6a1f),
  the nominate polish (501d9692a, e59200211) and the Cmd+K trending rows (de2a28384).
- **Cmd+K trending rows are fetched twice over.** `hooks/queries/useSearchEmptyState.ts` (Pages,
  TanStack) and `app/(app)/_components/shell/islands/searchEmptyState.ts` (App, module cache)
  each carry the three fetchers and tile builders. Fix: one pure `lib/search/emptyState.ts` both
  import (or drop the hook with the Pages tree).
