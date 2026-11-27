# /spin

_Spin (`/spin`)_

## Architecture

A slot machine for conversations. One pull lands a real person on a real show, a
card says why, and a yes is a **real vote** on that nomination. It creates the
nomination if nobody had asked for it yet. Full screen, no app chrome, reached from
the left sidebar. On a phone it is the tab bar's Nominate and mounts that bar itself (`MobileTabBar`,
dark tone): the machine ends above it (`--spin-tabs`, released while the keyboard is up) and the
sound toggle moves into the header beside the close button.

The same machine also runs inside the podcast and speaker pages, with the page's side
locked (`SpinMini`): see [page-play.md](../features/page-play/architecture.md).

### Design pillars

- **The pool is real and pre-built.** Every person is a production dLogos profile and
  every show a production podcast (`research/shows.json`, hand verified). Cards are
  written ahead of time by one repeatable research prompt, so a pull is instant and
  nothing on screen is generated live. A card on a hidden nomination (its page is a 404) is
  dropped on the server (`loadSpinPool`, `loadSpinScope`), committed or generated.
- **A yes is a vote through the site's one vote path**: the shared Server Action `castVoteAction`
  (`app/_shared/votes/actions.ts`, the nominate flow's: the vote, its side effects, the
  server-side `engage_quick_vote:created` event) with `surface: "spin"`, called by
  `app/_shared/sections/play/spin/playVote.ts`. A nomination is the votes on a pairing, so voting on a fresh
  pairing is how it becomes one.
- **The why rides with the vote.** The vote is cast when the fan leaves say-why
  forward (send, skip, or SPIN), in one request with their comment. The Slack alert
  reads the row as it is inserted (g99). Back takes the yes back and writes nothing.
- **The X goes back where the fan came from.** `lib/navigation/lastScreen.ts` records each screen this tab visits
  (session storage, recorded from `_app`, skipping `/auth/*` callbacks and Spin itself, with `auth=` stripped), and
  Spin's close returns to the last one, or `/` when there is none. `history.back()` is not used: after an X or Google
  sign-in inside Spin it would land on the provider.
- **Sign-in at the first yes, then straight on.** The site's `AuthenticationDialog`
  opens over say-why. Closing it takes the yes back. X/Google leave the page, so the
  pairing is written down first (`dlogos_pending_spin_vote`, 10 minutes) and `/spin`
  reopens say-why for it on return.
- **The URL is the machine's state, so a Spin can be shared.** `/spin?cat=tech,science&speaker=michael-saylor&show=jre`
  is the fan's picks (`SpinFilter`: lanes, people, shows), written by `lib/spin/spinUrl.ts`. One person or show on a
  side is a lock; several narrow it. Every change of picks or locks rewrites the address bar in place
  (`history.replaceState`, no history entry, no server round trip). Opening a link that carries picks makes them the
  fan's saved picks (`spin:filter`), as if picked here; a bare `/spin` keeps whatever this device saved. Lock lives in
  the picks too (before or after a pull), so every lock is in the link. A link may name someone by dLogos slug: one
  the pool has is pointed at its pool key, so its cards still land; one it does not is looked up on dLogos
  (`useSlugLookup`, profile route checked for an exact slug match, g176) and joins the outside picks; one dLogos does
  not have is dropped with a toast. A page's "Full Spin" passes its side the same way (`?show=<slug>` / `?speaker=`).
