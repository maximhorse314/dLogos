# Fan Home "Launchpad" — prototype redesign

**Date:** 2026-08-05 · **Owner:** Ankit · **Status:** Prototype (route `/prototypes/fan-home-dashboard`)
**Supersedes** the 2025-11 fan-home-dashboard prototype (which shipped as the signed-in `/` from 2025-11-20 to 2026-03-03, commit `d36b178ac` removed it).

## Premise

The fan home is a **launchpad back into the user's nominations**. Its core object is the
campaign the fan backs, and its core mechanic is the **engagement checklist**: for each
nomination — voted, commented, suggested a topic, shared — with the unfinished steps
rendered as the next actions. **Pledging is excluded** (not live yet, Ankit's call
2026-08-05) and **boosting was removed from the checklist** on 2026-08-09 (see Revisions).

Visual language: the **delphi register** — `components/explore-delphi/explore.module.css`,
imported the way `components/browse-delphi` imports it, with `.root` on the page wrapper.
That is the d11 ruling: host-studio-4's skin survives on Host Studio and nowhere else.
Shapes /explore does not carry (identity band, panels, checklist dots, table) live in
`prototypes/fan-home/components/fanHome.module.css`, which reads **only delphi tokens**, so
it adds geometry and never colour. No delphi CSS is forked or edited.

