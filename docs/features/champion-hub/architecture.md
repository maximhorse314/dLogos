# Nomination page: welcome modal, progress banner + Champion Hub

Status: Active (2026-09-26, Brian's nomination-page feedback round; welcome modal 2026-09-28;
podcast and speaker page welcomes 2026-09-28)

## Design pillars

- **Show the fan where they stand, then the next step.** The banner above the fold says what this
  fan has done here, what happened since they last looked, and one next action.
- **A checkmark is a claim.** An act is "done" only when the page holds a read that proves it
  (signature → vote, signature comment → voice, the viewer's boost total → boost).
  Sharing has no per-fan read, so it is never checked, only offered.
- **A directory, not a second door.** Every act in the Champion Hub calls the handler the page's
  own control for that act already calls (vote, rally, voice, boost, scroll-to-section).
  Shares go through `useShare` (`surface: champion_hub`).
- **Pledging is listed as "Coming soon"** on every page (Brian, 2026-09-26): shown so fans know
  it exists, not clickable, and not counted in "N of M done" (`countableChampionActions`).
- **No follow act (Ankit, 2026-09-29).** Following a nomination stays on the page's own star; the
  Hub lists only acts that move the nomination (6 on a page without the share section).

- **The welcome is for newcomers and shared links, never for fans already in.** It opens on a
  first visit to a nomination in this browser and on every `?ref=` / `utm_*` arrival once per tab
  session; never for a voter, an admin, a link that already opens something (`?engage=`, `?f=`,
  `?from=`, `?auth=`, `?boostpreview=`, `?pledge=`, a `#hash`, a sign-in return that resumes a
  flow), a visitor already clicking, or over another dialog. `?welcome=1` forces the classic
  design and `?welcome=2` the mascot one, for review.
- **Half of visitors see each design, and keep it (Brian, 2026-09-28).** A visitor draws once
  (`welcomeVariantFor`, a fair coin) and the draw is kept in localStorage
  (`dlogos:nom-welcome-variant`, one value for every nomination), so each `welcome_view` counts
  one person under one design. A forced review never writes the draw.
- **Every number in the welcome is one the page already holds.** A count the page does not have is
  not shown (never shown as 0). An empty nomination leads with the viewer's own spot (`#1`).
- **Short on purpose (Brian's review, 2026-09-28).** The pairing, the numbers (votes with a goal
  bar, the viewer's spot with a small "Vote now", questions and topics), the drifting activity
  row, and four acts of one line each (6 to 8 words, test-pinned in `welcomeActs`). No line above
  the title unless an inviter is named, no voter list, no top question, no backers, no other
  nominations, no fine print.
- **Two designs, one model.** `variant` swaps only the hero: "classic" draws the guest and the show
  as two large marks; "mascot" has DJ the Zeitgeist stand behind his deck with two records on it
  (the guest's face on a gold-ringed label, the show's art on a violet plate label, gold chevrons
  between them) and say one line of real numbers (`mascotLine`). The sound rings and records are
  still, there are no waveforms, and the deck has no gradient but the two marks; he nods, his wand
  sparks, the stars twinkle and the chevrons sweep (Brian's reviews). Both events carry `variant`.
- **The badge says Trending or Rising, never how long ago (Brian, 2026-09-28).** `welcomeHeatFor`
  follows the stage: 10 or more votes reads "Trending" (a red flame), 1 to 9 reads "Rising" (a
  yellow arrow), and an unvoted nomination reads "Open nomination".
- **Podcast and speaker pages greet a newcomer too, once per kind (Brian, 2026-09-28).** The
  same modal opens on the first podcast page and the first speaker page a browser opens
  (`pageWelcomeGate`, one localStorage key per kind), shared links included, since these pages
  are browsed in runs. The half the fan picks is a "?": a podcast page reads "Get the guests you
  want on <show>" (a "?" in the gold ring, main button Nominate a guest), a speaker page "Get
  <speaker> on the shows you want" (a "?" in the violet plate, main button Vote for <first
  name>). Never for an admin, a follower of the show or speaker, the speaker themself, or a
  link that already opens something. Same design draw, same `?welcome=1/2`, same events with a
  `page` property.
- **The Champion Hub section is compact (Brian, 2026-09-28).** A modest title, one short line of
  standing, the meter with its goal, the share row, and tiles of one line each (6 to 8 words,
  test-pinned). The act copy is shared, so the modal reads the same.

## Core components

| File | Role |
|------|------|
| `components/nomination/championHubLogic.ts` | Pure rules: which acts the page offers and which are done (`buildChampionActions`, `nextChampionAction`), what happened since a timestamp (`summarizeActivitySince`), per-browser last look (`readLastSeen` / `writeLastSeen`). Tested in `__tests__/championHubLogic.test.ts`. |
| `components/nomination/NominationProgressBanner.tsx` | The strip above the hero. Renders after mount (localStorage + clock), with a same-height box on the server so the hero does not jump. |
| `legacy/pages-router/components/nomination/ChampionHub.tsx` | `ChampionHubCard` (rail, replaced the Rally Toolkit), `ChampionHubModal` (the welcome modal's classic layout, reusing its exported `PairMark` and `ACT_TINTS`: guest and show marks, the numbers, the acts as tiles, and one gold call for `nextChampionAction`) and `ChampionHubSection` (the same acts as tiles on a dark /spin-style panel, rendered directly above Supporters, deliberately not a registry section so it has no nav pill). `trackChampionHubOpen` fires `nominations_v1:champion_hub_open`. |
| `components/nomination/welcome/welcomeLogic.ts` | Pure rules for the landing welcome: `welcomeGate` (who sees it), `welcomeVariantFor` / `readWelcomeVariant` / `storeWelcomeVariant` (which design: forced, kept, or a fresh 50/50 draw), `welcomeSeenKey` / `readSeen` / `markSeen` (localStorage = seen before, sessionStorage = seen this session), `buildWelcome` (stage, inviter line, stats, goal bar, activity chips, acts, the mascot's line), `welcomeHeatFor` (the Trending/Rising badge), `welcomeActs`. Tested in `welcome/__tests__/welcomeLogic.test.ts`. |
| `components/nomination/welcome/WelcomeModal.tsx` | The one shell every welcome renders: the dark /spin-style modal (bottom sheet on mobile), the pairing (a `null` person or show draws a "?"), counted-up stats (`useCountUp.ts`; goal bar under the votes, a small "Vote now" in the spot tile), the drifting activity row (`welcome.module.css`; `marqueeLoop` repeats the chips until one copy fills the modal, so the loop never shows its end), "Here's how you can make an impact" with one-line acts, and a centred "Look around first" as the only footer control (the acts carry the main action; the gold footer CTA was cut 2026-09-29). Closes before it acts, like the Hub. Its events live in `welcomeAnalytics.ts` (`trackWelcomeView` / `trackWelcomeAction` fire `nominations_v1:welcome_view` / `nominations_v1:welcome_action`, with `page`). |
| `components/nomination/welcome/NominationWelcomeModal.tsx` + `PageWelcomeModals.tsx` | Thin adapters over the shell: the nomination's title, marks and handlers (vote, ask, voice, share); `PodcastWelcomeModal` (nominate, board, ask, share) and `SpeakerWelcomeModal` (vote, board, ask, share). Each page loads its adapter on demand (`next/dynamic`). |
| `components/nomination/welcome/pageWelcomeLogic.ts` + `usePageWelcome.ts` | The podcast and speaker welcome: `pageWelcomeGate` (once per kind, `PAGE_WELCOME_SEEN_KEY`), `buildPodcastWelcome` / `buildSpeakerWelcome` (copy, tiles and acts from the page's own counts; an unknown count is left out). `usePageWelcome` snapshots the landing URL, waits 900ms after the page is `ready`, and decides once. Tested in `welcome/__tests__/pageWelcomeLogic.test.ts` + `usePageWelcome.test.tsx`. |
| `components/nomination/welcome/MascotStage.tsx` + `welcomeMarks.tsx` | The mascot design's hero: DJ the Zeitgeist (`public/images/mascot/dj-zeitgeist.webp`, 480x377, transparent), his speech bubble, still sound rings, and his deck with the guest's record and the show's record; his motion (nod, wand spark, twinkle, chevrons) stops under reduced motion. `welcomeMarks.tsx` holds the faces and marks both designs draw. |
| `legacy/pages-router/api/v2/podcasts/[id]/nominations/[xHandle]/inviter.ts` + `hooks/queries/useNominationInviter.ts` | "Maya invited you": resolves a `?ref=` invite code to the signer's display first name and photo, only for a signer whose name is public (request-scoped client under RLS, plus an explicit `is_public` filter). CDN-cached 5 min. |
| `legacy/pages-router/components/podcast/v3/V3PodcastPage.tsx` + `legacy/pages-router/components/profile/KOLProfileView.tsx` | Call `usePageWelcome` once their follow state and counts have loaded (the podcast page waits for its own count fetches because the SSR hero stats read 0 when a stat is hidden; the speaker page waits for its stats, activity and topic campaigns), build the model, and pass the handlers their own buttons use. The speaker chips are built from vote rows with their raw timestamps (the hero feed's rows carry display dates). |
| `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx` | Owns the one `championHubOpen` state, builds `championActionInput` / `championHubData`, and passes the existing handlers. Also the welcome gate: snapshots the landing URL, waits `WELCOME_SETTLE_MS` (900ms) after auth resolves so a returning voter's signature can land, decides once, waits up to `WELCOME_INVITER_WAIT_MS` (1.2s) for the inviter, and hands the modal the Hub's handlers. |
| App Router (`app/(app)/podcasts/[slug]/guests/[xHandle]/`) | The same rules and copy: `lib/nomination/championHubLogic.ts` and `lib/welcome/{welcomeLogic,welcomeAnalytics}.ts` (the `components/nomination/**` paths re-export them); `_lib/championHub.ts` builds one `ChampionHubData` per request; `_components/champion/*` (rail card, section: server markup), `islands/dialogs/ChampionHubDialog` (the modal, in the welcome's classic layout; `PairMark` and `ACT_TINTS` live in the shared `welcomeMarks.tsx`), `islands/ProgressBanner`, `islands/WelcomeHost` (the gate) over the shared shell `app/_shared/welcome/` (`WelcomeModal`, `NominationWelcomeModal`, `PageWelcomeModals`, mascot, marks). The vote card's supporters list is `rail/VoteCardSupporters.tsx` (server rows, the order a `data-swap-select` swap) with the rotation in `islands/SupportersRotator`. See [nomination-app-router.md](../../routes/nomination.md). |

```mermaid
flowchart TD
  Land["Landing: URL snapshot, seen flags,<br/>hasSigned, isAdmin, pending flow"] --> Gate["welcomeGate"]
  Gate -- "first_visit / ref / utm / forced" --> Variant["welcomeVariantFor<br/>forced by ?welcome=1/2, else the kept<br/>or a fresh 50/50 draw (localStorage)"]
  Variant --> Welcome["NominationWelcomeModal<br/>(classic marks or DJ the Zeitgeist)"]
  PageLand["Podcast / speaker page ready:<br/>follow state, counts, landing URL"] --> PageGate["usePageWelcome + pageWelcomeGate<br/>(once per kind)"]
  PageGate --> Variant
  Variant --> PageWelcome["Podcast/SpeakerWelcomeModal<br/>(the fan's pick drawn as ?)"]
  Welcome --> Shell["WelcomeModal shell"]
  PageWelcome --> Shell
  Ref["?ref= code"] --> Inviter["GET .../inviter (public names only)"] --> Welcome
  Welcome -- "close, then act" --> Handlers
  Page["Nomination page state<br/>signature, signerStats, boost summary,<br/>favorites, section visibility, activity feed"] --> Input["championActionInput"]
  Input --> Logic["championHubLogic.ts"]
  Logic --> Banner["NominationProgressBanner<br/>(done chips, since-last-look, next step)"]
  Logic --> Card["ChampionHubCard (rail)"]
  Banner -- "More ways to help" --> Modal["ChampionHubModal"]
  Card -- "Open Champion Hub" --> Modal
  Modal -- "close, then act" --> Handlers["Page handlers: engageQuickVote, handleShare,<br/>openAddYourVoice, handleOpenBoost,<br/>scrollToSection, toggleNomFavorite"]
  Modal -- "copy / X / Reddit" --> Share["useShare (share_v1:*, nomination_shares)"]
```

**Airy styling ported from the prototype (2026-09-26):** the vote card's surface and padding are
two constants (`VOTE_CARD_SURFACE`, `VOTE_CARD_PADDING` in `NominationSignedCard.tsx`, both card
states; the shadow shows in dark too). The shadow reaches 28px past each side and 56px below, and
the desktop rail scrolls, so it clips at its padding box: the rail carries `-mx-8 pl-8 pr-9` and 1px
at the top (the card does not move) plus `space-y-14`. Without that room the lift was cut to a hard
edge (2026-09-28). `RecentVotesList.tsx` in the card is also the rail's supporters list
(2026-09-28): the sort select sits in its header (Recent / Top boosters / Top backers, the last only
with pledging on), the title follows it, and the rows are the page's `buildSupporterRows` output
(public only, max 6; the line under a name is the voter number or the boosted / pledged amount).
Three show; every 1.2s the list moves up one row on a timer (translate only, fixed row height,
stable DOM order, no aria-live), holding under the pointer or focus, never under reduced motion or
at three rows or fewer; a new sort starts at the top. The rail's separate Supporters box is gone.
"See all" scrolls to Supporters. Updates render as a timeline (`NominationUpdatesSection.tsx`).
Topics & Questions take `variant="airy"` on the nomination page only (segmented tabs, numbered
rows, upvote pill); the podcast pages keep the default card list.

The vote goal everywhere in the Hub and banner is the sign card's own `getFOMOMilestone(count)`, so
the page names one next milestone.

## Trade-offs

- **Last look is per browser** (localStorage key `dlogos:nomination-last-seen:<podcastId>:<nominee>`,
  `{previous, current}` so reloads within 30 min keep the same baseline). No table, but it does not
  follow the fan across devices.
- **Counts come from the activity feed page**, not the full history. When every row in the page is
  newer than the last look, the banner says "and more" instead of a number it does not hold.
- **The modal closes before it acts.** A Radix dialog's focus trap and scroll lock fight the next
  takeover or scroll, so each act runs after the 200ms exit animation, and the dialog does not
  return focus to its trigger (that focus() cancels a smooth scroll already under way).

- **The welcome decides once, a beat after landing.** Waiting 900ms after auth resolves is what
  keeps a returning voter from being greeted as a newcomer (their signature may arrive from
  localStorage or a client check); a signature that lands later still closes it. A visitor who
  has already clicked or typed by then is left alone.
- **Seen is per browser too.** A first-visit welcome does not follow a fan across devices, and a
  shared link reopens it once per tab session by design.
- **The badge reads votes, not recency.** A nomination with 10+ votes reads "Trending" even after
  a quiet week; the old "Last activity 8d ago" pill was more exact and less inviting.
- **Once per kind, not per page.** A newcomer browsing five shows sees the welcome on the first
  one only, so the modal explains the page type rather than each show; a fan who meets their
  first podcast page through a shared link gets it there.
- **The mascot is a hero swap, not a second modal.** Keeping one model and one body means the two
  designs cannot drift on numbers, acts or rules; the cost is that a mascot idea that needs a
  different body (say, a different act list) has to earn its place in both.

## Feedback & improvements

- DJ the Zeitgeist's art is cut from the poster (a Vision subject-lift) at 480px. A transparent
  master from design would be sharper; swap the file and measure `WAND_TIP` again
  (`docs/tech-debt.md`, 2026-09-28).
- The two designs run half and half; break `welcome_view` / `welcome_action` down by `variant` in
  PostHog to choose one. The draw is per browser, so one person on two devices can see both.

- The nomination page still runs its own inline gate (it also waits for the viewer's signature
  and the inviter). Moving it onto `usePageWelcome` would leave one timing path for all three
  pages (`docs/tech-debt.md`, 2026-09-28).
- A per-fan share read (`nomination_shares` by sharer) would let the Hub check off sharing. See
  `docs/tech-debt.md` (2026-09-26).
- A server-side last-seen (per profile) would make "since you last looked" work across devices.
