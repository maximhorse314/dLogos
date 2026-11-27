# Votes: architecture

A vote is a signature on a nomination (a show and a person): one row in `nomination_signatures`
per (pair, address). Every write and every signature list goes through `services/votes`
(architecture revision PR 2, 2026-10-16). Rules: [services.md](../../playbooks/services.md) §0
(core + variants), [actions.md](../../playbooks/actions.md) §2.

## Design pillars

- **One core per rule.** `recordSignature(db, input)` is the only vote write: dedupe per pair and
  address, link the signer's profile to an existing signature, a free invite code, the next number
  on the pair, the insert, and the race on the unique constraint (the loser reads the winner's row
  back). All of it is ONE statement (2026-10-20, was 6 round trips with BEGIN/COMMIT): the address's
  row in a CTE, `insert … on conflict (pair, address) do update set signer_id … where signer_id is
  null` with the first free of six invite codes and the pair's next number (skipped for a repeat),
  under an id minted by the caller (a row back with it is new); no transaction or savepoint needed. `listSignatures(db, query)` is the only signature list (keyset pages, data filters,
  redaction in the projection, an optional count).
- **Variants fix the policy, never re-implement.** `castPublicVote` / `castPrivateVote` (source
  `app`), `addVoteAsAdmin` (source `admin`, admin actor required), `importVote` (the platform as
  source, the post's URL and date; the same person or post on the pair is never a second vote).
  List variants: `listPublicSupporters` (faces), `listPublicSignatures` (by the URL's identifier),
  `findSupporterWords` (the deck's "why it matters"), `listNewestSignatures` (the newest N of many
  pairs in one statement, the same projection: the podcast board's faces, the nomination lists'
  newest public signatures).
- **The viewer's reads, keyed by profile id** (P1, 2026-10-16, `viewer.ts`): `listViewerVotes`
  (which of a batch of pairs the viewer signed, by profile or address, private ones included; each
  pair's count with `withCounts`), `listVotedPodcasts` (the shows on which the viewer voted for one
  person, same keys), `findSignatureByHints` (a vote this browser cast without a login
  cookie: its id, invite code or address, within the pair), `findPublicInviter` (`?ref=`: a public
  signer's display name and photo only), `listViewerNominees` (the nominees the viewer signed on one
  show: the podcast board's Voted marks) and `countVotesByHandle` (the X sign-in's "votes confirmed"
  count: the handle is right there, the data comes from X).
- **Other operations compose variants.** `castBackerVote` (a pledge's vote: the verified backer's
  own signature, its listing following the pledge's public choice: one read of the backer and their
  signature, then one write, no transaction since each path writes once),
  `importVotes` (the scraper's CSV), `services/catalysts` `claimCatalyst` (the claim and the
  champion's `castPublicVote` in one transaction).
- **`source` is shown in the app.** `nomination_signatures.source` (check constraint: app, x,
  admin, reddit, …) is set by the variant, never by a caller.
- **Side effects leave the service.** Each caller's `effects` holds its capture, its message and,
  for a new vote, `afterNewVote` (`app/_shared/votes/effects.ts`): the auto-favourite, the pair's
  `vote` share images (`drawVoteShareImages`, `app/_shared/share/draws.ts`), the missing taxonomy and
  the `vote.recorded` side effect, each in `after()`.
- **A new vote's notices are a side effect, not a trigger** (2026-10-30). The Slack notice, the
  signer's NOMINATION_SIGNED row and the milestone fan-out used to come from the
  `nomination_signatures_notification_hook` trigger (pg_net to two edge functions). Since
  `20261030110000` they are ONE `vote.recorded` side effect per write, sent by the caller with the new
  signature ids: `afterNewVote` (source `fan` / `catalyst`), the CSV import (one effect per import,
  `importVotes` returns `newSignatureIds`; one Slack summary), the legacy admin bulk add (`admin`) and
  ops-runner's campaign vote (`campaign`). ops-runner reads each signature's facts
  (`getVoteNotices`: show, nominee by profile id, signer, referrer, place on the pair) and
  `notifications.notifyNewVotes` writes the rows. A repeat vote sends nothing.
  [ops-runner architecture](../ops-runner/architecture.md#side-effects).

## Core components

| Piece | Files |
|---|---|
| Service | `services/votes/{write,reads,import,notices,shared,types,index}.ts` (`notices.ts`: `getVoteNotices`, for the `vote.recorded` side effect) |
| Callers (Server Actions) | `app/_shared/votes/actions.ts` (`castVoteAction`: nominate flow, Spin, Swipe, onboarding deck, OAuth resume), `app/(standalone)/nominate/_lib/actions.ts` (`castBackingVoteAction`, `saveVoteCommentAction`), `app/(standalone)/c/_lib/actions.ts` (`claimCatalystAction`), `app/(app)/podcasts/[slug]/_lib/actions.ts` (`loadNomineeVoters`), `app/_shared/sections/play/actions.ts` (`loadPlayRoom`), `app/_shared/onboarding/actions.ts` (`loadSupporterWords`) |
| Viewer reads | `services/dashboard` `getHomeBoard` (`viewerVotedQuery` + `pairCountsQuery` over the fan's favourites, the builders `listViewerVotes` runs) and `app/_shared/sections/play/actions.ts` `loadPriorVotes` (`listViewerVotes`), the podcast page's viewer statement (`services/podcasts` `getPodcastViewer`, `viewerNomineesQuery`), the speaker profile's board (`listVotedPodcasts`, the viewer's shows for one person), the nomination page's `recoverVotedPart` (`findSignatureByHints`) and `loadInviter` (`findPublicInviter`), `app/_shared/auth/actions.ts` (`countVotesByHandle`, the X sign-in's capture) |
| Loaders | `app/(standalone)/nominate/_lib/data.ts` (`listPublicSupporters`, `getSignatureById`, `getViewerSignature`), `services/podcasts/page.ts` (the board's faces: `newestSignaturesQuery`, the builder `listNewestSignatures` runs per pair) |
| Kept route | `app/api/v2/external/upload-votes/route.ts` (x-api-key, `importVotes`): an outside caller, so every reply keeps the Pages handler's body, status and headers, refusals included (mapped from the `AppError`s at the route; `routeHandler` keeps the Pages body parser) |
| Shared effects | `app/_shared/votes/effects.ts` (`afterNewVote`); the `vote.recorded` side effect (`services/opsRunner` `submitEffect`, ops-runner `services/effects/voteRecorded.ts`, `services/notifications/votes.ts`) |
| Retired | `legacy/app-router/api/v2/podcasts/[id]/nominations/[xHandle]/signatures` (GET/POST/DELETE) |
| Tests | `services/__tests__/pglite/votes.pglite.ts`, `nominationWrites.pglite.ts` (round trips per write), `nominationLists.pglite.ts` (the viewer reads), `catalysts.pglite.ts` (the claim's transaction), `voteEffects.pglite.ts` (notices, in-app rows, milestones), `app/_shared/votes/__tests__/*`, `__tests__/app/api/v2/external/upload-votes/route.test.ts` |

```mermaid
flowchart LR
  A[castVoteAction] -->|isPublic| P[castPublicVote / castPrivateVote]
  B[castBackingVoteAction] -->|pledge| K[castBackerVote]
  B -->|boost| P
  C[claimCatalystAction] --> CL[catalysts.claimCatalyst]
  CL --> P
  K --> P
  U[upload-votes route] --> IV[importVotes] --> I[importVote]
  H[hub, later] -.-> AD[addVoteAsAdmin]
  P --> R[(recordSignature)]
  I --> R
  AD --> R
  R --> DB[(nomination_signatures)]
```

## Trade-offs

- Every vote action resolves its pair with `nominations.resolvePair` (the show's slug and the person,
  X9). A web pick checks the show first (`podcasts.getPodcastGate`), is minted, then resolved by its
  new profile id: a bad show slug never leaves a minted, unvoted person behind.
- The claim and its votes share one transaction: a vote that cannot be written now fails the
  claim (before: the claim stood and the vote was skipped).
- A pledge's vote is keyed on the backer's profile address (`profiles.email`, matched lower-cased
  in SQL); before, it was the Supabase account's address.
- The vote's statement always attempts the insert, so a repeat vote runs the before-insert row
  trigger on the proposed row and the after-insert statement triggers with an empty transition
  table (both no-ops), and locks the existing row for the statement.
- Round trips per write are pinned in `services/__tests__/pglite/nominationWrites.pglite.ts`.
- ops-runner's campaign vote is `castPublicVote` too (2026-10-16, series step 5): no code calls
  `create_nomination_signature` / `generate_nomination_invite_code` any more; both stay in the
  database, unmodified (dropping them is a migration of its own).

## Strengths and weaknesses

- Strength: four writers became one core; a vote's rules are tested once on PGlite.
- The auto-favourite is `favorites.ensureNominationFavorite` through `callService` (P1).
- Weakness: the vote import still makes missing people with `catalysts.findOrCreateCatalystProfile`
  (X followers decide fan or KOL; `profiles.findOrCreatePerson` always makes a KOL), see tech debt.

## Feedback and improvements

See [tech-debt.md](tech-debt.md).
