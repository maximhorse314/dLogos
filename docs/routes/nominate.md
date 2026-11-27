# /nominate

_The nominate flow: one App Router route per step._

## Architecture

**Status: Architecture v2 (PR 13).** Every step is its own route under `/nominate`, each a static
shell (`◐`) whose query-string state (the pair, the entry, the rails) streams into holes. Callers
build links with `nominateFlowHref`, a vote with the pair's pledge offer so it links the step the
flow opens ("Callers link the step", below); the Pages flow (`legacy/pages-router/pages/nominate.tsx`, the modal
`legacy/pages-router/components/nominate/NominateModal.tsx`) is parked and keeps its own copies.

| Step | Route | Class (`routes.ts`) | Tier of its reads |
|---|---|---|---|
| Vote (the picker) | `/nominate` | `flow`, no link prefetch; the root prefetches the bare shell | the picker with nothing picked: deploy (built at deploy, the same for every URL) · the URL's own pair, in per-request holes streamed into the built picker: its marks: entity · its count and faces, its pledge offer: live · applied in the browser through Server Actions: another rail state: deploy (rankings) or content (search) · a later pick not on screen: entity · its pair's count and faces, its pledge offer: live |
| Shape | `/nominate/comment` | `flow`, `next-step`; the root prefetches the bare shell | the pair: entity · the fan's existing vote: `?sig=` (live) or the viewer part |
| Shape after money | `/nominate/backing-comment` | `flow`, `next-step` | as Shape · "Your pledge / boost is recorded": the fan's own confirmed `?pl=` / paid `?bo=`, in the viewer part (live) · under the pair chip, the recap row ("You pledged $25 · <cause>", `PledgeRecap`): the same `?pl=`, confirmed, read with `loadConfirmedPledge`; a fixed one-line row the skeleton keeps too, empty otherwise |
| Pledge | `/nominate/pledge` | `flow`, `next-step`; the root prefetches the bare shell | the form: a static frame, built at deploy (`frames/PledgeFrame.tsx`) · board totals, ladder, beneficiaries: live, published once to the form (`pledgeData`) · recent backers: live, a hole · the signed-in fan and their vote: the viewer part, who they are only (`PublishPledgeViewer`) |
| Boost | `/nominate/boost` | `flow`, `next-step` | boost totals: live · the signed-in fan and their vote: the viewer part |
| Rally | `/nominate/rally` | `flow`, `next-step`; the root prefetches the bare shell | count: live · catalysts, share cards: content · money: the fan's own confirmed row, in the viewer part · the fan's vote: `?sig=` or the viewer part |
| Done | `/nominate/done` | `flow`, `next-step` | its frame: static (built at deploy) · the pair: entity · next-up deck: content · "Vote recorded": `?sig=` or the viewer part |

### Design pillars

1. **One route per step, the URL is the state.** `_lib/state.ts` owns the step ↔ route map
   (`STEP_ROUTES`) and every href (`flowHref`, `restartHref`, `exitHref`, `nominateFlowHref`).
   Slugs only, never ids or handles. A step change is a navigation and a history entry; a
   reload lands where the fan was. An old `/nominate?step=X…` link lands on X's route with the
   same query (`legacyStepHref`).
2. **Shell first, the frame and the rail in the layout.** `layout.tsx` holds what every step
   shares, mounted once across steps: the frame (`s.root`), `ArtWatcher` and the rail
   (`FlowRail`); it reads no request data on the server. `ArtWatcher` marks each image's verdict
   as one attribute on its skeleton (`data-art-state="loaded" | "failed"`, CSS does the rest; the
   initials are in the server's HTML) and starts after `load` + idle: it runs before the step's
   islands hydrate, and the text it used to write into a rail tile failed hydration (React #418 on
   testnet in 4 of 6 visits, where dead avatars 404; locally 6 of 6 with the images failing, 0
   after). A step page is sync and reads nothing:
   its frame is the static HTML (pillar 10) and its holes read the query. They await
   `resolveFlow(route, query)` (React `cache()`, one per request), which resolves the pair, the
   server's pledge offer (C1) and the step the state belongs on; a URL that belongs elsewhere is
   sent there by `router.replace` (`GoToStep`, from the step's facts hole).
   **The picker is the exception: built at deploy, the URL applied in the browser.** One
   `"use cache"` + `deploy` component, `BuiltPicker` (`VoteStep.tsx`, also the landing hero's with
   `hero`), renders the picker with nothing picked (both rails, the teaser, their image URLs) into
   the static shell, so every `/nominate` URL paints it whole from the CDN. It never re-renders on
   the server for the URL: `PickerStage` applies the URL's state over it once hydrated (the query
   from `useSearchParams` in a no-space boundary, `UrlSync`).
   **The URL's own pair streams with the page** (2026-10-22): `BuiltPicker` takes `slots`, JSX it
   passes through untouched (no part of its cache entry, `use cache` "Interleaving"), and the page
   fills them with small per-request holes (`PickerHoles.tsx`): each named socket's mark (its image
   over the socket's box, its name in the name line) and the made pair's voter line, in their final
   places, each a no-space boundary in the static shell (a URL naming nothing draws nothing), then
   the element's own pulse once the URL names it, then the element. CSS makes a socket holding a
   hole's mark read as filled (`:has([data-socket-mark])`, at `.socketFilled`'s weight). The holes
   share one answer per request (`pickerPairOf`, the action's too, over `resolveFlow`, which the
   rail's facts already resolve), and hand it to the picker's reads (`PickerAnswer` →
   `PublishPickerAnswer` → `pickerReads.seed`, under the keys the picker asks by), so no Server
   Action runs for the URL's pair. `PickerStage` shows the slots for that pair (`slotKey`) and
   draws the sockets and the voter line itself from the fan's next pick, clear, Shuffle or drag
   on; if the holes could not answer, it asks as below. The landing hero (static `○`) has no slots.
   A later pick whose speaker or show is on screen fills its socket from that tile; one that is
   not (a search result) gets its mark while the socket pulses; the made pair's count and faces,
   its pledge offer and the layout rail's facts come from `loadPickerPair` (live) while the voter
   line pulses. A pair asks only `loadPickerPair`, whose answer carries both marks (one round trip);
   one side asks `loadPickerMarks` (entity tier); another tab, category, search or page is `loadPickerRail`
   while the rail body pulses (a further page keeps the pages on screen with "Loading more").
   The calls are in `_lib/pickerActions.ts`, each keyed by its inputs in `islands/pickerReads.ts`
   (made once, outside render; Back shows them again with no request; the pair's live part is read
   again on the next visit). A pick is `history.pushState` (Next's router follows it: the rail and
   Back see it), list state `replaceState`; neither renders on the server. Per request the page
   publishes the rail's facts, streams the URL's own pair (above) and sends a URL that belongs on
   another step there (`PickerRedirect`: a legacy `?step=`, a locked entry). The picker publishes its own picks'
   facts to the rail (`PublishFlowRail`, `islands/flowRailSlots.tsx`). Teaser hrefs carry the URL's
   `back` / `auth` (`withPassThrough`); each teaser pair is built with both of its Vote now hrefs
   (Pledge, Shape) and the page's offers pick one (`TeaserOffers`, a no-space hole beside the picker;
   the Vote now pends until then), as the made pair's Vote now pends until its answer.
3. **The rail reads the URL.** `FlowRail` (client) draws the rail from `usePathname` +
   `useSearchParams` through `_lib/state.ts` (`parseFlowUrl`, `railKey`, `railModel`, `flowHref`,
   `restartHref`, `exitHref`). The one thing the URL cannot say, the entry the pair can honour
   (`resolveEntry` over the pair's rows and the pledge offer), the step publishes beside its hole
   (`RailFacts` → `PublishFlowRail`, one context in the layout) under the URL's `railKey` (the
   asked entry and the pair). The rail reads it with `use()` inside a `<Suspense>` keyed on
   `railKey`, with the top bar's skeleton: the first step streams the rail with its model
   (server-rendered, as before); every later step of the same entry and pair redraws it at once;
   a new pair (the picker) shows the skeleton until its step publishes. Every step publishes, a
   redirecting one too; a failed model publishes null and the rail keeps its skeleton.
4. **The viewer in the browser, hint-gated.** No step renders the session. The parts that
   differ for a signed-in fan (the Favorites tab, the vote a comment attaches to, Rally's and
   Done's "you have voted", Pledge's and Boost's "pledging as" and whether their vote exists) are `ViewerSwap`s over `loadNominateViewerPart`: the hint-gated
   shell viewer asks once signed in; while the hint says signed in the part shows its
   skeleton, never the signed-out version.
5. **Writes are Server Actions over services.** `castVoteAction` (the vote with its words, a
   web pick minted on the server), `saveVoteCommentAction` (words on an existing vote),
   `searchWebPeopleAction`. Identity from the verified cookie, the routes' own rate limits,
   captured on the server (`withCapture`). The vote shows at once (`useOptimistic`: the
   "Vote recorded" beat plays while the action runs and rolls back with its message).
   **The money steps' calls are Server Actions too** (`_lib/moneyActions.ts` over
   `services/pledges` and `services/boosts`, the pledge engine on Drizzle, services.md §7):
   prepare, consent and the verdict look for a pledge, each with the fan's Supabase
   access token verified on the server (`requireFan`, never the identity cookie; prepare and
   consent ask only once the saving gate is open); checkout and status for a boost; each on
   `guard` + `callService`, rate-limited on its route's per-show key once the pair resolves, its
   events captured in `effects` (a refusal's `error_code` is its registry code, `lib/errors/pledging.ts`);
   `castBackingVoteAction` for the vote a pledge or boost stands on (shown at once, rolled
   back with its message). The order of the pledge calls stays with
   `lib/pledging/commitPledge.ts`. Money is never optimistic: the celebration waits for the
   server's row.
   **Rally's + adds someone to tag** (BLD-2573): the + across from "Tag key catalysts" takes an X
   handle. It is decided on the server (CLAUDE.md §3 rule 19): Rally's signed-in viewer part
   (`loadNominateViewerPart("rally")` → `rallyData` in `frames/rallyData.tsx`) puts `AddCatalystGate` in the step's data, which
   asks `podcastRole` for the viewer and streams the button in (`<Suspense fallback={null}>`, its own
   chunk) for a role in `CATALYST_ADDERS`, else nothing; signed-out visitors and the static shell get
   nothing, and nothing moves (the + sits beside the label). `addCatalystAction` gates with the same
   list in `guard`'s `role` (the caller's Supabase token) and runs `services/catalysts`
   `addCatalystByHandle`, a variant of the catalysts core (`addCatalysts`) that checks the handle
   with X. The step's optimistic add reaches the button through `CatalystAddContext`: the pill shows
   at once, first in the row and tagged (`useOptimistic`), and rolls back with the server's sentence;
   others see it within 5 minutes. A pill the add put on the list (not someone already there) carries
   a × for the rest of the visit: `removeAddedCatalystAction` (same `role`) runs `removeAddedCatalyst`,
   which removes only the caller's own plain add (never an invite or a champion: the Admin Hub's),
   optimistic with rollback. Meant to be public; for now staff, the show's `podcast_managers` and its
   `podcast_hosts` (the engineer's call, 2026-10-21). Captured as `catalyst_v1:added` / `catalyst_v1:removed`.
6. **Reads through Drizzle services** (`_lib/data.ts`). The money steps read through the pledge
   services (`_lib/pledgeReads.ts`): board totals, the show's ladder, recent backers and the
   nomination's beneficiaries, all per request with the step (the beneficiary is no longer a
   browser fetch), each after `connection()` so Next's runtime prerender never starts them. The
   pledge offer's three facts (whether the nomination takes pledges: its own
   `podcast_nomination_metadata.pledge_enabled`, else the show's `page_config.pledge_enabled`, else
   the global `pledge_enabled_by_default`, `lib/pledging/pledgeSwitch.ts`; the pair's beneficiary;
   `pledge_saving_enabled`) are read by the URL's slugs at the content tier, started beside the speaker and show reads
   (`loadJourneyPledgeOffer` over the shared `readPledgeOffers`, `app/_shared/lib/pledgeOffers.ts`: one
   statement for any number of pairs, `services/pledges` `findPledgeOfferFactsBySlugs`, the one the
   links into the flow read too); the money actions check every gate again. Every server-side
   supabase-js read has a 3 s deadline (`services/backendAuthService.ts`) and lands in its
   loader's empty state when cut.