- **Settings search reaches all of dLogos.** The pool's own people and shows match first; anyone else comes
  from the site's Elasticsearch routes (`/api/v2/profiles/search` with `skipAutoCreate=true`, never creating a
  profile, and `/api/v2/podcasts?search=`), a GET typeahead by rule (actions.md §6), without a client cache library.
  A link's slugs the pool lacks are looked up by the Server Action `lookupSpinSlugs` (`services/spin/lookup.ts`). A pick from there joins the pool on this device
  (`spin:picked-outside`) while it stays picked, and pairs as Uncharted. People on dLogos carry no categories
  yet (1 of the pool's 112 does), so they sit in no lane; shows are placed by their real categories.
  At rest, a tap on either window (its lens in the corner, `WindowSearch` in `Reels.tsx`) opens Settings on that
  side's search (`focus`); the gear opens it at the top. A page's own Spin passes no `onSearch`, so its windows stay still.
- **Share is offered before the vote and after it.** A share button sits left of SPIN (mirroring Settings) for the
  pair on screen, and the reveal carries a "Share this matchup" pill; both open `RevealShareSheet` (a draggable
  bottom sheet on a phone, a pop-in modal on the web) (a live nomination shares as its `guest` target and page; a fresh pairing shares as a `content`
  target pointing at `/spin`, since it has no page yet, surface `spin_reveal`). After say-why the share step shows the
  same `ShareDeck`, led by a `nomination-voices` card carrying the fan's own words.
- **A deck of real cards, drawn locally.** `useSpinShareDeck` (`useSpinShareCard.ts`) draws, with the production canvas
  renderer and never an upload, in this order: the fan's comment (voices), the pitch (`nomination-generic` with the
  Spin card's headline and why; not for Uncharted pairings), the ask (`nomination-invitation`), the count and its
  hype/rally tones, then the admin gallery's pairing families (rally poster and to the host from the first vote, first
  movers from a real zero, next rung, milestone). The sheet reads the pairing's real public count (`useSpinRoom`) so a
  fresh pairing's 0 lets First movers in. Every card passes
  `candidateAvailability`, the gallery's own withhold rules, so a card only states real facts. Each card can be saved, since a link
  cannot carry the picture to Instagram or TikTok.
- **The picked card is what a recipient sees.** Every deck card is a stored registry image in the one share carousel
  (`spinDeckSlides`, `ShareDeck`); the deck's opening card is asked of the server as soon as the pairing lands
  (`warmSpinShareCard`), and any slide whose image is missing asks when it is reached (fire and forget). The link
  adds the card's `?t=` only once its image exists, because X caches a preview for days. "Your comment" is drawn here
  as a live preview while the words are the fan's own; signed in, its stored copy is keyed by their profile slug (the
  hint-gated viewer read); signed out, the link is the plain page. A pairing with no nomination page yet shares
  `/spin` with no card.
- **Two links per post.** The message ends with a Spin line (`spinLine`, e.g. "Pick your own: dlogos.xyz/spin"), and
  `useShare` appends the nomination link after it. The nomination link is LAST on purpose: X previews the last link.
- **The fan's own why leads the share.** A fan who wrote (or spoke) a why gets a "Your comment" preset first and selected; the templates follow.
- **The share message is the whole post.** The box shows what goes out: the words, the tagged handles on
  their own line, then "Powered by @dlogosxyz". Tags are read from the text, so deleting an @ untags it.
- **The machine learns while the fan plays** (`relevance.ts`). Each pull is weighed by
  taste, stored on the device (`spin:taste`), with a random slice kept. A no is for
  good (`spin:passed`). After a vote, "More like this" offers three close pairings, each a **Vote now**: a yes on the spot, like VOTE NOW on the home screen, and Back returns to the summary.

### Core components