Data: **the signed-in fan's own**, assembled from endpoints that already ship — no new API
route, no new RPC, no migration (Ankit's constraint, 2026-08-09). Signed out, or signed in
with nothing backed, the page falls back to the seeded sample and *says so* on the page.

## Sections (top → bottom)

1. **Masthead** — `hs4-band` + the dome swoops (recreated inline, fixed gradient id per g19).
   Eyebrow-rule "Your dashboard", `hs4-h-page` greeting (mount-gated — see the defects
   section), tagline stating the state of play. Right: a 3x2 engagement grid — Votes /
   Comments / Shares / Questions / Topics / Pledges ("Soon", because pledging is not live).
   Each cell opens a drill-down modal listing the fan's actual votes, comment quotes,
   shares, questions and topics, every row linking into its nomination. The four
   checklist-backed counts are **derived** from the same rows the board renders, so the
   rail and the board cannot disagree.
2. **Next actions** — rows derived by pure logic from the same checklist gaps + unread
   episodes: "Say why it matters" (vote without comment), "Boost Y", "2 new breakdowns in
   your watchlist". Each row links to the step's own control (`stepHref`), and each can be
   dismissed with an X; a "Dismissed (N)" toggle in the panel header brings them back.
   Dismissal is view state, never a write. Paired side by side with **Updates on your
   campaigns** — activity other fans are creating on the nominations this fan backs
   (fictional actor names; a unified "activity on what I back" feed is `NEEDS-ENDPOINT`).
3. **Your nominations** (the heart) — a card grid on **`/explore`'s card anatomy**
   (`components/explore-delphi/NominationGridCard`) wearing hs4 tokens: centred stack —
   marks pair (gold-ringed guest, blinker arrow, violet-bordered show plate) / name /
   "on <Show>" in violet ink / hairline / count row. The only additions this page earns are
   the **step tracker** (five dots, gold = done, violet = next, each a tooltip naming its
   action) and a full-width primary CTA carrying the NEXT unfinished step's verb, over a
   "View nomination →" secondary. No meter, no status chip, no mono micro-labels — those
   read as noise on a card whose job is one next move; the meter and goal caption live in
   the table view instead. No whole-card overlay link (rejected on delphi, j461).
   Backing APIs per step:
   voted `batch-vote-status`, commented `votes.comment`, topic `useTopicEngagement` map,
   shared `nomination-shares/count?sharer_id&podcast_id&x_handle`, boosted `NEEDS-ENDPOINT`
   (no per-user boosts list; client `lib/nomination/localBoost.ts` is today's only signal).
4. **Your episodes** — the payoff shelf. One gold-chip "IT HAPPENED" card (delivered
   conversation; the nomination→episode link exists in DB as `episodes.campaign_guest_profile_id`
   but is server-only — `NEEDS-ENDPOINT`), then watchlist/favorite rows with breakdown chips
   ("14 takeaways · fact-checked") linking to episode pages. Backing: `episode-activity`,
   `my-watchlist`, `episodes-rss?processed=1` (all real).
5. **Suggested for you** — a carousel of seven real prod nominations on the same card
   anatomy, with prev/next arrows. No reason kicker on the cards (it was a line of mono
   shouting above every face); the ranking source stays on the data as `reason` because
   that is what the recommender returns. Backing: `useRecommendedNominations` (PR #1952,
   on develop) + hottest top-up.

Cut deliberately: community ticker, leaderboards, Wrapped card, topics section (Ankit: keep tight).

## Files

- `prototypes/fan-home/components/` — `types.ts`, `data.ts` (the seeded sample),
  `fanLogic.ts` (pure: checklist derivation, next-actions, status, formatting),
  `fanDataLogic.ts` (pure: turning the live endpoints into the view model) + tests for both,
  `useFanHomeData.ts` (all the I/O), `fanHome.module.css` (the shapes /explore lacks, in
  delphi tokens), `Masthead.tsx`, `NextActions.tsx`, `UpdatesPanel.tsx`, `CampaignBoard.tsx`,
  `StatModal.tsx`, `EpisodesShelf.tsx`, `SuggestionsBand.tsx`, `EmptyState.tsx`,
  `portalTokens.module.css` (delphi tokens re-fed to the portalled modal), `index.ts`.
- Marks come from `components/explore-delphi/Marks` — this prototype no longer has its own.
- `lib/queryKeys.ts` — `fanHomeKeys` (podcast boards, my activity, campaign updates).
- `pages/prototypes/fan-home-dashboard.tsx` — a thin composition; the view wears
  `explore.module.css`'s `.root`.
- `components/LeftSidebar.tsx` — new preview-gated "Activity" nav item using the lucide
  `Activity` pulse icon (Ankit's reference image), linking to this route.

## Rules

House primitives only (`explore-delphi` marks and cards, `BlinkerArrow`,
`HexagonVoterAvatar`); every external image through `getProxiedImageUrl`; slug-first hrefs
into real pages; **no writes** — every action links out to the control that performs it; no
pledge vocabulary anywhere; and no figure on the page that an endpoint cannot answer.

Gates: tsc 0 repo-wide, eslint 0, jest on `fanLogic` + `fanDataLogic`, browser pass in dark
+ light + 390px + the empty state. The browser suite (`verify-fan-home.js`, parameterised by
`VERIFY_BASE`) asserts zero pageerrors and that the h1 is not Next's error boundary — both
of which are **unfailable against `next dev`** and only mean something pointed at a
production build or the deployed URL, which is exactly how the two defects below escaped.

## Live data map (2026-08-09)

| Surface | Endpoint | Note |
| --- | --- | --- |
| Campaigns | `/api/v2/nominations/favorites/[userId]` | every vote auto-favorites, so this IS "what I back" |
| Vote counts | `/api/v2/podcasts/[id]/nominations?days=7` | one call per DISTINCT podcast; keyed by `nominee_profile_id`, so X-less nominees resolve |
| Checklist | `/api/v2/profiles/[username]/activity` | `get_user_activity_feed`; vote / share / topic-creation / topic-comment rows carry podcast + nominee |
| Updates | `/api/v2/activity?limit=100` | global feed, filtered client-side to the fan's campaigns |
| Episodes | `/api/v2/episodes/my-watchlist` | |
| Suggestions | `/api/v2/nominations/recommended` | personalised off the shows the fan already backs |

Derivation lives in `fanDataLogic.ts` (pure, unit-tested); I/O in `useFanHomeData.ts`.

### Still missing, and what the page does instead

1. **Per-user boost list** (`nomination_boosts` is only queryable per podcast). → the
   `boosted` step was **removed**: a step rendering undone for someone who has boosted is a
   false statement about them, which is worse than an absent step.
2. **Nomination → published episode.** → `delivered` is null for a real account; the
   "it happened" card renders only for the sample, tagged as a sample.
3. **`creator_id` filter on `/api/v2/topics`.** → the Questions stat cell is omitted
   entirely for a real fan rather than showing an unbacked figure.
4. **Per-nomination weekly delta.** → `votesThisWeek` is optional; the table's "This week"
   column only exists when at least one row reports one.
5. **`get_user_activity_feed` pages at a hardcoded 10 rows and keys nominees by
   `x_handle`.** → when the feed is truncated and a campaign did not match, its steps are
   marked `stepsKnown: false`: the card shows no checklist, the campaign is kept out of the
   next-actions band, and it contributes nothing to the masthead rail. Unknown is never
   rendered as not-done. Five pages (50 actions) are read before giving up.


## Revisions

**Round 6 (2026-08-09) — delphi reskin + live data.** Two changes in one pass.

*Skin.* hs4 out, delphi in (d11). `FanHomeView` now wears
`components/explore-delphi/explore.module.css`'s `.root`; campaign and suggestion cards use
its `nomCard` anatomy and `Marks` directly, the view toggle is its `sortSeg` segment rather
than host-studio-4's `ViewToggle`, and the section chrome is its `sectionHeadRow` /
`sectionTitle`. `GoldMark.tsx` and `ShowMark.tsx` were **deleted** in favour of
`explore-delphi/Marks`; `footerBridge.module.css` was **deleted** because the delphi root
already declares every landing token the Footer reads. `portalTokens.module.css` survives,
repointed to delphi values, because the stat modal portals outside `.root` (g106).

*Data.* The page reads the signed-in fan's own data (see the live data map above). All
components now take their rows as props; nothing imports `data.ts` except the hook and the
stat modal's sample-only questions list.

*Product change, called out because it is one:* the checklist went from five steps to four.
Boosting is gone from it until a per-user boost read exists.

Gates: tsc 0 repo-wide, eslint 0, jest 35/35 across `fanLogic` + the new `fanDataLogic`
suite, 32/32 browser checks at 1440 light + dark, 390 mobile, and the empty state. The
`stepsKnown` invariant is mutation-tested (forcing it true kills 2 tests).


**Round 5 (2026-08-05).** The campaign card was carrying a milestone meter, a
status chip and mono micro-labels on top of the checklist — "too much noise".
It now follows `/explore`'s card anatomy verbatim
(`components/explore-delphi/NominationGridCard`): marks pair with the blinker
arrow, name, show line, hairline, count. The meter, the chips and the goal
caption moved to the table view, which is where a fan scanning numbers wants
them. Section reads "Your nominations". Next actions gained a dismissed
drawer (top-right of the panel) so nothing cleared is lost, and each row deep
links to the step's own control via `stepHref` — `?f=shape` for a topic,
`?f=supporters` for a comment, the bare page for vote/share/boost, whose
controls are in the hero and the rail. The table's next action is a
design-system primary `Button`. Suggestions became a carousel over seven real
prod nominations, with the per-card reason kicker removed.

## Two production-only defects this prototype shipped, and the gates added

Both were invisible to a dev-server pass and to a `curl` content-check of the
deployed HTML, and both took the page to Next's error boundary for every
visitor:

1. **Minifier scope bug** (fixed `31e18d391`). `engagementTotals` counted
   through a helper closing over its `campaigns` parameter; `next build`
   inlined the helper, renamed the parameter, and substituted the new name
   into only the first copy. Rewritten as a plain loop. Never write
   `const helper = (x) => <param>.something(...)` called more than once.
2. **Build-time greeting** (fixed `c5f9e94a7`). The route is statically
   prerendered, so `timeOfDay()` during render baked the build machine's hour
   into the HTML. Gated on mount. Note a *local* production build cannot
   reproduce this — build and browser share a clock; the proof is the absence
   of a time word in the emitted HTML.

The verification suite (`scratchpad/verify-fan-home.js`) is parameterized by
`VERIFY_BASE` and asserts no client-side exception and that the page is not
Next's error page. Those assertions cannot fail on a dev server, so they only
earn their keep pointed at `next build` + `next start` or the deployed URL —
which is the gap that let both defects ship.