7. **Only the main controls load with a step.** The recorder, the sign-in dialog, the "Vote
   recorded" beat, sonner and the picker's category menu load on intent, behind skeletons. Every
   lazy part a frame draws has a `loading` that is its own no-data render (a pulse, or nothing), so
   a client navigation into the step commits without waiting for its chunk: without one,
   `next/dynamic` adds no Suspense boundary and the tap waits for the chunk under the bar (Rally's
   amount choice did, 2026-10-22). The picker's stage is the whole frame, so its chunk loads with the
   root's `/nominate` shell instead (`warm: "picker"`, `ROOT_SHELL_PREFETCH`).
8. **Each step prefetches the page the fan goes to next** (2026-10-22, the engineer's decision; from
   2026-10-21 to then nothing in the flow prefetched, and a tap into or inside the flow waited on a
   server round trip under the bar: a soft navigation without the route's shell asks the server
   function, not the CDN). Two layers. **The root** prefetches the bare shells of `/nominate`,
   `/comment`, `/pledge`, `/rally` and `/boost` (`ROOT_SHELL_PREFETCH`): CDN hits, reused by every
   `?…` link, so the first tap into the flow commits its frame at once. The router loads each listed
   shell's client JS with it, at idle on every first visit, so a step's on-use code (Pledge's and
   Boost's Stripe) stays behind `next/dynamic`, out of the shell, and the browser auth client loads
   on use (`loadFrontendAuth`). **Inside a step**, once its data is
   published and the exact next URL is known, the step prefetches that page whole
   (`useNextStepPrefetch`, `PrefetchKind.FULL`, on idle, once per href): its holes are rendered with
   their data, so the tap commits the finished page from the router's cache. Which page: the
   picker's Vote now (Pledge or Shape, as the link goes) once the pair's answer is in, not while a
   tile flies or a shuffle deals, not on the landing hero; Shape → Rally with the vote's `?sig=`
   (a new vote: while its beat plays; words on an existing vote: at once); Shape after money →
   Rally; Pledge → the journey's Skip for now (Shape), and once the provider confirms, the next step
   with `?pl=` (during the celebration); Boost → Shape after money with `?bo=` once the row reads
   paid; Rally → Done. Only navigations: no Server Action and no money call runs ahead, and no
   money id is known before its confirmation. Links to a step never prefetch (`prefetch={false}`
   on Vote now; routes classified `next-step`, `nextStepPrefetchable`), and an exit out of the flow
   (`back=`) stays off.
9. **Shape opens on video.** Both Shape routes (`/comment`, `/backing-comment`) open on "Record a
   video" for every entry, as `main`'s `/nominate` does; the camera starts only on the fan's press.
   Decided 2026-10-07 (pledge-flow design D7/C2, commit `80246c4ca`); the parked Pages flow
   (`prototypes/nominate`) still opens on "Write a comment". The static frame opens on it, so no
   entry can ask for the comment box (no URL did: `parseFlowUrl` reads only `view=record`).
   Pinned by `__tests__/CommentStep.defaultTab.test.tsx`.
10. **Card steps: a static frame with data holes** (2026-10-21, every card step). A converted step's page
   is `FramedStepPage` (`StepPage.tsx`) over the step's frame (`_components/frames/<Step>Frame.tsx`):
   the wrapper, cards, static copy, tab and button rows and inputs are in the static shell, built at
   deploy. Only what names or counts data is a hole (`Hole`, `StepPairChip`), each over a pulse in
   the element's own place and size (`TextBone`, `ImagePulse`, `PairChipPulse`; `pulses.tsx`), all
   reading the one request-cached model (`resolveFlow`, `stepOwnSignature`).
   The frame's client controls get the model's plain data from one facts hole per step
   (`publish` → `PublishStepData` → `useStepData`, `islands/StepData.tsx`: the `RailFacts` pattern
   per step) and render pending (`pendingProps`: disabled, pulsing) until it lands; the same hole
   sends a URL that belongs on another step there (`GoToStep`). A viewer part swaps the smallest
   piece (Done: the "Vote recorded" check; Pledge and Boost: who the fan is), not the card. Only
   texts, images and content pulse: a control that needs no data (Rally's tone chips) works from
   first paint. The old whole-card hole (`StepBody` over `CardStepSkeleton` and its `CARD` heights)
   is gone.
11. **Leaving with nothing to update is a step back** (2026-10-22, the engineer's ask). An exit to the
   caller (`back`: Close, Rally's hand-back, Pledge's and Boost's exit links) goes back through history
   when the entry it lands on is the caller's page and nothing was written since that entry: Next shows
   the caller again from `<Activity>` as the fan left it (its scroll aside: back at the top, as with the
   browser's Back, tech debt), at once. `islands/flowExit.ts` decides at the
   click from the Navigation API: every entry back to the caller is a flow step of this document and
   the one before them is `back` in this document (`history.go(-n)`, so picks and steps walked inside
   the flow are stepped over). A new tab, a deep or external link, an OAuth round trip (another
   document there) and a browser without the API navigate to `back` as before; after a reload Chrome
   still counts the earlier entries as this document's, so the exit steps back and Next fetches the
   caller afresh (measured: its router cache went with the reload). Each write calls
   `noteFlowWrite` on success (one store, at the chokepoints: the vote and its words, the backing vote,
   the pledge's prepare, the boost's checkout, Rally's catalyst + and ×; and a sign-in completed in the
   flow: Shape's dialog, Pledge's and Boost's codes, as the caller's page shows the fan signed out),
   which marks every entry then in history as older than the write; sharing is not a write here (the
   engineer's call). A caller may override with `ret=` (`nominateFlowHref`'s `returnMode`): `history` ignores the writes, `reload`
   always navigates. A sign-up owed onboarding (`?auth=`) always navigates.

### Core components + files

| Concern | File |
|---|---|
| URL model, step ↔ route map (+ tests) | `_lib/state.ts`, `_lib/__tests__/state.test.ts` |
| The picker built at deploy; its reads for the URL's state | `_components/VoteStep.tsx` (`BuiltPicker`, `pickerRail`, `pairPayoff`, `pickerPairOf`), `_lib/pickerActions.ts` (`loadPickerRail`, `loadPickerMarks`, `loadPickerPair`), `islands/pickerReads.ts` (+ `seed`, the keys) |
| The URL's own pair, streamed with the page (the flow's `/nominate` only) | `_components/PickerHoles.tsx` (`pickerSlots`, `PickerAnswer`), `islands/PickerAnswer.tsx` (`PublishPickerAnswer`), `_lib/state.ts` (`pickerPairQuery`), the `:has([data-socket-mark])` rules in `nominate.module.css`, `pulses.tsx` (`PayoffPulse`) |
| The step's model (pair, entry, offer, step, rail) | `_lib/flow.ts` (`resolveFlow`, `queryOf`) |
| Links into the flow (callers) | `_lib/state.ts` (`nominateFlowHref({ pledgeOffer })`, `stepAfterVote`), `app/_shared/lib/pledgeOffers.ts` (`readPledgeOffers`, `readPledgeOffersNow`, `livePledgeOffer`), `lib/nominate/journeyPledge.ts` (`offerFromInput`), `services/pledges/beneficiaryReads.ts` (the offer's columns for a page's own statement), `app/_shared/votes/FlowVoteLink.tsx` (a vote link, or its pending hole), `app/_shared/islands/FlowLinkHere.tsx` (the picker, `back=` this page, from the router; its href from `_lib/flowReturn.ts` alone, which `state.ts` writes `back`/`ret` through); the teaser's offers `VoteStep.tsx` (`TeaserOffers`) → `islands/teaser.tsx` (`PublishTeaserOffers`) |
| Reads (Drizzle or fallback; tiers) | `_lib/data.ts`; the money steps' reads `_lib/pledgeReads.ts`, `_lib/beneficiary.ts`, `_lib/backingViewer.ts` |
| Writes | `app/_shared/votes/actions.ts` (`castVoteAction`, shared with Spin, Swipe, the onboarding deck and the OAuth resume; a new vote's side effects `app/_shared/votes/effects.ts`), `_lib/actions.ts` (`castBackingVoteAction`, `saveVoteCommentAction`), `_lib/moneyActions.ts` (pledge: prepare, consent, verdict, the browser-only outcome note, the beneficiary retry; boost: checkout, status), `_lib/webPeopleActions.ts`, `app/_shared/lib/fanAccessToken.ts`; Rally's + and × `app/_shared/share/catalystActions.ts` (`addCatalystAction`, `removeAddedCatalystAction`), its server gate `app/_shared/share/AddCatalystGate.tsx` |
| Viewer parts | `_lib/viewerActions.tsx` (`loadNominateViewerPart`, the steps'), `_lib/favoritesActions.tsx` (`loadPickerFavorites`, the picker's Favorites tab: apart, so the built picker in the landing hero imports no step island), `app/_shared/islands/viewer/ViewerSwap.tsx` |
| Step pages | `page.tsx`, `comment/`, `backing-comment/`, `pledge/`, `boost/`, `rally/`, `done/` (`page.tsx` each) |
| Frame and rail (the layout) | `layout.tsx`, `islands/FlowRail.tsx` (`FlowRail`; tests `__tests__/FlowRail.test.tsx`), `islands/flowRailSlots.tsx` (`FlowRailProvider`, `PublishFlowRail`), `_components/TopBar.tsx`, `islands/ArtWatcher.tsx` |
| The rail's facts, the picker's page, skeletons | `_components/StepPage.tsx` (`RailFacts`, `PickerPage`, `PickerRedirect`), `_components/skeletons.tsx` (the top bar and the picker) |
| Card-step frames (pillar 10) | `_components/StepPage.tsx` (`FramedStepPage`, `Hole`, `StepPairChip`, `pairModelOf`, `stepOwnSignature`), `_components/frames/*Frame.tsx` (Done, Shape, Rally, Pledge, Boost), `_components/islands/StepData.tsx`, `_components/pulses.tsx`, `_components/PairChip.tsx` (`PairChipPulse`, `ChipVotedCheck`), `islands/DoneExits.tsx` |
| Exits back through history (pillar 11) | `islands/flowExit.ts` (`noteFlowWrite`, `stepsBackTo`, `leaveByHistory`, `onExitClick`), `_lib/state.ts` (`ret`, `FlowReturn`) |
| Prefetch (pillar 8) | `app/_shared/lib/rootShellPrefetch.ts` (the five bare shells), `app/_shared/primitives/nextStepPrefetch.ts` (`useNextStepPrefetch`), `app/_shared/lib/routes.ts` (`NOMINATE_STEP`, `nextStepPrefetchable`); enforced by `app/_shared/__tests__/staticPageRegistry.test.ts` (`ROOT_FLOW_ENTRIES`, `NEXT_STEP_CONTROLS`) |
| Step bodies | `_components/VoteStep.tsx` (shared with the landing hero), `_components/Steps.tsx`; Shape's frame `_components/frames/ShapeFrame.tsx` (`ShapeFrame`, `shapeData`) and its copy holes `_components/ShapeCopy.tsx` |
| Islands | `islands/PickerStage.tsx` (+ `CategoryPopover.tsx`), `CommentStepIsland.tsx` (Shape's frame root; + `voteInBrowser.ts`, `ShapeViewer.tsx`), `RallyControls.tsx` (+ `rallyLazy.tsx` → `RallyParts.tsx`, `rallyPulses.tsx`; the frame `frames/RallyFrame.tsx`, its data `frames/rallyData.tsx`), `NextUpDeck.tsx`, `GoToStep.tsx`, `PledgeStepIsland.tsx` (+ `PledgeSteps.tsx`, `PledgeTitle.tsx`), `BoostStepIsland.tsx` (+ `BoostSteps.tsx`) |
| Money hooks | `hooks/usePledgeCommit.ts` (the press over the actions), `usePledgeBeneficiary.ts`, `useBackingVote.ts`, `useBoostCommit.ts` |
| Services | `services/votes` (`castPublicVote`, `castPrivateVote`, `castBackerVote`, `setSignatureComment`, `getSignatureById`, `getViewerSignature`, `listPublicSupporters`; [votes](../features/votes/architecture.md)), `services/nominations` (`listNominationShareCards`), `services/catalysts` (`listCatalysts`, `addCatalystByHandle`, `removeAddedCatalyst`), `services/profiles` (`listFavoriteSlugs`), `services/discovery` (rails, next-up deck), `services/webPeopleSearch/mint.ts` (`mintPersonFromPick`), `services/shareLinks` (`findNominationShareAlias`), `services/pledges` (`preparePledge`, `affirmPledgeConsent`, `getPledgeOutcome`, `getNominationBeneficiaries`, `resolvePledgeBacker`, `getPublicPledgeStats`, `getNominationPagePledging`, `findBeneficiariesBySlug`, `backingFacts`, `switchReads`; the pledge's vote gate reads `getViewerSignature`), `services/boosts` (`startBoostCheckout`, `getBoostStatus`, `getBoostSummary`, `getBackerPaidBoost`) |
| Stylesheet (both routers) | `_components/nominate.module.css` |

### Flow

```mermaid
sequenceDiagram
    participant Fan
    participant Layout as Flow layout (frame, rail)
    participant Shell as Step page (static shell, CDN)
    participant Hole as Step hole (server)
    participant Act as Server Actions
    participant DB as services → Postgres
    Fan->>Shell: GET /nominate?podcast&guest
    Shell-->>Fan: frame, rail skeleton, the picker built at deploy (nothing picked) at once
    Hole->>DB: resolveFlow: pair, pledge offer, step (+ the pair's count and faces)
    Hole-->>Layout: the rail's facts (PublishFlowRail)
    Hole-->>Fan: the URL's pair into the picker's slots: socket pulses, then the marks and the voter line (PickerHoles)
    Fan->>Fan: hydrated, PickerStage applies the URL, the holes' answer seeded (PublishPickerAnswer), no action
    Fan->>Act: a later pick off the rails: loadPickerPair (a pair) or loadPickerMarks (one side)
    Fan->>Fan: a pick: history.pushState, its socket fills from the tile, no server render
    Fan->>Hole: the pair's answer in: the stage prefetches Vote now's page whole, the step the server opens (/pledge?… when offered, else /comment?…&door=1)
    Hole-->>Fan: Shape, or Pledge (beneficiary, totals, ladder read with it), into the router's cache
    Fan->>Shell: tap → the prefetched page commits, rail kept, no request, no redirect
    Fan->>Act: castVoteAction (cookie identity); on Pledge: castBackingVoteAction, then prepare, consent, verdict (Supabase token)
    Act->>DB: services/votes (castPublicVote / castBackerVote) / services/pledges (the engine's steps, unchanged), side effects after
    Act-->>Fan: envelope; the vote already showing (useOptimistic); money only once the row says so
    Fan->>Shell: /nominate/rally?…&sig=<id> (or /backing-comment?…&pl=<id> after a pledge)
    Shell->>Act: loadNominateViewerPart (only a hinted signed-in fan without ?sig=)
```

### Trade-offs

- **A link into the flow knows the pair's pledge offer** (2026-10-22). Every caller's vote links the
  step the flow opens (`nominateFlowHref({ pledgeOffer })` over `stepAfterVote`, resolveFlow's own rule):
  Pledge when the pair offers one, else Shape (`door=1`). The cost: one batched read per list (content
  tier; a page built at deploy reads it per request in its cards' holes, whose Vote pends until it
  answers; the picker's Vote now also prefetches it, pillar 8). The door's redirect stays as the
  safety net for links that cannot know (shared and old URLs) and for an offer that changed after the caller read it (within the 5-minute tier).
- **A signed-in fan's money step is rendered twice on the server**: the signed-out step in the
  hole, then the viewer part (`loadNominateViewerPart("pledge" | "boost")`) with their name and
  whether their vote exists, which re-reads the step's money reads. In exchange the step never
  flips from the identity fields to the card form in the browser, and the skeleton knows the
  signed-in height before paint (`html[data-auth=in]`). Boost's part is only the "Boosting as"
  line now (its frame, 2026-10-21): nothing of the step is rendered twice.
- **Stripe's iframes cannot suspend.** The card form and the embedded Checkout must stay mounted
  from the first keystroke to the confirm, so their loading state is a bone over a box reserved at
  the loaded height (`.pledgeCardBox`, `.boostCheckoutBox`), not a `<Suspense>` fallback.
- **Redirects are client-side.** A `redirect()` thrown in a streamed hole during a soft
  navigation stayed in the router's cache for that route (measured: Shape bounced back to
  Pledge after "Skip for now"), so `GoToStep` replaces the URL instead. A JavaScript-off reader
  of a wrong-step URL sees the skeleton (the flow is `noindex`).
- **A signed-in fan's parts cost one action call** after hydration, and only where the URL has
  no `?sig=`: the vote the flow just wrote is read by id, which needs no session.
- **The rails are deploy-tier**, like every ranking on a page without URL params (the landing
  hero renders the same reads at deploy); search and per-pair reads are fresher.
- **The picker's URL rail state costs round trips after hydration, one at a time.** Next runs
  Server Actions in sequence, so a rail state named in the URL (a tab, a search) is one action per
  rail. The URL's pair costs none (its holes stream with the page, 2026-10-22), at the price of
  one more per-request render of a few small holes and a stage that keeps two sources for that one
  pair (the slots, then its own drawing from the next pick). A reader without JavaScript sees the
  pair the holes drew but cannot pick. In exchange no picker URL renders the picker on the server
  and every pick or tab change paints at once.
- **Uploads stay HTTP** (rule 14): the recorder's Mux upload. The rally deck uploads nothing: its cards are
  registry images the server draws, shown in the one share carousel (`ShareImageCarousel`; the
  fan's own cards by their profile slug).
- **The rail is client code now** (+7 KB on the picker and Shape, +1 KB on Done): the price of a
  rail that stays mounted across steps instead of re-rendering in each step's hole.
- **The next page is rendered before the tap** (pillar 8): one server render per step visit, the
  one the tap would have made, earlier; wasted when the fan leaves the flow or takes another exit
  (a Back, a different pair in the picker: each settled pair is one render). In exchange the tap
  commits the finished page with no request. Its live parts (counts, totals) are as old as the
  prefetch (seconds; the router keeps it until the response's stale time). Weighed: the next
  step's App Shell only (2026-10-13 to 10-21: one runtime shell render per route per session, then
  the holes on the tap), no prefetch at all (2026-10-21: every tap waited on the server), the
  holes fetched in the browser on a static page (rejected).

## Working notes

### The browser auth client loads when a fan starts verifying (2026-10-22)

- **Was:** every page downloaded a 50.8 kB gzip chunk (supabase-js's `GoTrueClient` with
  `frontendAuthService`) about 1.2 s in. The root list's shells reached it statically: comment,
  pledge and rally through `PledgeStepIsland` → `useOtpVerification`, the podcast saved page through
  the panel form, the profile saved page through Spin's `SignInDialog` (`useGoogle`, `useTwitter`);
  under them `useAuth` and `utils/auth` imported it too. Boost, `/nominate`, the nomination and
  episode saved pages and the layouts did not.
- **Now:** `services/frontendAuthLoader.ts` (`loadFrontendAuth`, a dynamic import; a failed load
  retries on the next call) is the one way those five modules reach it, each where it used the
  client: the code sent, the code verified, an X / Google press, a session token read. Same calls,
  same order. The OTP hook starts the load once its email has text (typed, or a sign-in sheet opened
  with one), so "Send code" does not wait. Demo mode is unchanged (the service's constructor still
  picks the demo client). `app/_shared/__tests__/authClientImports.test.ts` walks the client imports
  of every `ROOT_SHELL_PREFETCH` page and the layouts; on develop's code it fails for exactly those
  five shells.
- **Measured** (demo `next start`, 390 px, A/B builds of d3a368c56 with and without the change,
  route classes identical): idle JS in the first 15 s `/blog` 956.8 → 906.0 kB, `/` 959.2 → 908.4 kB
  (3 runs each, identical); first-load JS (scripts by `load`) `/nominate/pledge` 559.7 → 508.9 kB,
  podcast page 686.4 → 635.7 kB, profile page 679.2 → 628.4 kB, nomination page 403.2 both.
  Signed out: Pledge loads the chunk as the fan starts typing the email (49 ms after the field took focus), 2.4 s
  before the press; the code step shows 35 ms after "Send code" (41 ms before), verify and the card
  form as before. Boost with an account's email loads it as the code sheet opens; press to pay step
  184 ms (232 before). Shape loads it as the fan starts typing in the sign-in sheet; Rally reached at the
  same time. CLS 0 everywhere; console errors the same on both builds.

### Exits step back through history when the caller needs no update (2026-10-22)

- **Cause.** Every exit to the caller navigated to `back`: Close as a document load (`<a href>`), the
  others as a push. The caller re-rendered from the network even when the fan only looked and left.
- **Now** (pillar 11): the exits below ask `leaveByHistory` / `onExitClick` first; the decision is
  per click, so nothing is tracked on entry and a reload or a new document needs no reset.

  | Exit | Where | Before | After (no write since the caller's entry, `ret` not `reload`, no `?auth=`) |
  |---|---|---|---|
  | Close (×) | `TopBar.tsx` | document load of `back` | `history.go(-n)` to the caller; else as before |
  | Done / "Share later" / the money label, when it hands back (rally, pledge, boost, voted entries with `back`) | `RallyActions` (`RallyControls.tsx`) | `router.push(back)` | `history.go(-n)`; else as before. A share-only visit writes nothing, so it steps back |
  | "Exit without pledging" (pledge entry with `back`) | `PledgeSteps.tsx` | `SiteLink` to `back` | `history.go(-n)`; else as before |
  | "Exit without boosting" (with `back`) | `BoostStepIsland.tsx` (`BoostActions`) | `SiteLink` to `back` | `history.go(-n)`; else as before |
  | Done's exits, the next-up deck's cards, Reset | `DoneExits`, `NextUpDeck`, `TopBar` | not `back` | unchanged |

  ```mermaid
  flowchart LR
    X["Exit to back"] --> A{"ret=reload or ?auth="}
    A -- yes --> H["navigate to back"]
    A -- no --> B{"Navigation API: flow steps of this document, then back in this document"}
    B -- no --> H
    B -- yes --> C{"a write since back's entry, and ret is not history"}
    C -- yes --> H
    C -- no --> G["history.go(-n): the caller as it was"]
  ```
- **Measured** (PR #2579 preview vs develop, staging data, 3–4 runs, medians): Close at once from a
  nomination page steps back in 158–173 ms (1440) and 123–185 ms (390) with no request; develop loads
  the page again (18–26 requests). Boost's exit without a write: `go(-1)`; after the vote and the
  checkout start (demo): a push to `back`. Demo walks: a share-only Done and a reload-then-Close
  step back; a deep link and a sign-in navigate. The caller lands at scroll 0, as the browser's
  Back does (logged in docs/tech-debt.md). Not walked: a caller more than 3 routes back (Next keeps
  3 in `<Activity>`; it re-renders from the router cache).

### Prefetch back: the root's step shells and each step's next page (2026-10-22)

- **Cause.** With no prefetch in the flow (2026-10-21), a tap into or inside the flow on the
  preview showed the top bar: a soft navigation the router has no shell for asks the server
  function for the step, not the CDN.
- **Now:** pillar 8. The root list is at 9 of 10 (`/pledge` new, then `/boost`). The in-step prefetch is the
  whole page (`router.prefetch(href, { kind: FULL })`), not the App Shell the 2026-10-13 exception
  used: three requests for the exact URL (its tree and page segment, `next-router-prefetch: 1`, and
  its per-request part with the holes' data, `next-router-prefetch: 2`, kept 5 minutes), stored
  complete, so the tap sends none (caching.md §7; `segment-cache/scheduler.js`, `Full`). The
  `prefetch={true}` measured on 2026-10-13 under 16.3.6 (the holes rendered again on the tap) is
  not this path.
- **Measured** (preview, staging data): the four flow entries are 8 requests, 26.5–27.6 kB on the
  wire, every one `x-vercel-cache: HIT` (`PRERENDER` on a deploy's first hit), no function; develop's
  three are 6 requests, 23.1 kB. The router also loads each prefetched shell's client JS (the root
  list's, develop's too): within 15 s of a first visit to `/blog` the page loads 950 kB gzip of JS
  against develop's 803 kB (Pledge's shell brought its Stripe modules, ≈59 kB, until they moved to
  the card form's chunk, below; the picker's chunk, `warm`). In-step: picker → its Vote now's step, Rally → Done, Pledge → Skip's Shape, each one
  FULL prefetch after the data; the tap sends none (Pledge's Skip commits with its data in 30 ms).
  Taps (shell / data, ms, 1440 · 390, PR vs develop): Rally → Done 32/330 · 34/346 vs 30/998 ·
  31/1016; Pledge Skip → Shape 30/30 · 30/30 vs 30/1179 · 29/1112; picker Vote now → Shape
  57/398 · 55/649 vs 36/973 · 31/1147.

### Boost's shell in the root list; Pledge's Stripe loads with the card form (2026-10-22)

- **Cause.** A nomination page's Boost link had no shell in the router (`/boost` was not listed): the
  tap asked the server function and waited 809–1664 ms under the bar (preview, 390 · 1440). And the
  router loads a prefetched shell's client JS with it: Pledge's main chunk imported `<Elements>`, the
  Stripe hooks and `loadStripeJs`, so every first visit paid Pledge's Stripe modules at idle (the
  "≈59 kB" of the +147 kB gzip measured on `/blog` was the two whole step chunks that carried them;
  Stripe's own share was 11.4 kB, below).
- **Now:** `/nominate/boost` is the ninth root entry (no `warm`: its tap commits with no bar, its chunks in from the prefetch, below). Pledge's Stripe code is
  one lazy chunk, `PledgeCardForm` (`islands/PledgeCardFields.tsx`, via `pledgeLazy.tsx`): `<Elements>`
  (deferred-intent mode, the same options), the card fields and Stripe.js, mounted where the card form
  shows (a known fan with the data in) behind `PledgeCardFieldsPulse` in the reserved `.pledgeCardBox`.
  It hands the press Stripe.js and its elements (`onPay`); the press is the step's, unchanged: card
  check, vote, then prepare, consent, confirm. Boost's Stripe was already lazy (`BoostPay`). A source
  guard in `PledgeForm.test.tsx` fails if any other island imports Stripe.
- **Measured** (local demo `next start`, 390 px, a first visit, 15 s, gzip -9 of every script, base
  0d10efb28 → this change, 3 runs, identical): `/blog` 947.1 → 959.1 kB, `/` 949.5 → 961.5 kB. The two
  step chunks the list loads at ≈5.3 and ≈6.3 s held react-stripe-js, stripe-js and the embedded
  Checkout: 29.5 + 29.2 → 23.8 + 23.5 kB, no Stripe left (−11.4 kB); Boost's shell adds three
  scripts at ≈8.3 s (+23.1 kB). Root flow entries 8 → 10 requests, 17.2 → 21.3 kB, all prerender
  hits. Signed out on Pledge, before the change the step loaded both Stripe chunks and Stripe.js
  (the demo's) before the visitor had verified; now none. Same pay column (390: y 1197, 495 px
  tall), no layout shift. Signed in: the card form on screen at 942–981 ms (before 975–1003), its
  Stripe code the card form's own 7.3 kB chunk on mount; same pay column, no shift. Boost from the
  nomination page (3 runs, 1440 · 390, median commit): 79 · 54 ms before, 59 · 56 ms after, no bar
  in any run (locally the server answers in tens of ms; the bar was the preview's function round trip).

### Callers link the step; every way into the flow is a link (2026-10-22)

- **Cause** (the PR #2579 preview): a card's Vote landed on Shape, then flashed to Pledge (the door,
  `/nominate/comment?…&door=1`, resolves the offer in the hole and `router.replace`s); the shell's
  "Start a Nomination" was a `<button>` calling `router.push`: no pending bar, it looked dead.
- **Now:** every control that enters the flow is a link (`SiteLink`), and a vote links the step the
  server opens. The offer is read with the caller's own data where it has some: the nomination page's
  `pledgeReady`; inside the statement that reads the list, never a read after it (no extra wave,
  services.md §4; merged with #2588's two waves, 2026-10-22): the podcast and profile boards (each
  row's `pledgeOfferPairColumn`), the episode's follow-ups and `/home`'s suggestions and trending top-up
  (`pledgeOffersColumn` over their ranking), `/c`'s lead (in the head), each mapped by
  `toPledgeOfferInput` and `offerFromInput`; the browse search action through `readPledgeOffers`; the
  landing with its content-tier numbers, `readPledgeOffersNow`, degraded and held seconds on failure; else in a
  hole per card over one request batch (the explore, nominations and speakers cards: `FlowVoteLink`,
  pending until it answers) and, for the picker's teaser (built at deploy), one publish per page
  (`TeaserOffers`: per request on `/nominate`, content tier on the landing). The made pair's Vote now
  pends while its answer is on its way. `back=` comes from the router (`FlowLinkHere`), never from a
  click handler; analytics stay on the link's `onClick`.
- **Converted from buttons:** the top bar's CTA, the mobile sheet's "Start a nomination", search's
  "Vote for a guest", the nomination page's `data-nominate` controls (Featured Videos, Pledges, the
  Champion Hub section and dialog, the progress banner; the delegated kind is retired), the welcome
  modals' vote / nominate / say-why / share acts (nomination, podcast, profile), the picker's teaser
  Vote now and Rally's Back and exit. Left as they are: navigations after an action or on a timer
  (the vote's beat, the money celebrations, `GoToStep`), the nomination page's `#hash` / `?engage=`
  arrivals and the sign form's event, and keyboard Enter in search (it clicks the row's link).
- **Measured** (preview vs develop, staging, medians, shell/data ms, 1440 · 390; no progress bar on
  any PR tap): card Vote on `/explore` 114/881 · 107/685 vs 164/1869 · 153/1886 (develop: bar on
  1 of 4 at 390); `/nominations` 139/492 · 128/855 vs 650/2132 · 391/1967 (develop: bar 3/3, 4/4);
  the landing's 146/934 · 89/921 vs 73/1624 · 57/1891; search's "Vote for a guest" 171/533 ·
  328/731 vs 186/1019 · 412/1175; the mobile sheet's "Start a nomination" 166/449 vs 378/1243;
  nomination Vote 90/1099 · 91/978 vs 58/1598 · 59/1723; share → Rally 156/957 · 99/749 vs
  60/1214 · 61/1146; the hub's "Add your voice" 74/657 · 69/651 vs 66/1027 · 92/1049. The 390 card
  taps were measured with the card on screen for 1 s (a tap in the same frame as a scroll still
  draws the newly visible cards first: 159–349 ms, bar in 2 of 3). Data lands 0.4–1.2 s sooner;
  the shell of a step whose frame is a full card (Rally) commits 40–100 ms later than develop's
  one-bone shell (rendering the frame), with no bar.
- **Why the card taps showed the bar (fixed 2026-10-22):** /explore at 390 px held ~360 composited
  layers (each card's ticker lines and arrow sweep animate), so every frame the main thread drew
  spent ~30 ms re-compositing them, and the router's render of the step got slices between those
  frames (commit 466–543 ms). The progress bar's own per-frame style write kept frames coming.
  Now off-screen tickers and sweeps are not rendered (`content-visibility`: 52 layers) and the bar
  writes only changes: 99–114 ms. Separately, a lazy part with no `loading` (Rally's amount choice)
  made the commit wait for its chunk, and the picker waited for its stage's chunk (pillar 7).

### Several causes in the cause card; Boost's locked note for an older vote (2026-10-22)

- Pledge, two or three causes: the picker that sat above the cause card (after the data, outside
  the frame: +210 · +322 px, CLS 0.0188 · 0.0561 on Lex × Altman) is gone. The card's name line is
  the selector (`CauseSelect` in `PledgeSteps.tsx`): a native `<select>` (one Tab stop, arrows, the
  platform's list, read with its position), options grouped by who chose each cause (`<optgroup>`),
  its outline drawn inside the name's line box (`.pledgeBenSelect`, negative margins), so the card
  is a single cause's height and nothing moves for 0, 1 or several causes. The pick still goes to
  `usePledgeCommit.pickBeneficiary`; what the press sends is unchanged. The release line's and the
  receipt row's pulses hold a long real name (`PULSE_CAUSE` in `PledgePending.tsx`): at 390 px a
  30–38 character name wraps the release line to three lines and the "Earmarked for" row to two
  (the short sample left Lex × Altman 42 px taller than its frame); the name line pulses one line,
  as the select is.
- Boost, Back from pay: a vote that was there before the boost (the viewer's `hasVoted`, or the
  action's `alreadySigned`: `recordSignature` returns the existing row as it was) is never re-written,
  so the locked note now says "Your earlier vote is unchanged. This boost keeps this choice."
  (`useBackingVote.voteExisted`, `publicToggleVotedLockedNote`), the voted note's length.

### The deep link's pair streams with the page (2026-10-22)

- **Cause.** Measured on the PR #2579 preview against develop: on a `/nominate` deep link naming a
  pair (a nomination page's Vote button, `?podcast=…&guest=…`) the pair (socket images and names,
  the voter line's count and faces) showed 0.6–1.2 s later than develop's server-rendered pair: it
  waited for hydration and then `loadPickerPair` (a Server Action).
- **Now** (pillar 2, the engineer's approved fix): the pair's parts are per-request holes
  (`PickerHoles.tsx`) passed into the cached `BuiltPicker` as slots and streamed into their places;
  the rails and the rest of the picker stay built at deploy. The holes' answer seeds the picker's
  reads, so the URL's pair asks no action; the stage takes over on the next pick. Only the flow's
  `/nominate` has slots; the landing hero keeps applying its URL in the browser.
- **Before hydration** a socket holding a hole's mark reads as filled through CSS (`:has`), since
  the stage's empty state is the static HTML. Vote now for the URL's pair is a hole too (the
  merger's call, 2026-10-22: develop server-rendered it): the element, classes and href the stage
  draws for that pair (`VoteNowNamed`, `data-vote-hole`, which hides the built teaser's Vote now
  under it), so the stage takes it over with nothing moving. The Locks and the clear X arrive with
  hydration. Pre-paint, a URL naming a pair shows the empty
  sockets for as long as the shell is on screen without the first per-request chunk.
- **Measured** (PR #2579 preview b4a6d0109 vs develop 3cb8f9d5e, Vercel, staging data, Chromium, 4 runs,
  medians, ms from navigation start to the voter line on screen): JRE × Michael Saylor (on the rail)
  1408 / 1650 at 1440, 1304 / 1252 at 390; Modern Wisdom × Bryan Johnson (off the rail) 1440 / 1545,
  1245 / 1354 (the previous PR head: 2437–2625). No Server Action for the URL's pair (demo walk:
  only the site wall's, and the viewer's when signed in).

### Card steps: a static frame; no prefetch inside the flow (2026-10-21)

- **Cause.** Each card step's static shell was one fixed-height bone (`CardStepSkeleton`, the
  `CARD` heights, measured on one pair at 390 and 1440 px) and the whole card rendered per request in
  the step's hole, its islands' JS with it.
- **Now (Done first, then Shape, Rally, Pledge, Boost):** pillar 10. Done's frame holds the chip row,
  the deck's column and the exits; the chip, the check and the deck are holes; the exits wait for
  their hrefs. "See news on your nomination" is the pair's page by the speaker's slug (no live
  count read any more: Done showed no count). Signed in, the viewer part answers only the check (or
  `GoToStep` when the fan has no vote on the pair). The chip in Done's row has one minimum width
  (`.pairChipRow > .pairChip`, 460 px, the row's width on a phone), so the centred row does not
  re-centre and move the check when the pulse's line becomes the pair's.
- **Prefetch:** pillar 8. Rally → Done measured above (prefetch back, 2026-10-22).

### The picker applies the URL in the browser (2026-10-21)

- **Cause.** The picker built at deploy (2026-10-17) covered only URLs naming no picker state;
  any other URL (a caller's link, every pick, tab and search) rendered a second picker in the
  step's hole, hid the built one (`data-picker-stated`, `PickerGate`) and showed it for a moment
  on a reload (tech debt, now resolved). The landing hero did the same with a `SwapRegion` over
  `loadHero`.
- **Now.** One `BuiltPicker` (`hero` its argument) is always on screen and is the static shell's;
  `PickerStage` applies the URL with three Server Actions keyed in the browser (pillar 2). Removed:
  `PickerFromUrl`, `islands/PickerGate.tsx`, the `data-picker-stated` rule, `namesPickerState`,
  the hero's `HeroDefault` / `HeroBody` / `loadHero` (`(home)/_lib/sectionActions.tsx`). Picks
  are `pushState`, list state `replaceState` (the hero: always `replaceState`, its picker params
  only, read once after hydration so `/` gets no request-time hole).
- **Pulses in place:** a socket waiting for its mark draws the mark's box and a name line pulsing;
  the voter line waiting for the pair draws its own line pulsing (`PayoffPulse`); a rail waiting
  for its list draws its tile columns pulsing (`RailTilesSkeleton`).
- **Measured:** the deep link in the pass of 2026-10-22 below; `check:skeletons` (demo) frame vs
  final −2 px, CLS ≤ 0.0063 (the title's font swap: it moves sideways once the web font lands, now
  after first paint since the page lost the step islands' JS).

### Shape on the static frame (2026-10-21)

Both Shape routes render `ShapeFrame` in `FramedStepPage`. The frame is the step's client root,
`CommentStepIsland` (eager: it holds the mode, the box, the vote and the beat, which replaces the
whole step), with three holes as slots: the pair chip, the title on `/comment` (vote or voice:
"Tell us why you are voting!" / "Add your voice."; after money it is static) and the line under it
(`ShapeCopy.tsx`, each with a text pulse). The tabs, the box, the recorder's first state (a
`next/dynamic` chunk rendered on the server; the guide's prompt that names the pair pulses), Back,
Skip and Add your voice are in the static shell; Back, Skip, Add your voice and the box are pending
until `shapeData` is published. Viewer: the line is the comment viewer part where the fan's own vote
or money may count (not the journey's vote, not a voice entry with `?sig=`); its answer is the
signed-in line plus `PublishShapeViewer` (the fan's own vote, their pledge's recap), which the island
receives through `ShapeViewerContext` (the line renders inside it). With `?sig=` absent the controls
wait for that answer signed in (`useViewer`), and go at once signed out; the box is prefilled from
the vote it attaches to when that is known. The recap row stays reserved on `/backing-comment`.

### Rally on the static frame (2026-10-21)

- **Frame** (`frames/RallyFrame.tsx`, built at deploy): the card, "Customize your message", the
  textarea, the tone chips, Share on X, Back and the exit. **Holes:** the pair chip; the title and
  lead (`RallyCopy`: the signed-out copy in the HTML; a hinted signed-in fan whose own `?pl=` /
  `?bo=` can change it sees the line's pulse); the step's data (`RallyFacts`, no space).
- **Data** (`RallyData`, `frames/rallyData.tsx`): published once to `RallyControls`, which holds the
  step's state and its one `useShare` binding; each part reads `useRally()` and pulses (textarea
  and buttons disabled, `pendingProps`) until it is there; the tone chips need no data and work
  from first paint (their own context, `RallyToneContext`). Eager: textarea, tones, Share on X,
  Back / exit. Lazy, one chunk (`rallyLazy.tsx`): the deck (its box pulses), the amount choice, the
  catalyst row (pulse in the row's classes), the platform buttons.
- **Viewer**: a `?sig=` vote with no money in the URL publishes the URL's data for everyone; otherwise
  the signed-out data (`PublishRallySignedOut`, only once the shell says signed out) under a
  `ViewerSwap` whose answer is the fan's data (`PublishStepData`) or `GoToStep` to Shape (no vote on
  record). The old whole-card `RallyStep` / `RallyStepIsland` and Rally's Done prefetch are gone.
- **Nothing collapses** (the engineer's empty states, 2026-10-21): with nobody to tag, the catalyst
  row (`CatalystTagRow`) keeps the research placeholders' space (three hidden slots) under a dashed
  well that says what the fan can do: @mention someone in the message, or, when the + is offered,
  add someone (the copy follows the button in CSS, `:has(.catalystTagAdd button)`). The amount
  choice, which comes with a signed-in fan's own data, has its line held under the hint when the
  fan's money is in the URL (`?pl=` / `?bo=`, `rallyAmountHeld`, a URL hole).

### The pledge step as a static frame (2026-10-21)

- `pledge/page.tsx` is `FramedStepPage` over `frames/PledgeFrame.tsx`. The form (`islands/PledgeForm.tsx`,
  the step's main chunk with the press) is in the static shell as ONE card (`PledgeStepIsland` →
  `PledgeAmountStep`) that takes nullable data: until `pledgeData` (board totals, the show's ladder,
  the beneficiaries) is published it renders `pending`, the data pulsing in place (headline
  subtexts, rung labels, the cause, the receipt; pulses in `PledgePending.tsx`) and the inputs,
  toggle, identity block and press disabled and pulsing; then the same tree takes the data, nothing
  remounts. Before the data the money hooks run on nothing (`usePledgeCommit`, `useBackingVote`,
  `usePledgeBeneficiary` take null; the card form, which holds `Elements` and every Stripe module,
  mounts only for a known fan with the data in, so Stripe.js loads with it): nothing can be read,
  written or pressed.
- Same height whatever the data says: the cause card and the receipt sit in one grid cell
  (`.pledgeBenSlot`); a nomination with no beneficiary fills it with the designed empty cause
  (`.pledgeBenEmpty`: "No beneficiary yet", the read's sentence and why, what is unaffected), held at
  the reserved height by a hidden copy of the pulses. The recent line says "No public pledges yet."
  (an empty line when the board read failed), the toggle always carries one note
  (`publicToggleVotedNote` when the vote exists), the card form's terms panel is always there (it
  says what is missing), and the "Pledging as" pulse wraps like a real address.
  The data is one publish, not a hole per element: the headline, rungs, cause, receipt and press
  all follow the chosen amount, so they live in one client state.
- Holes: the pair chip (`StepPairChip`) and the recent backers (`RecentPledgeLine`, its own chunk),
  passed into the form as slots.
- The viewer part answers only who the fan is (`PublishPledgeViewer`, a `BackingViewer`). The frame's
  `ViewerSwap` children say "out" (signed out, or no answer) and "waiting"; while it waits the pay
  column keeps both geometries by `html[data-auth=in]` (identity fields signed out, the card form's
  pulse and the press signed in). A fan who verifies on the step keeps their typed state when the
  part answers (the card is no longer swapped whole).
- Lazy (`islands/pledgeLazy.tsx`): the card form and terms (behind the card box's pulse, its
  reserved heights unchanged), the press checklist, the celebration (fetched when the press
  starts), the recent line, the two tooltips. Payment calls and their order are unchanged.

### Boost on the static frame (2026-10-21)

- `/nominate/boost` is a `FramedStepPage`: `frames/BoostFrame.tsx` puts the card in the static
  shell (title, lead, amount ladder, "Charged today", identity block, public toggle, Back and
  Continue). Holes: the pair chip and the board line (`loadBoostSummary`, live; a board with no
  boosts keeps the line's box, `.boostBoardLine` `min-height: 1lh`, so the ladder never moves).
  The title's `clamp()` height is the title's own now: no bone follows it.
- `BoostStepIsland` wraps the frame (`chip` + `children`) and holds the form (amount, public
  name, identity, phase, the vote and Checkout hooks) in a context; `boostData` publishes the pair
  and the URL's state. Continue is eager and pends (`pendingProps`) until the data and the viewer
  are known; the tiles, the toggle and the fields render for real, disabled and pulsing, until
  the data. The ladder and the identity block load lazily (`ssr` on), the pay card
  (`BoostPay.tsx`, Stripe), the celebration and the dialogs on use; the amount card stays mounted,
  hidden, on the pay screen, so Back finds it as the fan left it.
- The viewer piece is the identity block only: signed out the fields, signed in
  `BoostViewerKnown` ("Boosting as …", from `loadNominateViewerPart("boost")`), which hands the
  fan to the form (the vote and the boost row are theirs). `BoostIdentity` calls the action from
  the browser with the published URL, so an empty answer lets the form go on signed out. Before
  the data the same split is `html[data-auth=in]` CSS, as is the toggle's vote note. A fan whose
  vote exists keeps the toggle's line: it says the choice applies to this boost only (the vote is
  not re-written), so nothing under it moves.
- Payment is unchanged: `castBackingVoteAction` at Continue, `startBoostCheckoutAction` /
  `boostStatusAction` behind the embedded Checkout (`useBoostCommit`).

### Sending a recording shows on the video box; toasts at the bottom right (2026-10-20, BLD-2572)

- While "Add your voice" sends a take, `CommentStepIsland` hands the phase (`uploading`,
  `processing`, from `uploadVoiceRecording`'s `onPhase`) to `VoiceRecordPanel` as `busy`; the box
  draws a dark layer over the clip with a spinner and the phase in words, Retake is locked, and a
  polite status line announces each phase once. Mux reports no byte progress, so there is no percent.
  The button keeps its label and gains a spinner; on a narrow phone it wraps to two lines.
- `ToastHost` is mounted once in the flow layout, bottom right (full width on a phone). It was
  mounted per step, and Next keeps a step it left mounted but hidden, so a toast fired on Shape
  stayed in Shape's hidden toaster and never showed on Rally.
- The upload's success toast ("Video uploaded" / "Audio uploaded") stays until the fan closes it
  (`duration: Infinity`); every other toast times out. A recording earns that one success message:
  "Thanks for adding your voice." is for words alone.

### The picker built at deploy; its skeleton in the picker's own layout (2026-10-17)

Superseded for URLs with picker state on 2026-10-21 (above): `PickerFromUrl` and `PickerGate` are gone.

- **Cause.** The picker was the step's hole: `StepBody` awaited `searchParams`, so even a bare
  `/nominate` (and the shell's `/nominate?back=…`) had only the skeleton in its static shell and
  rendered its rails per request. The desktop skeleton was two blank full-height bones for the
  rails and a centre column that did not line up with the altar (title, sockets, Vote now) at all.
- **Before** (develop on Vercel, `dlogos-hcjyyy0np`, signed out, from Dhaka, bom1 edge): `/nominate`
  `x-vercel-cache: HIT`, shell first byte 0.41–0.90 s, the picker's markup 0.22–0.40 s after it,
  done 0.9–1.9 s; filmstrip 1440: skeleton at 0.35–0.64 s, rails and altar at 0.84–1.03 s;
  `/nominate?podcast=…&guest=…`: shell 0.41–0.43 s, picker 1.5–2.5 s. Locally (demo `next start`):
  `◐`, the static shell 78 kB with the skeleton only, the picker streamed by the hole.
- **After** (local demo `next start`): the static shell is 181 kB and holds the whole picker
  (bare and `back=`), so it paints with the shell's first byte; the route stays `◐` for the URL
  hole (`PickerFromUrl` renders nothing for those URLs). `check:skeletons`: 1440 and 390, signed out
  and with the signed-in hint, bare, `podcast=…&back=…` and a pair: every region within 2 px, CLS
  0.0002 / 0.0006 (the cycling headline word, as before). A soft navigation from `/explore` to
  `/nominate?podcast=…&back=…` with the server's answer held 3 s: the picker skeleton from the first
  frame (1440: 76 / 826 vs 74 / 826; 390: 68 / 917 vs 68 / 915), no frame of the built picker.
- **After, on Vercel** (this PR's preview `dlogos-98psjaamh`, same data and place): `/nominate` and
  `/nominate?back=…` `HIT`, the picker's markup in the shell's first byte (0.42–1.0 s); filmstrip
  1440: rails, altar and sockets in the first frame (0.38 s), the top bar's rail still a skeleton
  until the hole (it reads the URL in the layout). A tap from `/explore` to `/nominate?back=/explore`
  (after the root prefetch): picker on screen 1,046–1,718 ms before, 105–346 ms after. The root
  prefetch of `/nominate` (`ROOT_SHELL_PREFETCH`) now carries the picker: its page segment is
  3.8 → 11.5 kB on the wire (13 → 122 kB raw), still a CDN hit. A URL with a pair: shell 0.42–0.51 s,
  the built picker hidden by the hole's marker at 1.1–1.2 s, the pair's picker at 2.2–2.9 s.
- **The skeleton** (`PickerSkeleton`, `_components/skeletons.tsx`) is drawn in the picker's own
  classes (stage grid, rail head, tab row, tile columns, altar, socket row with the Lock slot,
  Vote now, Shuffle), so every part sits where the picker puts it at every width; text lines are
  `TextBone`s in the line's own element.
- **Hard load of a URL with picker state:** the built picker shows until the hole's marker
  streams (the hole's first flush, before its reads); see Tech debt.

### The pledge offer beside the pair; a deadline on reads (2026-10-15)

- **Cause of the 7–29 s steps** (preview, no `DATABASE_URL_POOLER`): one stalled supabase-js read
  (the show's row then `get_nomination_counts_v2`, the rails' RPCs, `get_user_list`), waited out in
  full, behind a waterfall: speaker + show, then the pledge offer's three uncached reads
  (≈ 300 ms every request), then the step's own reads.
- **Now:** PostgREST requests from the anon, token and service-role read clients abort at 3 s
  (`withPostgrestTimeout`; Storage and Auth uncapped; the default service-role client uncapped
  because it carries the money RPCs, webhooks and admin writes; no deadline during `next build`,
  where a cut read thrown inside `use cache` failed the build on a slow staging day). The offer is keyed by slugs,
  cached at the content tier (a failed or cut read held seconds, reads as no offer) and runs beside
  the pair. Kept: `get_nomination_counts_v2` after the show's row; the `podcasts` row carries no
  count column (checked on staging), so the show's nomination total has no other source.
- **Measured** (local `next start`, staging, JRE × Saylor, full streamed HTML, run 1 cold then
  the median of runs 2–4, ms): picker 1,420 / 959 → 1,106 / 556 · Shape 342 / 338 → 41 / 40 ·
  Pledge 979 / 878 → 788 / 553 · Rally (rally entry, no offer) 622 / 315 → 630 / 287 · Done
  314 / 307 → 41 / 29. The offer: ≈ 300 ms per request → one ≈ 270 ms read per 5 minutes.

### Shape's money copy and Rally's money cards read the fan's own row (2026-10-15)

- "Your pledge is recorded" was keyed on the entry: `/backing-comment?entry=pledge` with no `pl=`
  (or someone else's) showed it to a fan who never pledged. It now needs the row: `?pl=` must be
  the signed-in fan's own confirmed pledge on the pair (`loadViewerPledged` →
  `services/pledges` `hasConfirmedBackerPledge`: id, `backer_id`, pair, `status = confirmed`).
- Only the viewer part knows the fan, so Shape after a pledge always goes through it (with `?sig=`
  too); the signed-out render never claims a pledge. With no pledge the step keeps its other copy:
  "You already voted for this one…" when it attaches to a vote, else the plain comment line.
- `?pl=` is required (no "any pledge of yours on the pair" lookup): the identity cookie is not
  proof for money, so the read never reveals a private pledge to a cookie alone.
- Boost reads the same way: "Your boost is recorded" needs `?bo=` (the id `BoostStepIsland` hands
  Shape once `boostStatusAction` reads `paid`) to be the signed-in fan's own paid boost on the pair
  (`loadViewerBoosted` → `services/boosts` `hasPaidBackerBoost`: id, `profile_id`, pair,
  `status = paid`); without it the step keeps the same fallback copy as after a pledge.
- Rally's pledge and boost cards read their row by fan too (`loadConfirmedPledge` / `loadPaidBoost`
  take the viewer's profile id: `backer_id` / `profile_id`). Rally with a `?pl=` or `?bo=` therefore
  always goes through the viewer part, even with `?sig=`; the signed-out render reads no money and
  shows the plain share deck.
- A returning pledger's deck (2026-10-15, from develop): a deck opened from the page carries no
  `?pl=`, so Rally's viewer part also reads the fan's own standing pledge on the pair
  (`loadViewerPledge`: confirmed, a standing `conditional_status`) and opens on its cards. It never
  changes the copy (keyed on money that moved in this flow), and it reads **public pledges only**:
  the viewer part's identity is the cookie, which is not proof for money, so it may only return
  what the public board already shows. A private pledge's cards still need its `?pl=`.

### A web pick that is already on dLogos (2026-10-15, from develop's 2026-10-13 hotfix)

- The speaker search holds only reserved and kol rows, so a fan (or anyone nominating themselves)
  is reached only through the web lane, whose mint then matches their own row by name
  (`existing_candidates`). `castVoteAction` answers `needs_review` with the candidates
  (`data.existing`: slug and name), casts nothing, and the comment step says "<name> already has
  a dLogos profile", with "Use their profile" (`guest=<slug>`, back to Shape) when there is exactly
  one candidate. It never reads as an existing nomination.

### The boost step on an existing account (2026-10-14)

- A signed-out booster whose typed email already has a profile gets no shallow session: the
  server sent the code, `useBackingVote` sets `codeSentTo` and `BoostStepIsland` opens
  `SignInDialog` on the code step; once verified the vote is written as that profile
  (`ensure(fields, { verifiedIdentity: true })`) and the pay screen opens.
  [Auth playbook](../features/auth/playbook.md#the-email-only-sign-in).
- "Custom amount" is the radio group's last option, a full-width row under the six presets
  (`.pledgeCustomBtn`, `grid-column: 1 / -1`). A selected amount (a preset or Custom amount) keeps the sky
  ring under the pointer (`.pledgeTile.boostTileOn:hover`, `.pledgeCustomBtn.boostTileOn:hover`,
  both themes; the two-class `:hover` rules outranked `.boostTileOn` in light mode until 2026-10-15). Pledge's
  selected preset keeps its violet ring the same way (`.pledgeTile.pledgeTileOn:hover`, both themes;
  pledge's custom amount is a field with no hover rule). Its rules went with the pledge redesign
  (2026-10-07) while boost kept the class, so it sat in one grid cell and wrapped at 390 px
  (fixed 2026-10-15; the boost bones re-measured signed out: 1,065 / 933 px; signed in 738 / 702 px,
  measured. From `md` up the bone grows with the title's `clamp(27px, 2.8vw, 36px)`, 923 → 933 px
  signed out and 691 → 701 px signed in between 964 and 1286 px, so 768 and 1024 px fit too).

### Architecture v2 (PR 13)

- Every step route builds `◐`; `/nominate` keeps no `instant = false`.
- Every vote action runs `guard` → `callService` over `services/votes` (PR 2 of the architecture
  revision, 2026-10-16); a new vote's side effects are `afterNewVote` in each action's `effects`. The
  signatures route is retired (`legacy/app-router/`). A web pick is minted by
  `webPeopleSearch.mintPersonFromPick` (the from-web-search route was retired in the sweep's P3);
  the vote actions use its variant `pickPersonForVote` and index a created person in `after()`.
- The vote event (`engage_quick_vote:created`) is captured on the server with
  `surface: nominate_flow` and `already_signed`; words on an existing vote are
  `nominations_v1:vote_comment_saved`.

### Measured (PR 13, local `next start`, JRE × Saylor, staging data, no `DATABASE_URL_POOLER`)

| | Before (PR 12: one `ƒ` route) | After (seven `◐` routes) |
|---|---|---|
| `next build` | `ƒ /nominate` | `◐` for `/nominate`, `/comment`, `/backing-comment`, `/pledge`, `/boost`, `/rally`, `/done` |
| First-load JS, ours / all (KB on the wire to network idle) | picker 369 / 638 · Shape 348 / 617 · Rally (rally entry) 492 / 761 · Done 384 / 654 · Pledge 434 / 2,730 · Boost 431 / 700 | picker 358 / 627 · Shape 354 / 623 · Rally 492 / 768 · Done 378 / 648 · Pledge 435 / 2,405 · Boost 432 / 702 |
| First skeleton on screen (cold, local) | n/a (`ƒ`: the page waited for its reads) | 85–628 ms; the pair streams in at 1.0–2.5 s |

Most of a step's JS is the shared runtime (React, the router, PostHog after load); the "all"
column on Pledge is Stripe.js. Shape is 6 KB heavier: the viewer swap and the actions' references
replace the commit chunk it used to load on press.

- **Entry links into the flow do not prefetch.** With prefetch on, the podcast page's link
  `/nominate?podcast=…&back=…` prefetched the route tree from the prerender
  (`next-router-segment-prefetch: /_tree`, `x-nextjs-cache: HIT`, `s-maxage=2592000`) and a
  runtime shell (`next-router-prefetch: 3`, `private, no-store`), for a fan who mostly does not
  tap it. The tap from the podcast page committed at 584 ms with the progress bar shown. Inside
  the flow the fan almost always takes the next step, so its primary next control prefetches it
  (the rule: page.md §11; the numbers below).
- **The next-step prefetch, measured (2026-10-13, local `next start`, Gen-X Basement × Saylor,
  no pledge offer).** A temporary build turned the prefetch on for the picker's Vote now
  (→ `/nominate/comment?…&door=1`) and Rally's Done (→ `/nominate/done?…`), in two modes; a
  server log in `resolveFlow` counted the renders of the step's holes.

  | | Off (PR 13) | `auto` (the App Shell) | `prefetch={true}` |
  |---|---|---|---|
  | Prefetch requests per route | none | `/_tree` from the prerender (`next-router-segment-prefetch`, `x-nextjs-cache: HIT`, `s-maxage=2592000`, 1.4 kB) + the runtime shell (`next-router-prefetch: 3`, `private, no-store`, 5.5 kB) | the same two + a per-link prerender (`next-router-prefetch: 2`, `private, no-store`, 5.1–5.5 kB) |
  | The step's holes rendered at prefetch | – | 0 (the shell stops at the holes: they read `searchParams`) | 1 per link: `resolveFlow` ran, its cached reads and the live pledge offer |
  | A second link to the same route (the fan changes the pair) | – | nothing (the shell is per route, per session) | another per-link prerender |
  | The tap | one RSC `GET`, `private, no-store`: the holes render | the same one `GET`: the holes render once | the same one `GET`: the holes render **again** |
  | Tap → URL committed: picker → Shape · Rally → Done | 59–91 ms · 317–321 ms | 46–59 ms · 49–55 ms | 47–56 ms · 52 ms |
  | Tap → step content on screen: Shape · Done | 371–413 ms · 629–1,139 ms | 374–872 ms · 360–372 ms | 362–884 ms · 363–369 ms |

  So with `auto` the tap reuses what was prefetched (the route's shell) and the step renders on
  the server once, on the tap: no second render. A step whose holes read uncached or live data
  is prefetched only as its shell, never partially. `prefetch={true}` renders the holes twice
  (prefetch, then tap) and once more per link; it stays banned. The Shape content time varies
  with the live pledge-offer read (≈ 290 ms).
- **After the amendment (the layout and the shipped exception, same pair):** the picker's
  arrival prefetches `/nominate/comment` (tree, `HIT`, 1.4 kB + runtime shell, 4.4–5.6 kB), Shape's
  arrival `/nominate/rally`, Rally's `/nominate/done`; another pair in the picker prefetches nothing
  more. Each tap is one RSC `GET` (`private, no-store`). Tap → URL: picker → Shape 58–88 ms, Rally
  → Done 50–61 ms; content 360–878 ms. The rail's skeleton never showed on a step change (sampled
  every frame for 2 s after each tap). First-load JS, ours / all: picker 365 / 636, Shape
  361 / 633, Rally 498 / 769, Done 379 / 650 KB.
- **Every step request renders the route twice; the second render is Next's (2026-10-13).** With
  `partialPrefetching` on, `experimental.cachedNavigations` (on by default under
  `cacheComponents`) follows every dynamic render, HTML or RSC, with a runtime prerender of the
  route once the render's `use cache` reads settle, and inlines its output so the browser can
  cache the route's runtime prefetch during hydration (`spawnRuntimePrefetchWithFilledCaches`,
  `next/dist/server/app-render/app-render.js`; the installed docs describe the runtime prerender
  only for `prefetch={true}`, `01-getting-started/08-caching.md` "Prefetching"). A temporary log
  of Next's work-unit store (local `next start`, JRE × Demis Hassabis) printed `resolveFlow` once in
  the `request` render (`RailFacts` and `StepBody` share its one `cache()` call), then once in a
  `prerender-runtime` store of the same request (final stage Runtime), 3–500 ms later; a minimal
  page with one or two holes over one `cache()`d function of `searchParams` and a `use cache` read
  does the same, and `partialPrefetching: false` or `cachedNavigations: false` removes it. Cost: no
  database read, no request. `speaker` and `show` come from the request's resume data cache
  (0–4 ms, a miss too); the pledge offer's three supabase-js reads are uncached `fetch`es, which a
  prerender holds until it aborts a few ms later (they then fail closed, after the output is
  cut: these are the reads that log as aborted). What it costs is the CPU of a second render and a
  second inline flight payload: Shape's document is 698 kB raw / 88 kB gzip, 355 / 46 kB with
  `cachedNavigations` off. That cost was app-wide; `cachedNavigations` is off since 2026-10-20
  (`docs/tech-debt.md`, "Next's cached navigations are off").
- **Walked** (Playwright, signed out): the picker's shell, then the pair; `?step=rally` lands
  on `/nominate/rally`; Vote now → `/nominate/comment?…&door=1` → `/nominate/pledge` (JRE takes
  pledges); Skip for now → Shape; Back / Forward between Pledge and Shape; Shape's vote asks
  for sign-in; a rally entry and its Done render; a journey's Rally with no vote goes to Shape.
  **Signed in** (a test account's identity cookie, `test@dlogos.xyz`, read-only): the vote
  action answered with the account's existing signature (`already_signed`, nothing written)
  while the beat played at once, then Rally with `?sig=`; a voted entry's Rally showed the
  account's own words from the viewer part; the Favorites tab loaded through the viewer part.
- **Found while walking:** `redirect()` in a streamed hole during a soft navigation stayed in
  the router's cache for that route: after the door sent JRE × Saylor from Shape to Pledge,
  Pledge's "Skip for now" bounced back to Pledge. Fixed with a client `router.replace`
  (`GoToStep`); the page playbook's traps list it.

### Pledge and boost unfrozen (2026-10-13)

Measured on local `next start`, JRE × Saylor, staging data, Stripe test keys; signed in = a test
account's identity cookie (no live Supabase session).

| `check:skeletons` (390 · 1440 px) | Before | After |
|---|---|---|
| Pledge, signed out | step skeleton matched; CLS 0.0152 · 0.0098 (the rotating title: `pledgeColumns` moved every 5 s) | matched; CLS 0 · 0 |
| Pledge, signed in | skeleton 271–291 px short; CLS 0.08–0.14 (the identity fields swapped for the card form after hydration, the card form growing, the title) | matched (Δ 4 · 0 px); our layout's CLS 0. The tool reports 0.0093 · 0.0143, all of it Stripe's test-mode "developer tools" frame, fixed at the viewport's bottom (`__privateStripeFrame…`, title "Stripe developer tools frame"), which live keys do not load |
| Boost, signed out | matched; CLS 0.0003 · 0 | matched; CLS 0 · 0 |
| Boost, signed in | skeleton 307 · 231 px too tall | matched; CLS 0 · 0 |

What fixed it: the money steps' bones take the signed-in height before paint (`html[data-auth=in]`);
the signed-in step is the viewer part's, so it never flips in the browser; the beneficiary is read
with the step (no "loading" notice); the card form's box is reserved at Stripe's loaded height;
the rotating title lays every pair in one grid cell. The boost's embedded Checkout grows from 620
to 1,185 px (390) / 1,098 px (1440) over about 4 s after Continue; its box is now reserved at
that height.

- **Prefetch into the money steps:** the picker's Vote now on JRE × Saylor links
  `/nominate/pledge?…` and prefetches its App Shell; the tap commits in 53–88 ms with no Shape hop.
  Pledge and Boost prefetch `/nominate/backing-comment` on mount.
- **Walked** (Playwright, no payment submitted): signed out, Pledge shows the server-read
  beneficiary and the identity fields with Send code, Skip for now links to Shape, Boost asks who
  is boosting; signed in, both name the fan from the viewer part, Pledge mounts the card form,
  and a press with Stripe's test card reached `preparePledgeAction`, which answered "Please sign
  in to pledge." (no Supabase session: nothing drafted, nothing at Stripe; saving is on, since the
  gate answers first); Boost's Continue (the vote exists, nothing written) mounted the embedded
  Checkout in test mode (one pending `nomination_boosts` row and an unpaid test session per run).
  No page errors.

### Data path check (2026-10-21, page.md §19)

Re-verified on develop c5fd003dc: each step is one card region (`StepBody`) behind the flow's frame and rail;
`resolveFlow` reads the speaker, the show and the pledge offer by the URL's slugs in one `Promise.all` (one
wave); the rail awaits only the same cached resolution. One id-keyed second wave remains: on the steps after a
vote, `loadSignatureById(state.sig, show, speaker)` starts after `resolveFlow` answers. Kept as is (no code in
this check); a slug-keyed signature read is on the coordinator's proposals list.

## Tech debt

### [S3][perf] The in-step prefetch renders pages the fan may never open (2026-10-22)

What: each step renders its next page on the server before the tap (pillar 8); a fan who leaves,
goes Back or shuffles through pairs in the picker (one render per settled pair) costs a render for
nothing. Its `PrefetchKind` comes from Next's internals (`next/dist/client/components/router-reducer/router-reducer-types`):
`router.prefetch` has no public option for a full prefetch. Fix: measure how often the prefetched
page is opened per step (step views against next-step views) and drop the prefetch where it rarely
pays; on the picker, prefetch on intent (Vote now hovered or focused) if shuffles dominate. Files:
`app/_shared/primitives/nextStepPrefetch.ts`, the callers in `NEXT_STEP_CONTROLS`.

### [S3][ux] Before hydration the teaser's and the made pair's Vote now are not links (2026-10-22)

What: each pends (no href) until the page's offers are published (`TeaserOffers`, after hydration) or the
pair's answer is in, so a reader without JavaScript cannot follow the teaser's Vote now (it used to be a
plain `<a>` to the door). Fix: stream the teaser's chosen hrefs as server markup (the publisher's hole
renders the links in the teaser's slot), keeping the stage's own draw after hydration. Files:
`VoteStep.tsx` (`TeaserOffers`), `islands/PickerStage.tsx`, `islands/teaser.tsx`.

### [S3][ux] Done's chip row shifts now and then, signed in (2026-10-22)

What: `check:skeletons` on `/nominate/done?entry=rally` (JRE × Carmack, demo identity cookie, 4× CPU,
Fast 3G) reports a shift of `.pairChipRow` in some runs only: 1440: 0.0082 in 2 of 5, else 0; 390:
0.0015–0.0024 in 3 of 5, else 0. Signed out and the frame's geometry: 0. The chip and its pulse share
one box and minimum width and the check's pulse is the check's size, so the score (a move of a few
hundred px) points at something arriving late (the viewer part's swap or a chunk's CSS), not at a fit.
Fix: trace it with a performance profile on a run that shifts. Files: `frames/DoneFrame.tsx`, `PairChip.tsx`.

### [S3][ux] Rally's title and lead pulse at the longest copy, whatever the entry (2026-10-21)

What: the static shell cannot know the URL, so Rally's title and lead bones are the after-vote copy
(the longest). `check:skeletons` on the demo after the empty states: `entry=rally` ("Rally more
voices.") ends 25 · 28 px shorter (1440 · 390, signed out); a signed-in fan's own `?bo=` (shorter money
copy) moves the message card when it lands (CLS 0.0293 at 390). A pair with one or two catalysts fits
them in one row at 390 px where the three placeholder pills take two (44 px). Fix: one copy length
per entry (copy needs approval), or the bones picked by the URL in the copy hole (moves the shift to
hole time); the pills' second row could be reserved only when there are three or more.
The 25 · 28 px title/lead gap is accepted by the engineer (2026-10-22); the `?bo=` shift and the pills remain.
Files: `frames/RallyFrame.tsx`, `islands/rallyPulses.tsx`.

### [S3][ux] Rally's frame: two signed-in edges (2026-10-21)

What: (1) a hinted signed-in fan whose viewer part answers null (rate limit, a session gone with the
hint kept) keeps Rally's controls pending: `PublishRallySignedOut` publishes only once the shell says
signed out, and `ViewerSwap` cannot tell its child it fell back. (2) The amount choice (a signed-in
pledger's own pledge) appears after the viewer's data, moving the catalyst row and the buttons down
by one line. With `?pl=` / `?bo=` its line is now held under the hint (2026-10-21); a standing pledge
(no money in the URL, known only from the viewer part) still adds the line late. Fix: `ViewerSwap`
exposing its fallback to the child. Files: `frames/RallyFrame.tsx`, `islands/RallyControls.tsx`.

### [S3][gap] Shape's controls wait on a viewer answer that can fail (2026-10-21)

Signed in with no `?sig=`, Shape's box and buttons wait for the comment viewer part's answer
(`PublishShapeViewer`). If that call throws while `useViewer()` stays `in`, `ViewerSwap` falls back to
the signed-out line but nothing tells the island, so the controls stay pending. Fix: let `ViewerSwap`
report a failed or null answer (or the island time out to the signed-out data).

### [S3][ux] Shape's line under the title pulses at one length per route (2026-10-21)

`ShapeSubPulse` holds the usual copy's length (`/comment`: the journey's vote; `/backing-comment`: a
recorded pledge). Other variants and long names wrap to another line, and the step is a centred
column, so the card moves when the line lands. Measure with `npm run check:skeletons` (1440 and 390
px, signed in and out); if it moves, fit the line (`textFit`) or reserve the longest.

### [S3][ux] The landing hero's URL pair shows empty sockets until the hero hydrates (2026-10-21, narrowed 2026-10-22)

What: the landing's `/?podcast=…&guest=…` paints the hero with nothing picked; the sockets pulse
and fill only once `PickerStage` hydrates and reads the URL (then one Server Action for the pair).
`/` is fully static (`○`), so it has no per-request hole to stream the pair in. Resolved for the
flow's `/nominate` (2026-10-22: the URL's pair streams with the page, pillar 2); what remains there
is the moment the CDN's shell is on screen before the first per-request chunk (empty sockets, no
pulse). Fix for the hero: a pre-paint check of `location.search` (beside `AUTH_HINT_SCRIPT`) that
puts the sockets in their pulse before paint; or give `/` a hole (it would stop being `○`).

### [S3][refactor] The picker's sockets wait for their marks on state, not Suspense (2026-10-21, narrowed 2026-10-22)

What: `PickerStage` reads a socket's mark (`loadPickerMarks`) as a value (`pickerReads.ts`
`valueOf`, re-rendered on settle) and draws its pulse in a branch, because the whole stage (the
prompt, Vote now, Shuffle, the Locks) depends on it; the rails and the voter line suspend in their
own boundaries (page.md §5). Since 2026-10-22 the URL the flow's page is served for draws its marks
in Suspense holes (`PickerHoles.tsx`); the branch remains for a URL the stage applies later (Back or
a same-page link to a slug it has not kept) and for the landing hero. Fix: move what depends on a
mark into children of a boundary.

## [S3][gap] Member (fan) profiles are not searchable in the picker (2026-10-13)

What: the speakers index and its DB fallback hold only `reserved` and kol rows, so a fan cannot find themselves to
self-nominate; the web lane then matches their own row by name and answers `needs_review` (now an honest
"already has a dLogos profile" with "Use their profile"). Fix: member search (exact handle first, then name) in
every people picker; the speaker route's Apify auto-create for an unknown handle also does not check members.

### [S3][gap] Parity and conformance gaps open after PR 18 (2026-10-13)

What: the App Router parity audit's open items for this route, each with its file and fix: the
[gap register](../features/app-router-parity.md#flows-flow-pages-retired-pages-and-the-root-files). Items marked **fixed** there are done (PR 18, PR 19); the rest are
open. Fix: work through them; delete this entry when none is left.

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S2][bug] Soft navigation into `/nominate` logs a React "script tag" error (2026-09-29)

`app/(standalone)/nominate/_components/islands/FlowProviders.tsx` mounts its own `next-themes`
`ThemeProvider`, whose inline theme script React 19 reports ("Encountered a script tag while
rendering React component") on every client navigation into the flow — any App Router link to it,
search's "Vote for a guest", the sign form. Harmless (the root layout already set the theme)
but it is a console error on a hot path. Fix: drop the route's second provider and pin light
through a class, or upgrade `next-themes` (0.4 renders the script React 19-safe).

### [S2][bug] Callers that cannot hand the flow a lockable pair (2026-08-18)

`resolveEntry` degrades a quick entry to the full journey (the pair picker) when either side
fails adaptation, which is the honest answer but a worse one than a locked pair. The two
leaderboards are FIXED (one shared builder, `components/nomination/leaderboardVoteTarget.ts`).
What is left:

- `V3NominationLeaderboard`'s `podcastName` is an OPTIONAL prop, and an empty name does not
  adapt. The live page (`V3PodcastPage`) passes it; `legacy/to-port/prototypes/v3/dwarkesh.tsx` passes
  no podcast props at all and rides the component's hardcoded Dwarkesh id/slug defaults, so a
  vote there opens the picker. Pinned by a test rather than papered over: a name synthesised
  from the slug would read "dwarkesh-podcast-9e1ec162", which is not what the show is called.

**Fix:** give each caller the fields it already holds. For the prototype route, either pass the
three podcast props or drop the component's defaults so the omission is a type error.

### [S2][bug] Nominate OAuth pending-flow: a SEEDED same-page restore loses the fan's other-side pick + comment (2026-08-17)

`legacy/pages-router/prototypes/nominate/components/NominateFlow.tsx`'s OAuth-survival restore effect
(`pendingFlow.ts`) was hardened against a hijack: it now refuses to restore whenever the
flow was opened SEEDED (`openedWith.speaker || openedWith.show` — a podcast page's
"Nominate a Guest", a speaker page's "Vote for X"), regardless of which page the record
was written from. That closes the real defect (an abandoned, unrelated pairing silently
overwriting a seeded open elsewhere), but it also gives up a narrower, real case: a fan
who opens a SEEDED flow, fills in the OTHER side, types a comment, and then OAuths —
if a remount happens before the commit lands (the same class of event the restore effect
exists to survive at all: a network hiccup, a transient error boundary trip), the seeded
side comes back fine (it re-derives from `initialSpeaker`/`initialShow` on every mount)
but the fan's own pick and their comment do not. The flow reopens on Vote with only the
seed filled in, exactly as if they had never touched it.

This is the founder's ORIGINAL symptom class, on the primary CTA it was reported from
("Nominate a Guest" on a podcast page) — it must not be allowed to vanish silently just
because the record now also carries a `path` field and a seeded-skip guard.

**Durable fix, not attempted here (deliberately out of scope for the hijack-closing
round):** stamp the SEEDED SIDE onto the pending record at save time (which side was
already filled in when `onBeforeOAuthRedirect` fired, and its identity), and have the
restore effect compare that against `openedWith` — restore when the seed the record
carries is COMPATIBLE with the seed the new mount opened with (same show, same speaker,
or the record's seed is a superset), not merely "was this open unseeded". That closes
the loss without reopening the hijack, because a record whose seed disagrees with the
current open's seed is exactly the case that must still be refused.

Tracked in `AUTH_FIX_REPORT.md`'s round 2 self-review; restated here per the round 3
review so it has a home outside a per-task report.

### [S2][bug] Signed-in step skeletons do not match their steps (2026-10-13)

`npm run check:skeletons` with a test account's identity cookie (JRE × Saylor, 2026-10-13): the
Favorites picker's pending skeleton at 390 px was 79 px tall. (The card steps' bones, Rally's 25–28 px
short among them, are gone with the frames, 2026-10-21.) Fix: the tab's own skeleton at its measured
height, or a `[html[data-auth=in]_&]:` height.

### [S3][perf] Stripe's iframes are reserved at heights Stripe chooses (2026-10-13)

The pledge card form's box is held at its measured loaded height (485 px below 960 px, 739 px in
the 400 px desktop column, where Link adds its save block) and the boost Checkout's at 1,185 px
(390) / 1,098 px (from 768 px; it grows from 620 to that over about 4 s), each
boned until Stripe says it is ready. Stripe decides those heights (Link, the country's postal
field, its own layout), so a change on Stripe's side shows as a shift. Fix: re-measure with
`check:skeletons` signed in when Stripe's appearance or the account's Link settings change; widths
between 390 and 960 px were not measured.

### [S3][cleanup] The money steps keep a few legacy browser modules (2026-10-13)

The pledge step still runs `hooks/useOtpVerification` (the code sent by `services/auth`
`sendEmailSignInCode` through the `requestEmailSignInCode` Server Action, verified in the browser),
`utils/auth/shallowLoginEmail` (the boost's shallow sign-in, now the `signInWithEmailOnly` Server Action) and
`@/utils/auth` for the access token (`app/_shared/lib/fanAccessToken.ts`): sign-in is the auth
feature's to move. A Supabase-less shallow session sees the card but its prepare answers "Please
sign in" (as before). Fix: the code's verify step as a Server Action over `services/auth`, then a
verify step for a shallow session.

### [S3][gap] A signed-in fan's Shuffle on the Favorites tab deals only this session's picks (2026-10-12)

The account's favourites arrive through the viewer part (`fav-*`) as tiles; `PickerStage`'s
`items` (what Shuffle deals from) are the signed-out list. Fix: the viewer part returns the marks
too, or the tab's tiles carry them as data attributes Shuffle reads.

### [S3][cleanup] Nominate comment step: recording leftovers (2026-10-07)

The fresh vote now records with `VoiceRecordPanel` and uploads (the local-only `VideoRecorder`
was deleted).

- Dead CSS in `app/(standalone)/nominate/_components/nominate.module.css`: `recorderCount`,
  `recorderDot`, `recorderHonesty`, `recorderIdle`, `recorderLive`, `recorderStage`, `stepXMirror`,
  `stepXOverlay`, `stepXPill`, `stepXStage`, `stepXTaken`, `stepXVideo`, `stepXNotice` (and their
  dark overrides). Left in place to keep the fix small; delete in one pass with the dark-theme test
  run.
- A clip recorded before an OAuth sign-in (Google, X) is lost: the redirect leaves the page and the
  pending-flow record carries text only. Email sign-in keeps it. Persisting a blob through OAuth
  (IndexedDB) or asking for sign-in before recording would close it.
- After the vote is written, a retry for a failed upload sends only the clip, so an edit to the
  comment made between the two presses is not saved.
- `FlowEntry`'s voice `lockedView` still allows `"comment"`, which nothing reads any more: Shape's
  static frame opens on Record for every entry (2026-10-21; `parseFlowUrl` reads only `view=record`).
  Drop it, or render the frame per entry if a caller ever needs the comment box first.

### [S3][cleanup] `useEngageQuickVote` still carries the old engage modal as a fallback (2026-08-18)

Card votes now route to the nominate flow behind `useNominateFlowCutover`, but
`legacy/pages-router/components/engage/useEngageQuickVote.tsx` keeps its `EngageModal` branch byte-identical
for the flag-off case. It is what production serves until `nominate-flow-v2` graduates, so
it is live code rather than dead code, and it must not be "tidied".

**Fix:** delete the branch (and the `retry` / `inviteCode` state that only it uses) in the
same change that deletes `components/engage/`, once the flag is on in production. The
hook's public surface (`trigger` / `openModal` / `modal` / `isVoting`) does not change.

### [S3][gap] A card vote's OAuth return does not reopen the modal (2026-08-18)

`prototypes/nominate/components/pendingFlow.ts` now records which entry saved it, so a
quick entry's pair and comment survive an X or Google redirect and the restore refuses a
record belonging to another door or another pairing. But the record can only be spent by a
mounted `NominateFlow`, and after the redirect the card's modal is closed: the fan lands
back on `/explore` (or wherever) with nothing open, and the record expires unspent in ten
minutes. The full journey at `/nominate` is unaffected, because that page mounts the flow.

Known and deliberate; the same limitation was stated for the other modal entries when they
cut over. **Fix:** one owner per page that reopens the modal from the record on mount, which
is engage-persistence territory rather than something a hook
instance per card can do without every card reopening at once.

### [S3][gap] No architecture doc for the nominate flow, and the system guide predates the cutover (2026-08-18)

`docs/README.md` has no entry for the nominate flow or the engage cutover, so the
seam rule, the entry contract (`logic.ts::FlowEntry`)
and the flag live only in code comments. `docs/product/Product Sitemap and Engineering Guide.md` §4.1
still describes the pre-2026-07 behaviour ("background POST starts" on modal open) and §5.2 the
pre-cutover engage modal.

**Fix:** one `docs/architecture/nominate-flow.md` covering entries, the seam, the flag and the
vote chokepoint, registered in the index; then trim §4.1 / §5.2 to point at it.