| Piece | Files |
|-------|-------|
| Page (static; the pool is a content-tier read the arena awaits with no boundary, so the arena is in the saved HTML; the pinned shows' check inside it, deploy tier) | `app/(standalone)/spin/page.tsx`, `app/_shared/sections/play/load.ts` `loadSpinPool` |
| Arena, reels, steps | `app/(standalone)/spin/_components/` (`SpinArena.tsx`, `VoicePanel.tsx`, `SummaryPanel.tsx`, `SpinSettings.tsx`), `app/_shared/sections/play/spin/` (`Reels.tsx`, `SharePanel.tsx`, `FlowParts.tsx`, `SpinMini.tsx`) |
| Pick logic (rhythm, locks, filters, passes) | `lib/spin/spinLogic.ts`, `app/_shared/sections/play/spin/useSpinMachine.ts` |
| Taste and suggestions | `relevance.ts` |
| Shareable state (URL) | `lib/spin/spinUrl.ts` (`filterFromQuery`, `searchWithFilter`, `resolveFilterKeys`), wired in `SpinArena.tsx`; slug lookups in `dlogosSearch.ts` `useSlugLookup` |
| Search past the pool | `dlogosSearch.ts` (mappers, one debounced GET typeahead with a tab-wide answer map, `useSlugLookup` over `lookupSpinSlugs`), `SpinSettings.tsx` (skeletons, picks), `resolveLandingId` in `spinLogic.ts` |
| Share decks | `ShareDeck.tsx`, `RevealShareSheet.tsx`, `useSpinShareDeck` in `useSpinShareCard.ts` |
| Share message | `composeShareMessage` / `toggleTag` / `isTagged` in `flowCopy.ts`, `SharePanel.tsx` |
| Real votes | `lib/spin/spinVote.ts` (target, redirect record), `play/spin/playVote.ts` (`castVoteAction`), `useSpinVoting.ts` (sign-in gate, resume, commit, clip upload), `play/spin/room.ts` (the real room: `loadPlayRoom`, one tab-wide store) |
| Video | `app/(standalone)/spin/_components/SpinRecorder.tsx` over its `RecordingControls.tsx`, upload via `lib/nominate/voiceUpload.ts` |
| Pool per database | `services/spin/pool.ts` `loadPoolForDatabase` (remap by iTunes id + X handle, 10-pairing test set), read by `loadSpinPool` |
| Pool data | `lib/spin/pool/spinData.json` (committed), `lib/spin/pool/shows.json`, `lib/spin/data.ts` (normalizes at load) |
| Research pipeline | `services/spin/research/` (`prompt.ts`, `generate.ts`, `anthropic.ts`, `faces.ts`, `people.ts`: people are looked up with `search.searchSpeakers` and missing speaker pages minted with `webPeopleSearch.mintPersonByName`, off unless `SPIN_CREATE_SPEAKERS=1`), run by `services/spin/generate.ts` `generateSpinRound(db, {lanes, env})`; the build script `prototypes/spin/research/buildPool.ts` keeps frozen HTTP copies beside it |
| Admin top-up | Admin Hub → Tools → **Spin pairings** (`components/admin/hub/sections/SpinPairingsPanel.tsx`; dLogos admins only, from the hub on any podcast, speaker or nomination page) → `generateSpinPairingsAction` (`app/_shared/admin/hubActions.ts`: admin-checked on the server, the retired route's rate-limit key) → `generateSpinRound` (`services/spin/generate.ts`: one round, up to three lanes at once, about three minutes; demo mode runs `mocks/demo/boundaries/spinResearch.ts`) → `app_configs.spin_generated_pool` (compare-and-swap, `services/spin/store.ts`) → read with the pool on the server (`loadSpinPool`, content tier: new pairings reach /spin within its lifetime). `POST /api/v2/spin/generate` is retired (`legacy/pages-router/api/v2/spin/generate.ts`) |
| Routing | `next.config.js` excludes `spin$` from the username rewrite (g160) |

```mermaid
flowchart LR
  pull[SPIN / pass] --> pick[pickNext / pickLocked / pickFiltered<br/>taste-weighted, passes skipped]
  pick --> card[reveal: verdict + card]
  card -- yes --> gate{signed in?}
  gate -- no --> auth[AuthenticationDialog] -- X/Google --> rec[(pending record)] --> resume[/spin resumes say-why/]
  auth -- email --> why
  direct[VOTE NOW / Vote now on a suggestion] --> gate
  gate -- yes --> why[say why: real room]
  resume --> why
  why -- send / skip / SPIN --> vote[castVoteAction<br/>vote + comment, surface=spin]
  vote -- a kept take --> clip[voiceUpload: Mux, against the signature]
  vote --> share[share: useShare guest target] --> summary[summary: real nomination links<br/>+ More like this]
  why -- Back --> card
```

### Trade-offs, strengths, weaknesses

- **Pre-built pool over live generation.** Instant and reviewable; stale until someone
  re-runs the build or the admin top-up. Growth costs Anthropic credit.
- **Swipe runs on these modules too** (docs/routes/swipe.md): `castSpinVote` (with its own `surface`),
  `useSpinRoom`, `useSpinDeck`, `warmSpinShareCard` and `ShareDeck`. A change to any of them
  is a change to both flows.
- **Votes from the site's vote path, not a Spin endpoint.** Every vote side effect
  comes for free and stays in one place; the vote event only knows Spin through
  `surface`.
- **Real room from the public signatures listing.** No new API. Faces and comments are
  public signatures; "N fans are in" is every signature (`getNominationCounts`), the nomination
  page's number.
- **Production code under `prototypes/`**, like the nominate flow. See tech debt.
- **Video rides on the vote.** Say-why records with the production recorder
  (`RecordingControls`, driven through its handle by `SpinRecorder.tsx`); the kept take
  stays in the tab and uploads to Mux only after the vote lands, because it attaches to
  the vote's signature (`voiceUpload.ts`, the nominate flow's path). A failed upload says
  so and never takes the vote back; a retried vote never uploads the clip twice. What the
  fan says is transcribed into the written why when the field is empty.
- **One pool per database.** `spinData.json` carries production ids. On any other database
  (staging, previews, localhost) `loadSpinPool` re-points the pool through
  the keys both databases share (a show's iTunes id, a person's X handle) and serves a
  10-pairing test set, 3 of them real nominations (`services/spin/pool.ts`, ISR hourly). The
  admin top-up is off there, since its rows carry production ids too. A failed re-point serves
  the pool as built; it, a failed top-up or a failed hidden-pairs read is held for seconds, not
  the content tier (`Degraded`, caching.md §1).
- **Jackpots lean proven.** When a jackpot is due, nominations already past 50 votes
  are preferred (`PROVEN_JACKPOT_VOTES`); smaller ones fill in only when none are left.

### Feedback & improvements

- The research build lost whole batches to a 12k-token reply cap (JSON cut
  mid-array). Caps are now sized per stage, and a batch logs why it dropped each person.
- X avatars rot (404). Faces are checked at build time with a Wikipedia fallback,
  and Wikimedia only serves standard thumbnail widths.
- Decorated display names ("🇺🇸", "AKA ...") broke hydration through a split flag in
  the initials; `displayName()` cleans them at load.
- Podcast rows carry the feed's own category names ("business", "comedy") where registry slugs belong, and
  the registry normalizer drops them; `lanesForCategories` reads the plain lane-naming ones directly.
- An Uncharted pairing used to lose its say-why resume after X/Google (the lookup only knew authored cards);
  `resolveLandingId` rebuilds any pairing of two known sides.
- Votes failed on every non-production database ("Nominee not found"): the pool pins
  production ids. The pool is now re-pointed per database (`services/spin/pool.ts`).
- Tech debt: lanes beside the category registry, the one-row pool, production code
  under `prototypes/`, and the two copies of the video upload path (docs/tech-debt.md, 2026-09-20/21).

## Working notes

### Faces fetched on demand, not the whole pool (2026-10-15)

- Every face is a `/_next/image` request (`reelImage`, 384 px), and the firewall allowed 50 per 10 s
  per visitor (200 since 2026-11-05). `/spin` used to warm the whole committed pool, the first 48 gating SPIN (17 in the
  first 10 s on a local `next start`, more on a warm CDN), plus every generated and picked face.
- Now SPIN waits for the first five home pairs (`READY_AFTER` = 10 faces, `SpinArena.tsx`). The
  rest come when about to show (`ahead`): the home pair on screen and the next one, the pinned
  faces, the first four per side of the fan's picks; a pull's landing jumps the queue as before
  (`focus`). The reels ride only faces already in (`reelKeys` to `useSpinMachine`, from the fan's
  picks when settings narrow the pool; a side with fewer than four falls back to the machine's
  choice), so a cut never shows initials, and the pool grows as the home pairs turn.
- Measured (Playwright, local `next start`, 1440 and 390): 10 requests before the first spin, 13–15
  through three pulls; every flicker frame and landing a photo.

### Off TanStack, a static shell (PR 16)

- The page reads nothing per request: `next build` lists it `○` (revalidate 5 min, the pool's content tier) where it
  was `ƒ`. The pool (committed pool re-pointed at the database, plus the admin top-up, which used to load after
  mount from `GET /api/v2/spin/pool`) is `loadSpinPool`; `SpinSkeleton` held the arena's box until it streamed
  (deleted 2026-10-22: the arena is inline, "Data path and streaming").
- No client data library: a vote is `castPlayVote` → `castVoteAction`; the real room is `loadPlayRoom` (one
  tab-wide store, refreshed after a vote); a link's unknown slugs are `lookupSpinSlugs`; a share sheet's catalysts
  are read once by `loadPairCatalysts`, then polled while research runs (the shared hook). Settings search stays the
  GET typeahead. Every panel after the reveal and every sheet loads on first use (`next/dynamic`); say-why, share
  and summary are fetched as soon as a pull lands.
- Spin does not read earlier votes before a pull: a yes on a pairing the fan already backed comes back from
  `castVoteAction` as "You had already backed this one. It counts once." The play module's earlier-votes read,
  `loadPriorVotes` (Swipe's), reads the fan's own signatures on the service role, private ones included,
  filtered to the identity cookie's profile id and address (fixed 2026-10-15; the anon key's RLS hid private votes).
- Fixed on the way: the room's faces were always empty (the listing returns `signer.avatar_url`, the room read
  `image_url`); the Server Action maps it.
- Measured (local `next start`, staging data, PR 15's build vs this): first-load JS 967 → 874 KB (own 696 → 603);
  no TanStack in the page's scripts (was in 2 chunks). Walked at parity, signed out (pull, pass, yes → sign-in,
  settings search, deep link) and signed in (a test account's vote landed through the action, then the share step).
  `check:skeletons`: the arena 0 px off at 1440 and 390; CLS 0.0085 / 0.0033.

### Data path and streaming (2026-10-21, page.md §19; /swipe's audit is in swipe.md)

**Page type** ([caching.md](../playbooks/caching.md) §1, §11): a static shell with no params. The arena's one read
is `content` tier (5 min: the admin top-up changes between deploys), so the arena is in the prerendered HTML
and is regenerated in the background; a visitor never waits on a database read. Browser: the client router
keeps it 5 min (the content `stale`), the document is revalidated (no `max-age` on HTML; no `Cache-Control` set
on pages), nothing of the page is held in the browser beyond the viewer's kept chrome (`ViewerProvider`,
hint-gated: no call signed out; [caching.md](../playbooks/caching.md) §11, "Navigation"). `metadata` is static
(no `generateMetadata`). No proxy runs ahead of it.

**Audit** (`origin/develop` c8695cf4c, counted from the code's awaits):

| Region | Awaits | Reads | Reveals at |
|---|---|---|---|
| Root layout (no `(standalone)` layout) | the shell's site-wide bundle (`layoutWaves.pglite.ts`) | 1 statement, `deploy` tier | W1 |
| `ViewerProvider`, `PlayPageEffects` | nothing on the server (browser: one hint-gated Server Action signed in) | none | shell |
| Arena (`Arena` in `page.tsx`, `SpinSkeleton` fallback) | `loadSpinPool` (content, `nullOnFailure`; the pool as built on a failure) | the pinned shows' check (`loadPoolForDatabase`) ∥ the hidden pairs (`listHiddenPairs`), **then** the admin top-up (`readSpinPool`, `app_configs`) | **W2** |

| # | Await that gates | Rule broken | Fix | Gain |
|---|---|---|---|---|
| 1 | the top-up waited for the pool's check (`if (!pool.testPool)`) | services.md §4 rule 2 (no read waits on another's result) | start it in the first wave beside the check; a test database drops it unread | W2 → W1 on production's regeneration |

Everything else meets the method: one region on one cached read, a failed read degrades (the pool as built,
held seconds: `spinPoolHold.test.ts`), the skeleton fits (below), no request data outside a boundary.

**After** (`spinSwipeWaves.pglite.ts`, 500 ms round trips, the root layout's statement aside):

| Database | Waves (before → after) | Page's own first wave (before → after) |
|---|---|---|
| the pool's own (production) | 2 → **1** | 2 → 3: pinned shows' check, hidden pairs, top-up |
| any other (staging, previews, demo) | 2 → 2: the check, then `readPoolLookup`'s re-pointing lookups, one statement (`poolLookupColumns`; the top-up is read and dropped) | 2 → 3 |

The second wave on a test database is accepted: only a database that is not the pool's own needs the lookups,
and reading them always would cost production a statement per regeneration. Byte parity: the page's loader
over the live client equals the base's order (`_oracle/spinPool.ts`, on PGlite), on a test database and on the
pool's own with a top-up. The reveal order is trivial (one region): the test asserts the arena is complete as its
read's last answer lands, waiting on nothing else. Numbers on a deployment: measured at the end, across all pages.

Checked on the demo build (2026-10-21, `next start`, `DEMO_STRICT=1`): `next build` lists `○ /spin` (revalidate 5m,
expire 1d); the document answers `x-nextjs-cache: HIT`, `x-nextjs-stale-time: 300`, `s-maxage=300` and no browser
`max-age`. `check:skeletons` signed out and in, 1440 and 390: the arena 0 px off, CLS 0. With JavaScript off the
arena shows its skeleton: it is in the prerendered HTML, but as a completed boundary that needs React's inline swap
(/swipe's deck is inline). /spin is `noindex`, so nothing reads it without JavaScript; recorded, not changed.

**2026-10-22: the arena inline, the pinned shows checked once per deploy.**

- **Why the arena was a swap.** The boundary never suspended in the prerender: React outlines a finished boundary
  when its HTML plus what precedes it passes `progressiveChunkSize` (12.8 KB, [page.md](../playbooks/page.md) §14),
  and the arena is ~11.7 KB after a ~5 KB shell, so it went out as `<div hidden id="S:1">` + `$RC`. **Page-local
  exception to CLAUDE.md rule 7 and page.md §5 ("nothing moves outside Suspense to be inline", 2026-10-09):** the
  arena renders with no `<Suspense>`. It holds nothing a boundary would: the read is cached (content tier, never per
  request) and never throws (a failed part degrades to the pool as built, `loadSpinPool`), and the page has one region.
  Raising `progressiveChunkSize` would change every page, so it is not the fix. Pinned by
  `app/(standalone)/spin/_components/__tests__/arenaInline.test.tsx` (the page prerendered by Fizz with the outlining
  size at its smallest: the arena in the document, no hidden block, no `$RC`, also with every read failing). Revert:
  67e0d703d. `SpinSkeleton` is deleted.
- **The pinned shows' check** (`loadPoolForDatabase`: the 60 show ids, and on a test database the re-pointing
  lookups) is its own `deploy`-tier body (`poolHereCached`) inside the content-tier pool read: the committed pool
  changes only with a deploy, so a 5-minute regeneration reads the hidden pairs and the top-up only (3 → 2
  statements on production, 2 waves → 1 on a test database). A show deleted in production stays pinned until the
  next deploy, which the half-present rule tolerates (`isSourceDatabase`). A failed check is held seconds, and the
  pool with it (`spinPoolHold.test.ts`). An uncached first visit (`spinSwipeWaves.pglite.ts`, which runs every
  `"use cache"` read) still counts the check, unchanged above.

## Tech debt

### [S3][gap] Parity and conformance gaps open after PR 18 (2026-10-13)

What: the App Router parity audit's open items for this route, each with its file and fix: the
[gap register](../features/app-router-parity.md#flows-flow-pages-retired-pages-and-the-root-files). Items marked **fixed** there are done (PR 18, PR 19); the rest are
open. Fix: work through them; delete this entry when none is left.

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S2][bug] Page play QA leftovers (Spin, Swipe, live band) (2026-09-28)

See `docs/features/page-play/architecture.md`. Found by the browser QA pass on the page-play work; not fixed there.

- The podcast page's activity chips share the wrong thing: `V3PodcastPage.tsx` builds its share
  context with `topicAction: "upvoted"` hardcoded, and `V3ActivityFeed.tsx::activityToShareContext`
  maps a vote chip to a nominee with an empty `xHandle`. Pre-existing. The speaker and nomination
  pages pass no handler, so their chips now show no Share at all.
- At 768px wide, signed out, some modals leave the page scrolling underneath. Pre-existing.
- `SwipeScope.fill` (top a thin scoped deck up from the whole site) has no caller now that the
  podcast and speaker pages dropped it: their headings name the page's own show or person, so a
  card from elsewhere contradicted them. Delete it with its loader branch, API param and query-key
  slot, or give it a surface whose heading allows other rooms.

### [S2][bug] `/swipe` leans on Spin's modules and is still preview-only (2026-09-26)

`/swipe` (`prototypes/swipe/`, docs/routes/swipe.md) is now a real deck: real
nominations, real votes, Spin's share cards. The sample rooms and the three copied Spin
helpers are gone. What it still owes:

- **It imports from `prototypes/spin/components/`**: `castSpinVote`, `voteTarget`,
  `useSpinRoom`, `useSpinDeck`, `ShareDeck`, `SOCIALS`,
  `revealPresets` and the share-message helpers in `flowCopy.ts`. They speak in
  `SpinLanding`s, so Swipe adapts each room with `toLanding` (`swipeLogic.ts`). Its
  shuffle timing (`frameTimes`, `frameSequence`, `pickLanding`) comes from
  `prototypes/nominate/components/shuffle.ts`, beside that flow's two-socket hook. Once
  both flows are product, lift the vote, room and share-deck pieces to one shared module
  (say `lib/nomination/share-deck/`) that takes a plain pairing, and drop the adapter.
- **Preview-only.** `getStaticProps` 404s unless `NEXT_PUBLIC_PREVIEW_ROUTES === "true"`,
  and the share posts carry no `/swipe` line (Spin's carry `dlogos.xyz/spin`), because a
  link to a 404 on production is worse than none. Add the line when the gate goes.
- **A vote waits five seconds on the device before it is sent** (the undo window, and so
  the why rides in the same request, g99). The next vote, Share, the close button, a hidden
  tab and `pagehide` all send it early, but a browser killed outright inside the window
  loses it. A `navigator.sendBeacon` fallback would close that; the chokepoint uses `fetch`
  with an auth header, which a beacon cannot carry.
- **Portraits are soft on large screens.** Most nominee photos are X avatars, which X
  serves at 400px at most, and the card is up to 448 CSS px wide. `largestAvatar` asks X
  for its biggest size, but only a better source (Wikimedia, an uploaded speaker photo on
  the profile) would sharpen it.

### [S3][cleanup] App Router podcast / speaker pages, /spin, /swipe: page-play port leftovers (2026-09-29)

- **No site-wide screen trail on the App side.** `lib/navigation/lastScreen` is recorded by `legacy/to-port/_app.tsx` on every
  Pages navigation; the App shell records nothing. Only the page play islands (`PlayQueryHost`) record their page, so
  /spin and /swipe close back to the podcast / speaker / nomination page that opened them, else to `/` (the sidebar's
  Spin link, a direct visit). Fix: one `recordScreen` island in `AppShell` (usePathname + useSearchParams).
- **Optimistic new-nomination row.** `BoardVoteGlow` steps and glows existing rows only; a Spin / Swipe vote that starts
  a nomination shows its row after `router.refresh()`, not at once as `V3PodcastPage` / `KOLProfileView` do.
- **Two copies of Spin and Swipe's React parts** (`prototypes/spin|swipe/components/*` for the parked Pages routes,
  `app/_shared/sections/play/` for the App Router) until the Pages routes retire; the pure rules are one copy in `lib/`.
  The pool JSON stays under `prototypes/spin/` (the research scripts write it there) and `lib/spin/` imports it.

### [S3][gap] Page play: Spin and Swipe run from `prototypes/` on production pages (2026-09-28)

The podcast and speaker pages mount `SpinMini`, `SwipeMini`, `scopeLogic` and their loaders
from `prototypes/spin` and `prototypes/swipe` (docs/features/page-play/architecture.md).

- **Imports.** Fix: move the modules to `components/play/` + `lib/` once they settle, as the
  nominate flow did when it graduated.
- **No Spin or Swipe on the nomination page** (review, 2026-09-28): the rail deck of the
  show's other guests was removed, so the page has only the band. Fix: decide what play
  belongs there once the podcast and speaker pages have numbers.
- **The FOMO goal bar is drawn four times.** The goal is one function (`getFOMOMilestone`),
  but the bar itself is inline in `NominationSignForm`, `NominationSignedCard` and
  `CampaignSignForm`, and the Swipe card mirrors it in `swipe.module.css`. Fix: one
  `GoalBar` atom they all render.
- **Spin against Swipe is compared by events only** (`surface` + `variant` on the existing
  spin/swipe events, docs/analytics-events.md), no PostHog experiment. Fix: a flag split once
  there is traffic to divide.

### [S3][gap] Spin's lanes sit beside the category registry because it has no comedy or pop culture (2026-09-21)

Spin groups its pool into seven lanes (sports, comedy, tech, business, culture,
science, politics; `prototypes/spin/research/lanes.ts`). `constants/categories.ts`
cannot say two of them: it has no comedy slug at all, and its Entertainment domain covers
only music and film, not celebrity or internet culture. So a lane is defined once in
`lanes.ts`, mapped onto the registry domains that do exist, and comedy stands on the
research tag alone. That is a second taxonomy next to the canonical one. When a browse
surface needs comedy or pop culture, add them to the registry and derive the lanes from it.

### [S3][gap] Spin's admin-generated pool is one JSON row in app_configs (2026-09-21)

Admin-generated Spin pairings live in the `spin_generated_pool` app_configs row as one
JSON document (capped at 1,500 cards, saved with a compare-and-swap on `updated_at` so
parallel batches merge). No table, no migration, by choice for a first version. It does
not scale past a few thousand cards, cannot be queried, and every /spin render reads the
whole thing (`services/spin/store.ts`, content tier). Move it to a real
table (one row per card, keyed by speaker and show) written by an ops-runner job, and page it.

### [S3][arch] Spin research runs in the Next function (2026-10-15)

What: the hub's Spin pairings round (`services/spin/generate.ts`) calls Claude in process (about three
minutes a round, inside the default 300 s function ceiling under fluid compute) instead of through
ops-runner (CLAUDE.md: LLMs only through ops-runner). Fix: an ops-runner job beside the pool table
above. (Its people lookups no longer GET production `dlogos.xyz/api/v2/profiles/*`: they read
`search.searchSpeakers` in process, the sweep's P3, 2026-10-16.)

### [S3][dx] Spin is production code living under `prototypes/` (2026-09-21)

`/spin` is live, but its Pages-era components sit in `prototypes/spin/components/`, the
same way the production nominate flow still lives in `prototypes/nominate/`. The research
pipeline moved to `services/spin/research/` (2026-10-15, the Admin Hub tool); the build
script `prototypes/spin/research/buildPool.ts` and its tests still sit there over
re-exports. Move the script under `scripts/` and the tests to `services/__tests__/` when the
next substantial Spin change lands. `crowd.ts` also still carries the sample `crowdFor` and
`pledgeCrowdFor` for the pledge step, which is switched off (`PLEDGE_STEP_ENABLED`).

### [S3][cleanup] Fan video upload: Spin uploads, two copies of the path remain (2026-09-21)

Spin's say-why now records through `RecordingControls` (driven by its handle in
`prototypes/spin/components/SpinRecorder.tsx`) and uploads the kept take against the vote's
signature once the vote lands (`useSpinVoting.commit` → `prototypes/nominate/components/voiceUpload.ts`,
event `nomination_video_v1:uploaded`). Still owed:

- `hooks/useNominationVideoUpload` duplicates `voiceUpload.ts` and has no callers; delete it or fold one into the other.
- The nominate voice entry's `VoiceRecordPanel` mounts `RecordingControls` without a ref, and
  `onRecordingReady` only fires from the handle's `useRecording()`, so that panel can open the camera
  but never hand a take up. Found by reading, not browser-verified. Drive it through the handle the way
  `SpinRecorder` does.
- ~~`voiceUpload.ts` lives under `prototypes/nominate/`~~ — moved to `lib/nominate/voiceUpload.ts` (2026-09-29; re-exported from the old path). The `VoiceRecordPanel` defect above is carried by the App Router copy too (`app/(standalone)/nominate/_components/islands/VoiceRecordPanel.tsx` + its copied `RecordingControls.tsx`): fix both.
- End to end on production (Mux, processing, where the clip appears) is untested; staging is the first run.
